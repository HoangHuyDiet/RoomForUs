package com.olhub.roomforus.service.viewing;

import com.olhub.roomforus.dto.request.ViewingRequestRequest;
import com.olhub.roomforus.dto.response.ViewingRequestResponse;
import java.util.UUID;

public interface ViewingRequestService {
    ViewingRequestResponse create(UUID requesterId, UUID listingId, ViewingRequestRequest input);
}
