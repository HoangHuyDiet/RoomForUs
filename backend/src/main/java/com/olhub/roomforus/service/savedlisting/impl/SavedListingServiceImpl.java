package com.olhub.roomforus.service.savedlisting.impl;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.response.SavedListingResponse;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.ListingPhoto;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.ListingPhotoRepository;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.SavedListingRepository;
import com.olhub.roomforus.service.savedlisting.SavedListingService;
import com.olhub.roomforus.utils.UuidV7Generator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class SavedListingServiceImpl implements SavedListingService {

    private final SavedListingRepository savedListingRepository;
    private final ListingRepository listingRepository;
    private final ListingPhotoRepository listingPhotoRepository;

    @Override
    @Transactional
    public void save(UUID userId, UUID listingId) {
        log.info("(save) userId: {}, listingId: {}", userId, listingId);
        if (!listingRepository.existsByIdAndStatus(listingId, Listing.Status.PUBLISHED)) {
            throw new BusinessException(ErrorCode.LISTING_NOT_FOUND);
        }

        // Atomic upsert makes repeated and concurrent saves idempotent.
        savedListingRepository.saveIfAbsent(UuidV7Generator.generate(), userId, listingId);
    }

    @Override
    @Transactional
    public void remove(UUID userId, UUID listingId) {
        log.info("(remove) userId: {}, listingId: {}", userId, listingId);
        savedListingRepository.deleteByUserIdAndListingId(userId, listingId);
    }

    @Override
    @Transactional(readOnly = true)
    public List<SavedListingResponse> findAllByUserId(UUID userId) {
        log.info("(findAllByUserId) userId: {}", userId);
        List<UUID> orderedListingIds = savedListingRepository.findListingIdsByUserIdOrderByCreatedAtDesc(userId);
        if (orderedListingIds.isEmpty()) {
            return List.of();
        }

        Map<UUID, Listing> publishedById = listingRepository
                .findByIdInAndStatus(orderedListingIds, Listing.Status.PUBLISHED).stream()
                .collect(Collectors.toMap(Listing::getId, Function.identity()));
        List<UUID> publishedIds = orderedListingIds.stream().filter(publishedById::containsKey).toList();
        Map<UUID, List<ListingPhoto>> photosByListingId = publishedIds.isEmpty()
                ? Map.of()
                : listingPhotoRepository.findByListingIdInOrderBySortOrderAsc(publishedIds).stream()
                        .collect(Collectors.groupingBy(ListingPhoto::getListingId));

        return orderedListingIds.stream()
                .map(publishedById::get)
                .filter(java.util.Objects::nonNull)
                .map(listing -> toResponse(listing, photosByListingId.getOrDefault(listing.getId(), List.of())))
                .toList();
    }

    private SavedListingResponse toResponse(Listing listing, List<ListingPhoto> photos) {
        String photoUrl = photos.isEmpty() ? null : photos.get(0).getImageUrl();
        return new SavedListingResponse(
                listing.getId(),
                listing.getTitle(),
                listing.getProvinceCity(),
                listing.getWardCommune(),
                listing.getMonthlyRent(),
                listing.getAreaM2(),
                listing.getMaxOccupants(),
                listing.getAvailableSpots() != null,
                listing.getAvailableSpots(),
                photoUrl);
    }
}
