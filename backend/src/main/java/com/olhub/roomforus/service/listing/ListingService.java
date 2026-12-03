package com.olhub.roomforus.service.listing;

import com.olhub.roomforus.dto.response.ListingResponse;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ListingService {

    List<ListingResponse> findPublishedListings(
            String area, BigDecimal minPrice, BigDecimal maxPrice, Integer occupants, Boolean petsAllowed);

    Optional<ListingResponse> findPublishedListing(UUID id);
}
