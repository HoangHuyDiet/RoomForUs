package com.olhub.roomforus.controller;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.CreateRentalContractRequest;
import com.olhub.roomforus.dto.response.RentalContractResponse;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.service.rental.RentalContractService;
import com.olhub.roomforus.service.message.MessageService;
import com.olhub.roomforus.utils.SecurityUtils;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/me/listings/{listingId}/rental-contracts")
public class RentalContractController {
    private final RentalContractService contracts;
    private final MessageService messages;

    @GetMapping
    public ResponseGeneral<List<RentalContractResponse>> list(@PathVariable UUID listingId, Locale locale) {
        return ok(contracts.findForListing(owner(), listingId), locale);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ResponseGeneral<RentalContractResponse> create(@PathVariable UUID listingId,
            @Valid @RequestBody CreateRentalContractRequest input, Locale locale) {
        return ok(contracts.create(owner(), listingId, input), locale);
    }

    @PatchMapping("/{contractId}/end")
    public ResponseGeneral<RentalContractResponse> end(@PathVariable UUID listingId, @PathVariable UUID contractId,
            Locale locale) {
        return ok(contracts.end(owner(), listingId, contractId), locale);
    }

    private UUID owner() {
        return SecurityUtils.getCurrentUserId().orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
    }

    private <T> ResponseGeneral<T> ok(T data, Locale locale) {
        return new ResponseGeneral<>("OK", messages.getMessage("rental.success", locale), data);
    }
}
