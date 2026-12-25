package com.olhub.roomforus.controller;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.request.ListingRequest;
import com.olhub.roomforus.dto.request.ListingStatusRequest;
import com.olhub.roomforus.dto.response.ListingResponse;
import com.olhub.roomforus.dto.response.OwnerDashboardResponse;
import com.olhub.roomforus.dto.response.PageResponse;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.service.listing.ListingService;
import com.olhub.roomforus.service.message.MessageService;
import com.olhub.roomforus.utils.SecurityUtils;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Slf4j
@Validated
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class ListingController {
    private final ListingService listings;
    private final MessageService messages;

    @GetMapping("/listings")
    public ResponseGeneral<List<ListingResponse>> searchPublic(
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "false") boolean roommateOnly,
            @RequestParam(required = false) String area,
            @RequestParam(required = false) @DecimalMin("0.0") BigDecimal minPrice,
            @RequestParam(required = false) @DecimalMin("0.0") BigDecimal maxPrice,
            @RequestParam(required = false) @Min(1) Integer occupants,
            @RequestParam(required = false) Boolean petsAllowed,
            Locale locale) {
        log.info("(searchPublic) area={}, minPrice={}, maxPrice={}, occupants={}, petsAllowed={}",
                area, minPrice, maxPrice, occupants, petsAllowed);
        return ok(listings.searchPublished(q, roommateOnly, area, minPrice, maxPrice, occupants, petsAllowed), locale);
    }

    @GetMapping("/me/listings")
    public ResponseGeneral<PageResponse<ListingResponse>> mine(
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size, Locale locale) {
        log.info("(mine) page: {}, size: {}", page, size);
        if (page < 0 || size < 1 || size > 50 || (long) page * size > Integer.MAX_VALUE) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        return ok(listings.findMine(owner(), PageRequest.of(page, size, Sort.by(
                Sort.Order.desc("createdAt"), Sort.Order.desc("id")))), locale);
    }

    @GetMapping("/me/owner-dashboard")
    public ResponseGeneral<OwnerDashboardResponse> ownerDashboard(Locale locale) {
        return ok(listings.ownerDashboard(owner()), locale);
    }

    @PostMapping("/listings")
    @ResponseStatus(HttpStatus.CREATED)
    public ResponseGeneral<ListingResponse> create(@Valid @RequestBody ListingRequest input, Locale locale) {
        log.info("(create)");
        return ok(listings.create(owner(), input), locale);
    }

    @GetMapping("/listings/{id}")
    public ResponseGeneral<ListingResponse> published(@PathVariable UUID id, Locale locale) {
        log.info("(published) listing: {}", id);
        return ok(listings.findPublished(id), locale);
    }

    @PutMapping("/listings/{id}")
    public ResponseGeneral<ListingResponse> update(
            @PathVariable UUID id, @Valid @RequestBody ListingRequest input, Locale locale) {
        log.info("(update) listing: {}", id);
        return ok(listings.update(owner(), id, input), locale);
    }

    @PatchMapping("/listings/{id}/status")
    public ResponseGeneral<ListingResponse> status(
            @PathVariable UUID id, @Valid @RequestBody ListingStatusRequest input, Locale locale) {
        log.info("(status) listing: {}", id);
        return ok(listings.changeStatus(owner(), id, input.status()), locale);
    }

    private UUID owner() {
        return SecurityUtils.getCurrentUserId().orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
    }

    private <T> ResponseGeneral<T> ok(T data, Locale locale) {
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.LISTING_SUCCESS, locale), data);
    }
}
