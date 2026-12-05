package com.olhub.roomforus.service.savedlisting;

import com.olhub.roomforus.dto.response.SavedListingResponse;
import java.util.List;
import java.util.UUID;

public interface SavedListingService {

    void save(UUID userId, UUID listingId);

    void remove(UUID userId, UUID listingId);

    List<SavedListingResponse> findAllByUserId(UUID userId);
}
