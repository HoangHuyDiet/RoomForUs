package com.olhub.roomforus.service.listing;

import com.olhub.roomforus.dto.request.ListingRequest;
import com.olhub.roomforus.dto.request.ListingStatusRequest;
import com.olhub.roomforus.dto.response.ListingResponse;
import com.olhub.roomforus.dto.response.PageResponse;
import java.util.UUID;
import org.springframework.data.domain.Pageable;

public interface ListingService {
    PageResponse<ListingResponse> findMine(UUID owner, Pageable pageable);
    ListingResponse findPublished(UUID id);
    ListingResponse create(UUID owner, ListingRequest input);
    ListingResponse update(UUID owner, UUID id, ListingRequest input);
    ListingResponse changeStatus(UUID owner, UUID id, ListingStatusRequest.Status status);
}
