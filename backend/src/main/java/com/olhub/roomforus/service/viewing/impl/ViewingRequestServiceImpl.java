package com.olhub.roomforus.service.viewing.impl;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.ViewingRequestRequest;
import com.olhub.roomforus.dto.response.PageResponse;
import com.olhub.roomforus.dto.response.ViewingRequestResponse;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.ViewingRequest;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.ViewingRequestRepository;
import com.olhub.roomforus.service.viewing.ViewingRequestService;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Pageable;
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

        var saved = viewingRequests.saveAndFlush(request);

        return response(saved, listing);
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<ViewingRequestResponse> findMine(UUID requesterId, Pageable pageable) {
        log.info("(findMine) requester: {}", requesterId);
        var page = viewingRequests.findByRequesterId(requesterId, pageable);
        var listingIds = page.stream().map(ViewingRequest::getListingId).distinct().toList();
        Map<UUID, Listing> listingById = listingIds.isEmpty()
                ? Map.of()
                : listings.findAllById(listingIds).stream()
                        .collect(Collectors.toMap(Listing::getId, Function.identity()));
        var items = page.stream()
                .map(request -> response(request, listingById.get(request.getListingId())))
                .toList();
        return new PageResponse<>(items, page.getNumber(), page.getSize(), page.getTotalElements(), page.getTotalPages());
    }

    @Override
    @Transactional
    public ViewingRequestResponse cancel(UUID requesterId, UUID requestId) {
        log.info("(cancel) requester: {}, request: {}", requesterId, requestId);
        var request = viewingRequests.lockById(requestId)
                .orElseThrow(() -> new BusinessException(ErrorCode.VIEWING_REQUEST_NOT_FOUND));

        if (!request.getRequesterId().equals(requesterId)) {
            throw new BusinessException(ErrorCode.VIEWING_REQUEST_NOT_FOUND);
        }

        var listing = listings.findById(request.getListingId()).orElse(null);

        if (request.getStatus() == ViewingRequest.Status.CANCELLED) {
            return response(request, listing);
        }

        if (request.getStatus() != ViewingRequest.Status.PENDING) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION, MessageKeyConstant.VIEWING_INVALID_STATUS);
        }

        request.setStatus(ViewingRequest.Status.CANCELLED);
        viewingRequests.flush();

        return response(request, listing);
    }

    private ViewingRequestResponse response(ViewingRequest request, Listing listing) {
        return new ViewingRequestResponse(
                request.getId(),
                request.getListingId(),
                request.getRequesterId(),
                request.getPreferredAt(),
                request.getOccupantCount(),
                request.isHasPets(),
                request.getNote(),
                request.getStatus().name(),
                request.getCreatedAt(),
                request.getUpdatedAt(),
                listing != null ? listing.getTitle() : null,
                listing != null ? listing.getStatus().name() : null
        );
    }
}
