package com.olhub.roomforus.controller;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.dto.response.SavedListingResponse;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.service.message.MessageService;
import com.olhub.roomforus.service.savedlisting.SavedListingService;
import com.olhub.roomforus.utils.SecurityUtils;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Slf4j
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/saved-listings")
public class SavedListingController {

    private final SavedListingService savedListingService;
    private final MessageService messages;

    @PutMapping("/{listingId}")
    public ResponseGeneral<Void> save(@PathVariable UUID listingId, Locale locale) {
        UUID userId = currentUserId();
        log.info("(save) userId: {}, listingId: {}", userId, listingId);
        savedListingService.save(userId, listingId);
        return ok(MessageKeyConstant.SAVED_LISTING_SAVED, null, locale);
    }

    @DeleteMapping("/{listingId}")
    public ResponseGeneral<Void> remove(@PathVariable UUID listingId, Locale locale) {
        UUID userId = currentUserId();
        log.info("(remove) userId: {}, listingId: {}", userId, listingId);
        savedListingService.remove(userId, listingId);
        return ok(MessageKeyConstant.SAVED_LISTING_REMOVED, null, locale);
    }

    @GetMapping
    public ResponseGeneral<List<SavedListingResponse>> getSavedListings(Locale locale) {
        UUID userId = currentUserId();
        log.info("(getSavedListings) userId: {}", userId);
        return ok(MessageKeyConstant.SAVED_LISTINGS_LOADED, savedListingService.findAllByUserId(userId), locale);
    }

    private UUID currentUserId() {
        return SecurityUtils.getCurrentUserId()
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
    }

    private <T> ResponseGeneral<T> ok(String messageKey, T data, Locale locale) {
        return new ResponseGeneral<>("OK", messages.getMessage(messageKey, locale), data);
    }
}
