package com.olhub.roomforus.service.rental.impl;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.CreateRentalContractRequest;
import com.olhub.roomforus.dto.response.RentalContractResponse;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.RentalContract;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.RentalContractRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.service.rental.RentalContractService;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class RentalContractServiceImpl implements RentalContractService {
    private final ListingRepository listings;
    private final UserRepository users;
    private final RentalContractRepository contracts;

    @Override
    @Transactional(readOnly = true)
    public List<RentalContractResponse> findForListing(UUID owner, UUID listingId) {
        requireOwner(listings.findById(listingId), owner);
        var records = contracts.findByListingIdOrderByCreatedAtDescIdDesc(listingId);
        var tenants = users.findAllById(records.stream().map(RentalContract::getTenantId).distinct().toList())
                .stream().collect(Collectors.toMap(User::getId, Function.identity()));
        return records.stream().map(contract -> response(contract, tenants.get(contract.getTenantId()))).toList();
    }

    @Override
    @Transactional
    public RentalContractResponse create(UUID owner, UUID listingId, CreateRentalContractRequest input) {
        requireOwner(listings.lockById(listingId), owner);
        if (contracts.existsByListingIdAndEndedAtIsNull(listingId)) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION, "rental.active-exists");
        }
        User tenant = users.findByEmail(input.tenantEmail().strip().toLowerCase(Locale.ROOT))
                .filter(user -> !user.getId().equals(owner))
                .orElseThrow(() -> new BusinessException(ErrorCode.VALIDATION_ERROR, "rental.invalid-tenant"));
        var contract = new RentalContract();
        contract.setListingId(listingId);
        contract.setTenantId(tenant.getId());
        contract.setStartsOn(input.startsOn());
        contract.setMonthlyRent(input.monthlyRent());
        return response(contracts.saveAndFlush(contract), tenant);
    }

    @Override
    @Transactional
    public RentalContractResponse end(UUID owner, UUID listingId, UUID contractId) {
        requireOwner(listings.lockById(listingId), owner);
        var contract = contracts.findByIdAndListingId(contractId, listingId)
                .orElseThrow(() -> new BusinessException(ErrorCode.LISTING_NOT_FOUND, "rental.not-found"));
        if (contract.getEndedAt() == null) contract.setEndedAt(Instant.now());
        return response(contract, users.findById(contract.getTenantId()).orElseThrow());
    }

    private void requireOwner(Optional<Listing> listing, UUID owner) {
        if (listing.filter(value -> value.getOwnerId().equals(owner)).isEmpty()) {
            throw new BusinessException(ErrorCode.LISTING_NOT_FOUND);
        }
    }

    private RentalContractResponse response(RentalContract value, User tenant) {
        return new RentalContractResponse(value.getId(), value.getListingId(), value.getTenantId(), tenant.getFullName(),
                tenant.getEmail(), value.getStartsOn(), value.getMonthlyRent(),
                value.getEndedAt() == null ? "ACTIVE" : "ENDED", value.getEndedAt());
    }
}
