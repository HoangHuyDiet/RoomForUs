package com.olhub.roomforus.controller;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.ViewingRequestRequest;
import com.olhub.roomforus.dto.request.ViewingRequestStatusRequest;
import com.olhub.roomforus.dto.response.PageResponse;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.dto.response.ViewingRequestResponse;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.service.message.MessageService;
import com.olhub.roomforus.service.viewing.ViewingRequestService;
import com.olhub.roomforus.utils.SecurityUtils;
import jakarta.validation.Valid;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Slf4j
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class ViewingRequestController {
    private final ViewingRequestService viewingRequests;
    private final MessageService messages;

    @PostMapping("/listings/{listingId}/viewing-requests")
    @ResponseStatus(HttpStatus.CREATED)
    public ResponseGeneral<ViewingRequestResponse> create(
            @PathVariable UUID listingId,
            @Valid @RequestBody ViewingRequestRequest input,
            Locale locale) {
        log.info("(create) listing: {}", listingId);
        var data = viewingRequests.create(currentUser(), listingId, input);
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.VIEWING_SUCCESS, locale), data);
    }

    @GetMapping("/me/viewing-requests")
    public ResponseGeneral<PageResponse<ViewingRequestResponse>> mine(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            Locale locale) {
        log.info("(mine) page: {}, size: {}", page, size);
        var data = viewingRequests.findMine(currentUser(), pageRequest(page, size));
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.VIEWING_LOADED, locale), data);
    }

    @GetMapping("/listings/{listingId}/viewing-requests")
    public ResponseGeneral<PageResponse<ViewingRequestResponse>> forListing(
            @PathVariable UUID listingId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            Locale locale) {
        log.info("(forListing) listing: {}, page: {}, size: {}", listingId, page, size);
        var data = viewingRequests.findForListing(currentUser(), listingId, pageRequest(page, size));
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.VIEWING_LOADED, locale), data);
    }

    @PatchMapping("/me/viewing-requests/{id}/cancel")
    public ResponseGeneral<ViewingRequestResponse> cancel(
            @PathVariable UUID id,
            Locale locale) {
        log.info("(cancel) request: {}", id);
        var data = viewingRequests.cancel(currentUser(), id);
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.VIEWING_CANCELLED, locale), data);
    }

    @PatchMapping("/viewing-requests/{requestId}/status")
    public ResponseGeneral<ViewingRequestResponse> changeStatus(
            @PathVariable UUID requestId,
            @Valid @RequestBody ViewingRequestStatusRequest input,
            Locale locale) {
        log.info("(changeStatus) request: {}, status: {}", requestId, input.status());
        var data = viewingRequests.changeStatus(currentUser(), requestId, input.status());
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.VIEWING_STATUS_UPDATED, locale), data);
    }

    private UUID currentUser() {
        return SecurityUtils.getCurrentUserId()
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
    }

    private Pageable pageRequest(int page, int size) {
        if (page < 0 || size < 1 || size > 50 || (long) page * size > Integer.MAX_VALUE) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        return PageRequest.of(page, size, Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id")));
    }
}
