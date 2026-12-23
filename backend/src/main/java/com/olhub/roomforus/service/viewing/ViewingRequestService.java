package com.olhub.roomforus.service.viewing;

import com.olhub.roomforus.dto.request.ViewingRequestRequest;
import com.olhub.roomforus.dto.response.PageResponse;
import com.olhub.roomforus.dto.response.ViewingRequestResponse;
import java.util.UUID;
import org.springframework.data.domain.Pageable;

public interface ViewingRequestService {
    ViewingRequestResponse create(UUID requesterId, UUID listingId, ViewingRequestRequest input);

    PageResponse<ViewingRequestResponse> findMine(UUID requesterId, Pageable pageable);

    ViewingRequestResponse cancel(UUID requesterId, UUID requestId);
}
