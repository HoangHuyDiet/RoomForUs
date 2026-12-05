package com.olhub.roomforus.service.savedlisting.impl;

import com.olhub.roomforus.dto.response.SavedListingResponse;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.ListingPhoto;
import com.olhub.roomforus.entity.SavedListing;
import com.olhub.roomforus.repository.ListingPhotoRepository;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.SavedListingRepository;
import com.olhub.roomforus.service.savedlisting.SavedListingService;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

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
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy tin phòng đang hiển thị");
        }

        // Atomic upsert makes repeated and concurrent saves idempotent.
        savedListingRepository.saveIfAbsent(UUID.randomUUID(), userId, listingId);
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
        return savedListingRepository.findAllByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(SavedListing::getListingId)
                .map(listingRepository::findById)
                .flatMap(java.util.Optional::stream)
                .filter(listing -> listing.getStatus() == Listing.Status.PUBLISHED)
                .map(listing -> toResponse(listing))
                .toList();
    }

    private SavedListingResponse toResponse(Listing listing) {
        String photoUrl = listingPhotoRepository.findFirstByListingIdOrderBySortOrderAsc(listing.getId())
                .map(ListingPhoto::getImageUrl)
                .orElse(null);
        return new SavedListingResponse(
                listing.getId(),
                listing.getTitle(),
                listing.getProvinceCity(),
                listing.getWardCommune(),
                listing.getMonthlyRent(),
                listing.getAreaM2(),
                listing.getMaxOccupants(),
                photoUrl);
    }
}
