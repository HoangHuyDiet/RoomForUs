package com.olhub.roomforus.service.viewing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.ViewingRequest;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.ListingRepository;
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

    @Test
    void findMineReturnsRequesterRequestsWithListingInfo() {
        UUID ownerId = UUID.randomUUID();
        UUID requesterId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();
        var pageable = PageRequest.of(0, 20);

        Listing listing = listing(listingId, ownerId, Listing.Status.PUBLISHED, "Studio gần trường");
        ViewingRequest request = viewingRequest(requestId, listingId, requesterId, ViewingRequest.Status.PENDING);

        when(viewingRequests.findByRequesterId(requesterId, pageable))
                .thenReturn(new PageImpl<>(List.of(request), pageable, 1));
        when(listings.findAllById(any())).thenReturn(List.of(listing));

        var page = service().findMine(requesterId, pageable);

        assertThat(page.totalElements()).isEqualTo(1);
        assertThat(page.items()).hasSize(1);
        var item = page.items().getFirst();
        assertThat(item.id()).isEqualTo(requestId);
        assertThat(item.listingId()).isEqualTo(listingId);
        assertThat(item.listingTitle()).isEqualTo("Studio gần trường");
        assertThat(item.listingStatus()).isEqualTo("PUBLISHED");
        assertThat(item.status()).isEqualTo("PENDING");
        assertThat(item.occupantCount()).isEqualTo(2);
        assertThat(item.note()).isEqualTo("Xem sáng");
    }

    @Test
    void cancelLocksPendingRequestAndTransitionsToCancelled() {
        UUID ownerId = UUID.randomUUID();
        UUID requesterId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();

        ViewingRequest request = viewingRequest(requestId, listingId, requesterId, ViewingRequest.Status.PENDING);
        Listing listing = listing(listingId, ownerId, Listing.Status.CLOSED, "Phòng đã đóng");

        when(viewingRequests.lockById(requestId)).thenReturn(Optional.of(request));
        when(listings.findById(listingId)).thenReturn(Optional.of(listing));

        var result = service().cancel(requesterId, requestId);

        assertThat(result.status()).isEqualTo("CANCELLED");
        assertThat(result.listingTitle()).isEqualTo("Phòng đã đóng");
        verify(viewingRequests).lockById(requestId);
        verify(viewingRequests).flush();
    }

    @Test
    void cancelOnAlreadyCancelledRequestIsIdempotentWithoutFlushing() {
        UUID ownerId = UUID.randomUUID();
        UUID requesterId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();

        ViewingRequest cancelled = viewingRequest(requestId, listingId, requesterId, ViewingRequest.Status.CANCELLED);
        Listing listing = listing(listingId, ownerId, Listing.Status.PUBLISHED, "Phòng sáng");

        when(viewingRequests.lockById(requestId)).thenReturn(Optional.of(cancelled));
        when(listings.findById(listingId)).thenReturn(Optional.of(listing));

        var result = service().cancel(requesterId, requestId);

        assertThat(result.status()).isEqualTo("CANCELLED");
        assertThat(result.listingTitle()).isEqualTo("Phòng sáng");
        verify(viewingRequests, never()).flush();
    }

    @Test
    void cancelRejectsNonPendingStatesWithConflict() {
        UUID requesterId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID acceptedId = UUID.randomUUID();
        UUID rejectedId = UUID.randomUUID();

        ViewingRequest accepted = viewingRequest(acceptedId, listingId, requesterId, ViewingRequest.Status.ACCEPTED);
        ViewingRequest rejected = viewingRequest(rejectedId, listingId, requesterId, ViewingRequest.Status.REJECTED);

        when(viewingRequests.lockById(acceptedId)).thenReturn(Optional.of(accepted));
        when(viewingRequests.lockById(rejectedId)).thenReturn(Optional.of(rejected));
        when(listings.findById(listingId)).thenReturn(Optional.empty());

        for (UUID id : List.of(acceptedId, rejectedId)) {
            assertThatThrownBy(() -> service().cancel(requesterId, id))
                    .isInstanceOf(BusinessException.class)
                    .satisfies(ex -> {
                        var business = (BusinessException) ex;
                        assertThat(business.getErrorCode()).isEqualTo(ErrorCode.INVALID_STATUS_TRANSITION);
                        assertThat(business.getMessageKey()).isEqualTo(MessageKeyConstant.VIEWING_INVALID_STATUS);
                    });
        }
        verify(viewingRequests, never()).flush();
    }

    @Test
    void cancelReturnsNotFoundForMissingOrOtherUsersRequest() {
        UUID requesterId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID existingId = UUID.randomUUID();
        UUID missingId = UUID.randomUUID();

        ViewingRequest request = viewingRequest(existingId, listingId, requesterId, ViewingRequest.Status.PENDING);
        when(viewingRequests.lockById(existingId)).thenReturn(Optional.of(request));
        when(viewingRequests.lockById(missingId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service().cancel(otherUserId, existingId))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.VIEWING_REQUEST_NOT_FOUND);

        assertThatThrownBy(() -> service().cancel(requesterId, missingId))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.VIEWING_REQUEST_NOT_FOUND);

        verify(viewingRequests, never()).flush();
    }

    private ViewingRequestService service() {
        return new ViewingRequestServiceImpl(viewingRequests, listings);
    }

    private ViewingRequest viewingRequest(
            UUID id, UUID listingId, UUID requesterId, ViewingRequest.Status status) {
        ViewingRequest request = new ViewingRequest();
        ReflectionTestUtils.setField(request, "id", id);
        request.setListingId(listingId);
        request.setRequesterId(requesterId);
        request.setPreferredAt(Instant.now().plus(1, ChronoUnit.DAYS));
        request.setOccupantCount(2);
        request.setHasPets(false);
        request.setNote("Xem sáng");
        request.setStatus(status);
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
}
