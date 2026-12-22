package com.olhub.roomforus.service.viewing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.ViewingRequestStatusRequest;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.entity.ViewingRequest;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.repository.ViewingRequestRepository;
import com.olhub.roomforus.service.viewing.impl.ViewingRequestServiceImpl;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class ViewingRequestServiceTest {

    @Mock
    private ViewingRequestRepository viewingRequests;
    @Mock
    private ListingRepository listings;
    @Mock
    private UserRepository users;

    @Test
    void ownerAcceptsPendingRequestOnPublishedListingWithPessimisticLock() {
        UUID ownerId = UUID.randomUUID();
        UUID requesterId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();

        ViewingRequest request = pendingRequest(requestId, listingId, requesterId);
        Listing listing = listing(listingId, ownerId, Listing.Status.PUBLISHED, "Phòng sáng");
        User requester = user(requesterId, "Minh Anh");

        when(viewingRequests.lockById(requestId)).thenReturn(Optional.of(request));
        when(listings.lockById(listingId)).thenReturn(Optional.of(listing));
        when(users.findById(requesterId)).thenReturn(Optional.of(requester));

        var result = service().changeStatus(ownerId, requestId, ViewingRequestStatusRequest.Status.ACCEPTED);

        assertThat(result.status()).isEqualTo("ACCEPTED");
        assertThat(result.listingTitle()).isEqualTo("Phòng sáng");
        assertThat(result.listingStatus()).isEqualTo("PUBLISHED");
        assertThat(result.requesterName()).isEqualTo("Minh Anh");
        verify(viewingRequests).lockById(requestId);
        verify(listings).lockById(listingId);
        verify(viewingRequests).flush();
    }

    @Test
    void ownerRejectsAndRequesterCancelsEvenWhenListingIsClosed() {
        UUID ownerId = UUID.randomUUID();
        UUID requesterId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID rejectId = UUID.randomUUID();
        UUID cancelId = UUID.randomUUID();

        Listing closed = listing(listingId, ownerId, Listing.Status.CLOSED, "Phòng đã đóng");
        User requester = user(requesterId, "Người tìm phòng");

        ViewingRequest toReject = pendingRequest(rejectId, listingId, requesterId);
        when(viewingRequests.lockById(rejectId)).thenReturn(Optional.of(toReject));
        when(listings.findById(listingId)).thenReturn(Optional.of(closed));
        when(users.findById(requesterId)).thenReturn(Optional.of(requester));

        var rejected = service().changeStatus(ownerId, rejectId, ViewingRequestStatusRequest.Status.REJECTED);
        assertThat(rejected.status()).isEqualTo("REJECTED");

        ViewingRequest toCancel = pendingRequest(cancelId, listingId, requesterId);
        when(viewingRequests.lockById(cancelId)).thenReturn(Optional.of(toCancel));

        var cancelled = service().changeStatus(requesterId, cancelId, ViewingRequestStatusRequest.Status.CANCELLED);
        assertThat(cancelled.status()).isEqualTo("CANCELLED");
    }

    @Test
    void blocksAcceptWhenListingIsClosed() {
        UUID ownerId = UUID.randomUUID();
        UUID requesterId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();

        ViewingRequest request = pendingRequest(requestId, listingId, requesterId);
        Listing closed = listing(listingId, ownerId, Listing.Status.CLOSED, "Phòng đóng");

        when(viewingRequests.lockById(requestId)).thenReturn(Optional.of(request));
        when(listings.lockById(listingId)).thenReturn(Optional.of(closed));

        assertThatThrownBy(() -> service().changeStatus(ownerId, requestId, ViewingRequestStatusRequest.Status.ACCEPTED))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.LISTING_NOT_OPEN);
    }

    @Test
    void enforcesRolePermissionsForAcceptRejectAndCancel() {
        UUID ownerId = UUID.randomUUID();
        UUID requesterId = UUID.randomUUID();
        UUID outsiderId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();

        ViewingRequest request = pendingRequest(requestId, listingId, requesterId);
        Listing listing = listing(listingId, ownerId, Listing.Status.PUBLISHED, "Phòng test");

        when(viewingRequests.lockById(requestId)).thenReturn(Optional.of(request));
        when(listings.lockById(listingId)).thenReturn(Optional.of(listing));
        when(listings.findById(listingId)).thenReturn(Optional.of(listing));

        // Requester cannot ACCEPT or REJECT
        assertThatThrownBy(() -> service().changeStatus(requesterId, requestId, ViewingRequestStatusRequest.Status.ACCEPTED))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> {
                    var business = (BusinessException) ex;
                    assertThat(business.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN);
                    assertThat(business.getMessageKey()).isEqualTo(MessageKeyConstant.VIEWING_FORBIDDEN_OWNER_ACTION);
                });

        assertThatThrownBy(() -> service().changeStatus(requesterId, requestId, ViewingRequestStatusRequest.Status.REJECTED))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.FORBIDDEN);

        // Owner cannot CANCEL (returns 404 to match non-existent request contract)
        assertThatThrownBy(() -> service().changeStatus(ownerId, requestId, ViewingRequestStatusRequest.Status.CANCELLED))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.VIEWING_REQUEST_NOT_FOUND);

        // Outsider gets 403 for owner actions and 404 for cancel
        for (var action : List.of(
                ViewingRequestStatusRequest.Status.ACCEPTED, ViewingRequestStatusRequest.Status.REJECTED)) {
            assertThatThrownBy(() -> service().changeStatus(outsiderId, requestId, action))
                    .isInstanceOf(BusinessException.class)
                    .extracting(ex -> ((BusinessException) ex).getErrorCode())
                    .isEqualTo(ErrorCode.FORBIDDEN);
        }
        assertThatThrownBy(() -> service().changeStatus(outsiderId, requestId, ViewingRequestStatusRequest.Status.CANCELLED))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.VIEWING_REQUEST_NOT_FOUND);
    }

    @Test
    void requesterCancellingAlreadyCancelledRequestIsIdempotent() {
        UUID ownerId = UUID.randomUUID();
        UUID requesterId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();

        ViewingRequest cancelled = pendingRequest(requestId, listingId, requesterId);
        cancelled.setStatus(ViewingRequest.Status.CANCELLED);
        Listing listing = listing(listingId, ownerId, Listing.Status.PUBLISHED, "Phòng test");
        User requester = user(requesterId, "Minh Anh");

        when(viewingRequests.lockById(requestId)).thenReturn(Optional.of(cancelled));
        when(listings.findById(listingId)).thenReturn(Optional.of(listing));
        when(users.findById(requesterId)).thenReturn(Optional.of(requester));

        var result = service().changeStatus(requesterId, requestId, ViewingRequestStatusRequest.Status.CANCELLED);

        assertThat(result.status()).isEqualTo("CANCELLED");
        assertThat(result.listingTitle()).isEqualTo("Phòng test");
        assertThat(result.requesterName()).isEqualTo("Minh Anh");
        verify(viewingRequests, never()).flush();
    }

    @Test
    void rejectsStatusTransitionFromTerminalStates() {
        UUID ownerId = UUID.randomUUID();
        UUID requesterId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();

        ViewingRequest cancelled = pendingRequest(requestId, listingId, requesterId);
        cancelled.setStatus(ViewingRequest.Status.CANCELLED);
        Listing listing = listing(listingId, ownerId, Listing.Status.PUBLISHED, "Phòng test");

        when(viewingRequests.lockById(requestId)).thenReturn(Optional.of(cancelled));
        when(listings.lockById(listingId)).thenReturn(Optional.of(listing));

        assertThatThrownBy(() -> service().changeStatus(ownerId, requestId, ViewingRequestStatusRequest.Status.ACCEPTED))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> {
                    var business = (BusinessException) ex;
                    assertThat(business.getErrorCode()).isEqualTo(ErrorCode.INVALID_STATUS_TRANSITION);
                    assertThat(business.getMessageKey()).isEqualTo(MessageKeyConstant.VIEWING_INVALID_STATUS);
                });
    }

    @Test
    void findForListingAllowsOnlyOwnerAndReturnsEnrichedItems() {
        UUID ownerId = UUID.randomUUID();
        UUID requesterId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();
        var pageable = PageRequest.of(0, 20);

        Listing listing = listing(listingId, ownerId, Listing.Status.PUBLISHED, "Phòng trung tâm");
        ViewingRequest request = pendingRequest(requestId, listingId, requesterId);
        User requester = user(requesterId, "Hoàng Nam");

        when(listings.findById(listingId)).thenReturn(Optional.of(listing));
        when(viewingRequests.findByListingId(listingId, pageable)).thenReturn(new PageImpl<>(List.of(request), pageable, 1));
        when(users.findAllById(any())).thenReturn(List.of(requester));

        assertThatThrownBy(() -> service().findForListing(requesterId, listingId, pageable))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.FORBIDDEN);

        var page = service().findForListing(ownerId, listingId, pageable);
        assertThat(page.totalElements()).isEqualTo(1);
        assertThat(page.items().getFirst().requesterName()).isEqualTo("Hoàng Nam");
        assertThat(page.items().getFirst().listingTitle()).isEqualTo("Phòng trung tâm");
    }

    @Test
    void findMineReturnsRequesterRequestsWithListingDetails() {
        UUID ownerId = UUID.randomUUID();
        UUID requesterId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();
        var pageable = PageRequest.of(0, 20);

        Listing listing = listing(listingId, ownerId, Listing.Status.CLOSED, "Phòng gần trường");
        ViewingRequest request = pendingRequest(requestId, listingId, requesterId);
        request.setStatus(ViewingRequest.Status.ACCEPTED);
        User requester = user(requesterId, "Minh Anh");

        when(viewingRequests.findByRequesterId(requesterId, pageable)).thenReturn(new PageImpl<>(List.of(request), pageable, 1));
        when(listings.findAllById(any())).thenReturn(List.of(listing));
        when(users.findById(requesterId)).thenReturn(Optional.of(requester));

        var page = service().findMine(requesterId, pageable);
        assertThat(page.items()).hasSize(1);
        assertThat(page.items().getFirst().status()).isEqualTo("ACCEPTED");
        assertThat(page.items().getFirst().listingTitle()).isEqualTo("Phòng gần trường");
        assertThat(page.items().getFirst().listingStatus()).isEqualTo("CLOSED");
    }

    private ViewingRequestService service() {
        return new ViewingRequestServiceImpl(viewingRequests, listings, users);
    }

    private ViewingRequest pendingRequest(UUID id, UUID listingId, UUID requesterId) {
        ViewingRequest request = new ViewingRequest();
        ReflectionTestUtils.setField(request, "id", id);
        request.setListingId(listingId);
        request.setRequesterId(requesterId);
        request.setPreferredAt(Instant.now().plus(1, ChronoUnit.DAYS));
        request.setOccupantCount(2);
        request.setHasPets(false);
        request.setNote("Xem sáng");
        request.setStatus(ViewingRequest.Status.PENDING);
        return request;
    }

    private Listing listing(UUID id, UUID ownerId, Listing.Status status, String title) {
        Listing listing = new Listing();
        ReflectionTestUtils.setField(listing, "id", id);
        listing.setOwnerId(ownerId);
        listing.setStatus(status);
        listing.setTitle(title);
        return listing;
    }

    private User user(UUID id, String fullName) {
        User user = new User();
        ReflectionTestUtils.setField(user, "id", id);
        user.setFullName(fullName);
        return user;
    }
}
