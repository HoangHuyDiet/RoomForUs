package com.olhub.roomforus.service.listing;

import com.olhub.roomforus.dto.request.ListingRequest;
import com.olhub.roomforus.dto.request.ListingStatusRequest;
import com.olhub.roomforus.dto.response.ListingResponse;
import com.olhub.roomforus.dto.response.PageResponse;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Pageable;

public interface ListingService {
    PageResponse<ListingResponse> findMine(UUID owner, Pageable pageable);
    List<ListingResponse> searchPublished(
            String q, boolean roommateOnly, String area, BigDecimal minPrice, BigDecimal maxPrice,
            Integer occupants, Boolean petsAllowed);
    ListingResponse findPublished(UUID id);
    ListingResponse create(UUID owner, ListingRequest input);
    ListingResponse update(UUID owner, UUID id, ListingRequest input);
    ListingResponse changeStatus(UUID owner, UUID id, ListingStatusRequest.Status status);
}
