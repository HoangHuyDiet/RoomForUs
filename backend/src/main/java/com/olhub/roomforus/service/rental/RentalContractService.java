package com.olhub.roomforus.service.rental;

import com.olhub.roomforus.dto.request.CreateRentalContractRequest;
import com.olhub.roomforus.dto.response.RentalContractResponse;
import java.util.List;
import java.util.UUID;

public interface RentalContractService {
    List<RentalContractResponse> findForListing(UUID owner, UUID listingId);
    RentalContractResponse create(UUID owner, UUID listingId, CreateRentalContractRequest input);
    RentalContractResponse end(UUID owner, UUID listingId, UUID contractId);
}
