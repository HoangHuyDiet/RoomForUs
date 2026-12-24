package com.olhub.roomforus.service.listing.impl;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.ListingRequest;
import com.olhub.roomforus.dto.request.ListingStatusRequest;
import com.olhub.roomforus.dto.response.ListingResponse;
import com.olhub.roomforus.dto.response.OwnerDashboardResponse;
import com.olhub.roomforus.dto.response.PageResponse;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.Listing.Status;
import com.olhub.roomforus.entity.ListingPhoto;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.ListingPhotoRepository;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.service.listing.ListingService;
import java.math.BigDecimal;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class ListingServiceImpl implements ListingService {
    @Override
    @Transactional(readOnly = true)
    public OwnerDashboardResponse ownerDashboard(UUID owner) {
        var counts = listings.countStatusesByOwner(owner).stream().collect(
                java.util.stream.Collectors.toMap(ListingRepository.StatusCount::getStatus,
                        ListingRepository.StatusCount::getTotal));
        return new OwnerDashboardResponse(counts.getOrDefault(Listing.Status.DRAFT, 0L),
                counts.getOrDefault(Listing.Status.PUBLISHED, 0L), counts.getOrDefault(Listing.Status.CLOSED, 0L));
    }
    private final ListingRepository listings;
    private final ListingPhotoRepository photos;
    private final UserRepository users;

    @Override
    @Transactional(readOnly = true)
    public PageResponse<ListingResponse> findMine(UUID owner, Pageable pageable) {
        log.info("(findMine) owner: {}", owner);
        var page = listings.findByOwnerId(owner, pageable);
        var ids = page.stream().map(Listing::getId).toList();
        var byListing = (ids.isEmpty() ? List.<ListingPhoto>of() : photos.findByListingIdInOrderBySortOrderAsc(ids)).stream()
                .collect(Collectors.groupingBy(ListingPhoto::getListingId));
        var items = page.stream().map(listing -> response(listing,
                byListing.getOrDefault(listing.getId(), List.of()))).toList();
        return new PageResponse<>(items, page.getNumber(), page.getSize(), page.getTotalElements(), page.getTotalPages());
    }

    @Override
    @Transactional(readOnly = true)
    public List<ListingResponse> searchPublished(
            String q, boolean roommateOnly, String area, BigDecimal minPrice, BigDecimal maxPrice,
            Integer occupants, Boolean petsAllowed) {
        String keyword = q == null ? "" : q.strip();
        String normalizedArea = area == null ? "" : area.strip();
        log.info("(searchPublished) area={}, minPrice={}, maxPrice={}, occupants={}, petsAllowed={}",
                normalizedArea, minPrice, maxPrice, occupants, petsAllowed);
        var matches = listings.searchPublished(keyword, roommateOnly, normalizedArea, minPrice, maxPrice, occupants, petsAllowed);
        if (matches.isEmpty()) {
            return List.of();
        }
        var ids = matches.stream().map(Listing::getId).toList();
        var byListing = photos.findByListingIdInOrderBySortOrderAsc(ids).stream()
                .collect(Collectors.groupingBy(ListingPhoto::getListingId));
        return matches.stream()
                .map(listing -> response(listing, byListing.getOrDefault(listing.getId(), List.of())))
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public ListingResponse findPublished(UUID id) {
        log.info("(findPublished) listing: {}", id);
        var listing = listings.findByIdAndStatus(id, Status.PUBLISHED)
                .orElseThrow(() -> new BusinessException(ErrorCode.LISTING_NOT_FOUND));
        boolean verified = users.findById(listing.getOwnerId())
                .filter(user -> user.getVerificationStatus() == User.VerificationStatus.VERIFIED).isPresent();
        return response(listing, photos.findByListingIdInOrderBySortOrderAsc(List.of(id)), verified);
    }

    @Override
    @Transactional
    public ListingResponse create(UUID owner, ListingRequest input) {
        log.info("(create) owner: {}", owner);
        var listing = new Listing();
        listing.setOwnerId(owner);
        apply(listing, input);
        listings.saveAndFlush(listing);
        return response(listing, savePhotos(listing.getId(), input.photos()));
    }

    @Override
    @Transactional
    public ListingResponse update(UUID owner, UUID id, ListingRequest input) {
        log.info("(update) listing: {}", id);
        var listing = lockOwned(owner, id);
        if (listing.getStatus() == Status.CLOSED) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }
        apply(listing, input);
        listings.flush();
        photos.removeForListing(id);
        return response(listing, savePhotos(id, input.photos()));
    }

    @Override
    @Transactional
    public ListingResponse changeStatus(UUID owner, UUID id, ListingStatusRequest.Status status) {
        log.info("(changeStatus) listing: {}", id);
        var listing = lockOwned(owner, id);
        Status next = Status.valueOf(status.name());
        Status current = listing.getStatus();
        if (current != next) {
            if (!(current == Status.DRAFT && next == Status.PUBLISHED
                    || current == Status.PUBLISHED && next == Status.CLOSED)) {
                throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
            }
            listing.setStatus(next);
            listings.flush();
        }
        return response(listing, photos.findByListingIdInOrderBySortOrderAsc(List.of(id)));
    }

    private Listing lockOwned(UUID owner, UUID id) {
        var listing = listings.lockById(id)
                .orElseThrow(() -> new BusinessException(ErrorCode.LISTING_NOT_FOUND));
        if (!listing.getOwnerId().equals(owner)) {
            throw new BusinessException(ErrorCode.FORBIDDEN);
        }
        return listing;
    }

    private void apply(Listing listing, ListingRequest input) {
        var lat = input.latitude();
        var lon = input.longitude();
        boolean clearLocation = Boolean.TRUE.equals(input.clearLocation());
        if ((lat == null) != (lon == null) || (lat != null &&
                (clearLocation || !Double.isFinite(lat) || !Double.isFinite(lon)
                        || Math.abs(lat) > 90 || Math.abs(lon) > 180))) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        if (input.photos().stream().map(ListingRequest.Photo::sortOrder).distinct().count() != input.photos().size()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        listing.setTitle(input.title().strip());
        listing.setDescription(input.description().strip());
        listing.setProvinceCity(input.provinceCity().strip());
        listing.setWardCommune(input.wardCommune().strip());
        listing.setStreetAddress(input.streetAddress().strip());
        listing.setMonthlyRent(input.monthlyRent());
        listing.setAreaM2(input.areaM2());
        listing.setMaxOccupants(input.maxOccupants());
        Integer spots = listing.getAvailableSpots();
        if (input.roommateWanted() != null) {
            spots = input.availableSpots();
            if (input.roommateWanted() != (spots != null)) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR);
            }
        } else if (input.availableSpots() != null) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        if (spots != null && spots > input.maxOccupants()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        listing.setAvailableSpots(spots);
        // Older clients omit both coordinates when editing unrelated fields.
        if (lat != null || clearLocation) {
            listing.setLatitude(lat);
            listing.setLongitude(lon);
        }
        listing.setFurnished(input.furnished());
        listing.setPetsAllowed(input.petsAllowed());
    }

    private List<ListingPhoto> savePhotos(UUID listingId, List<ListingRequest.Photo> input) {
        var items = input.stream().sorted(Comparator.comparing(ListingRequest.Photo::sortOrder)).map(value -> {
            var photo = new ListingPhoto();
            photo.setListingId(listingId);
            photo.setImageUrl(value.imageUrl());
            photo.setSortOrder(value.sortOrder());
            return photo;
        }).toList();
        return photos.saveAll(items);
    }

    private ListingResponse response(Listing listing, List<ListingPhoto> images) {
        return response(listing, images, null);
    }

    private ListingResponse response(Listing listing, List<ListingPhoto> images, Boolean ownerVerified) {
        return new ListingResponse(listing.getId(), listing.getOwnerId(),
                listing.getTitle(),
                listing.getDescription(),
                listing.getProvinceCity(),
                listing.getWardCommune(),
                listing.getStreetAddress(),
                listing.getLatitude(),
                listing.getLongitude(),
                listing.getMonthlyRent(),
                listing.getAreaM2(),
                listing.getMaxOccupants(),
                listing.getAvailableSpots() != null,
                listing.getAvailableSpots(),
                listing.isFurnished(),
                listing.isPetsAllowed(),
                listing.getStatus().name(), listing.getCreatedAt(), listing.getUpdatedAt(),
                images.stream().map(photo -> new ListingResponse.Photo(photo.getImageUrl(), photo.getSortOrder())).toList(),
                ownerVerified);
    }
}
