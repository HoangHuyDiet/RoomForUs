package com.olhub.roomforus.controller;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.ViewingRequestRequest;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.dto.response.ViewingRequestResponse;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.service.message.MessageService;
import com.olhub.roomforus.service.viewing.ViewingRequestService;
import com.olhub.roomforus.utils.SecurityUtils;
import jakarta.validation.Valid;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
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
        var requesterId = SecurityUtils.getCurrentUserId()
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
        var data = viewingRequests.create(requesterId, listingId, input);
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.VIEWING_SUCCESS, locale), data);
    }
}
