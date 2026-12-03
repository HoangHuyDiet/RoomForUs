package com.olhub.roomforus.service.listing.impl;

import com.olhub.roomforus.dto.response.ListingResponse;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.ListingPhoto;
import com.olhub.roomforus.repository.ListingPhotoRepository;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.service.listing.ListingService;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@RequiredArgsConstructor
public class ListingServiceImpl implements ListingService {

    private final ListingRepository listingRepository;
    private final ListingPhotoRepository listingPhotoRepository;

    @Override
    public List<ListingResponse> findPublishedListings(
            String area, BigDecimal minPrice, BigDecimal maxPrice, Integer occupants, Boolean petsAllowed) {
        log.info("(findPublishedListings) param: area={}, minPrice={}, maxPrice={}, occupants={}, petsAllowed={}",
                area, minPrice, maxPrice, occupants, petsAllowed);
        List<Listing> listings = listingRepository.findPublishedListings(area, minPrice, maxPrice, occupants, petsAllowed);
        if (listings.isEmpty()) {
            return List.of();
        }

        List<UUID> listingIds = listings.stream().map(Listing::getId).toList();
        Map<UUID, List<String>> photosByListing = listingPhotoRepository
                .findByListingIdInOrderBySortOrderAsc(listingIds)
                .stream()
                .collect(Collectors.groupingBy(
                        ListingPhoto::getListingId,
                        Collectors.mapping(ListingPhoto::getImageUrl, Collectors.toList())));

        return listings.stream()
                .map(listing -> toResponse(listing, photosByListing.getOrDefault(listing.getId(), List.of())))
                .toList();
    }

    @Override
    public Optional<ListingResponse> findPublishedListing(UUID id) {
        log.info("(findPublishedListing) param: {}", id);
        return listingRepository.findByIdAndStatus(id, Listing.Status.PUBLISHED)
                .map(listing -> toResponse(
                        listing,
                        listingPhotoRepository.findByListingIdOrderBySortOrderAsc(listing.getId()).stream()
                                .map(ListingPhoto::getImageUrl)
                                .toList()));
    }

    private ListingResponse toResponse(Listing listing, List<String> photoUrls) {
        return new ListingResponse(
                listing.getId(),
                listing.getTitle(),
                listing.getDescription(),
                listing.getProvinceCity(),
                listing.getWardCommune(),
                listing.getStreetAddress(),
                listing.getMonthlyRent(),
                listing.getAreaM2(),
                listing.getMaxOccupants(),
                listing.isFurnished(),
                listing.isPetsAllowed(),
                photoUrls);
    }
}
