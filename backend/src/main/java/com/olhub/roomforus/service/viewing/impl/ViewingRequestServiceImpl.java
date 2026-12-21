package com.olhub.roomforus.service.viewing.impl;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.ViewingRequestRequest;
import com.olhub.roomforus.dto.response.ViewingRequestResponse;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.ViewingRequest;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.ViewingRequestRepository;
import com.olhub.roomforus.service.viewing.ViewingRequestService;
import java.time.Instant;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class ViewingRequestServiceImpl implements ViewingRequestService {
    private final ViewingRequestRepository viewingRequests;
    private final ListingRepository listings;

    @Override
    @Transactional
    public ViewingRequestResponse create(UUID requesterId, UUID listingId, ViewingRequestRequest input) {
        log.info("(create) requester: {}, listing: {}", requesterId, listingId);

        var listing = listings.lockById(listingId)
                .orElseThrow(() -> new BusinessException(ErrorCode.LISTING_NOT_FOUND));

        if (listing.getStatus() != Listing.Status.PUBLISHED) {
            throw new BusinessException(ErrorCode.VIEWING_NOT_PUBLISHED);
        }

        if (listing.getOwnerId().equals(requesterId)) {
            throw new BusinessException(ErrorCode.VIEWING_SELF_REQUEST);
        }

        if (input.preferredAt() == null || !input.preferredAt().isAfter(Instant.now())) {
            throw new BusinessException(ErrorCode.VIEWING_INVALID_TIME);
        }

        if (input.occupantCount() < 1 || input.occupantCount() > listing.getMaxOccupants()) {
            throw new BusinessException(ErrorCode.VIEWING_EXCEEDS_OCCUPANTS);
        }

        if (input.hasPets() && !listing.isPetsAllowed()) {
            throw new BusinessException(ErrorCode.VIEWING_PETS_NOT_ALLOWED);
        }

        if (viewingRequests.existsByListingIdAndRequesterIdAndPreferredAtAndStatus(
                listingId, requesterId, input.preferredAt(), ViewingRequest.Status.PENDING)) {
            throw new BusinessException(ErrorCode.VIEWING_DUPLICATE_REQUEST);
        }

        var request = new ViewingRequest();
        request.setListingId(listingId);
        request.setRequesterId(requesterId);
        request.setPreferredAt(input.preferredAt());
        request.setOccupantCount(input.occupantCount());
        request.setHasPets(input.hasPets());
        request.setNote(input.note());
        request.setStatus(ViewingRequest.Status.PENDING);

        var saved = viewingRequests.save(request);

        return new ViewingRequestResponse(
                saved.getId(),
                saved.getListingId(),
                saved.getRequesterId(),
                saved.getPreferredAt(),
                saved.getOccupantCount(),
                saved.isHasPets(),
                saved.getNote(),
                saved.getStatus().name(),
                saved.getCreatedAt()
        );
    }
}
