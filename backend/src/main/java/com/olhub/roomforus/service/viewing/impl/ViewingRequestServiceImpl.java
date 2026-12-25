package com.olhub.roomforus.service.viewing.impl;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.ViewingRequestRequest;
import com.olhub.roomforus.dto.request.ViewingRequestStatusRequest;
import com.olhub.roomforus.dto.response.PageResponse;
import com.olhub.roomforus.dto.response.ViewingRequestResponse;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.entity.ViewingRequest;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.UserRepository;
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
    private final UserRepository users;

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
        var requester = users.findById(requesterId).orElse(null);

        return response(saved, listing, requester);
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
        var requester = users.findById(requesterId).orElse(null);
        var items = page.stream()
                .map(request -> response(request, listingById.get(request.getListingId()), requester))
                .toList();
        return new PageResponse<>(items, page.getNumber(), page.getSize(), page.getTotalElements(), page.getTotalPages());
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<ViewingRequestResponse> findForListing(UUID ownerId, UUID listingId, Pageable pageable) {
        log.info("(findForListing) owner: {}, listing: {}", ownerId, listingId);
        var listing = listings.findById(listingId)
                .orElseThrow(() -> new BusinessException(ErrorCode.LISTING_NOT_FOUND));
        if (!listing.getOwnerId().equals(ownerId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.VIEWING_FORBIDDEN_LIST);
        }
        var page = viewingRequests.findByListingId(listingId, pageable);
        var requesterIds = page.stream().map(ViewingRequest::getRequesterId).distinct().toList();
        Map<UUID, User> userById = requesterIds.isEmpty()
                ? Map.of()
                : users.findAllById(requesterIds).stream()
                        .collect(Collectors.toMap(User::getId, Function.identity()));
        var items = page.stream()
                .map(request -> response(request, listing, userById.get(request.getRequesterId())))
                .toList();
        return new PageResponse<>(items, page.getNumber(), page.getSize(), page.getTotalElements(), page.getTotalPages());
    }

    @Override
    @Transactional
    public ViewingRequestResponse cancel(UUID requesterId, UUID requestId) {
        log.info("(cancel) requester: {}, request: {}", requesterId, requestId);
        return changeStatus(requesterId, requestId, ViewingRequestStatusRequest.Status.CANCELLED);
    }

    @Override
    @Transactional
    public ViewingRequestResponse changeStatus(
            UUID actorId, UUID requestId, ViewingRequestStatusRequest.Status targetStatus) {
        log.info("(changeStatus) actor: {}, request: {}, status: {}", actorId, requestId, targetStatus);
        var request = viewingRequests.lockById(requestId)
                .orElseThrow(() -> new BusinessException(ErrorCode.VIEWING_REQUEST_NOT_FOUND));

        if (targetStatus == ViewingRequestStatusRequest.Status.CANCELLED) {
            if (!request.getRequesterId().equals(actorId)) {
                throw new BusinessException(ErrorCode.VIEWING_REQUEST_NOT_FOUND);
            }
            var listing = listings.findById(request.getListingId()).orElse(null);
            if (request.getStatus() == ViewingRequest.Status.CANCELLED) {
                var requester = users.findById(request.getRequesterId()).orElse(null);
                return response(request, listing, requester);
            }
            if (request.getStatus() != ViewingRequest.Status.PENDING) {
                throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION, MessageKeyConstant.VIEWING_INVALID_STATUS);
            }
            request.setStatus(ViewingRequest.Status.CANCELLED);
            viewingRequests.flush();
            var requester = users.findById(request.getRequesterId()).orElse(null);
            return response(request, listing, requester);
        }

        var listing = (targetStatus == ViewingRequestStatusRequest.Status.ACCEPTED
                        ? listings.lockById(request.getListingId())
                        : listings.findById(request.getListingId()))
                .orElseThrow(() -> new BusinessException(ErrorCode.LISTING_NOT_FOUND));

        if (!listing.getOwnerId().equals(actorId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.VIEWING_FORBIDDEN_OWNER_ACTION);
        }

        if (request.getStatus() != ViewingRequest.Status.PENDING) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION, MessageKeyConstant.VIEWING_INVALID_STATUS);
        }

        if (targetStatus == ViewingRequestStatusRequest.Status.ACCEPTED
                && listing.getStatus() != Listing.Status.PUBLISHED) {
            throw new BusinessException(ErrorCode.LISTING_NOT_OPEN);
        }

        request.setStatus(ViewingRequest.Status.valueOf(targetStatus.name()));
        viewingRequests.flush();
        var requester = users.findById(request.getRequesterId()).orElse(null);

        return response(request, listing, requester);
    }

    private ViewingRequestResponse response(ViewingRequest request, Listing listing, User requester) {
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
                listing != null ? listing.getStatus().name() : null,
                requester != null ? requester.getFullName() : null
        );
    }
}
