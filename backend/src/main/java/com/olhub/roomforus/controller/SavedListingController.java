package com.olhub.roomforus.controller;

import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.dto.response.SavedListingResponse;
import com.olhub.roomforus.service.savedlisting.SavedListingService;
import com.olhub.roomforus.utils.SecurityUtils;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Slf4j
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/saved-listings")
public class SavedListingController {

    private final SavedListingService savedListingService;

    @PutMapping("/{listingId}")
    public ResponseGeneral<Void> save(@PathVariable UUID listingId) {
        UUID userId = currentUserId();
        log.info("(save) userId: {}, listingId: {}", userId, listingId);
        savedListingService.save(userId, listingId);
        return new ResponseGeneral<>("SUCCESS", "Đã lưu tin phòng", null);
    }

    @DeleteMapping("/{listingId}")
    public ResponseGeneral<Void> remove(@PathVariable UUID listingId) {
        UUID userId = currentUserId();
        log.info("(remove) userId: {}, listingId: {}", userId, listingId);
        savedListingService.remove(userId, listingId);
        return new ResponseGeneral<>("SUCCESS", "Đã bỏ lưu tin phòng", null);
    }

    @GetMapping
    public ResponseGeneral<List<SavedListingResponse>> getSavedListings() {
        UUID userId = currentUserId();
        log.info("(getSavedListings) userId: {}", userId);
        return new ResponseGeneral<>("SUCCESS", "Danh sách tin đã lưu", savedListingService.findAllByUserId(userId));
    }

    private UUID currentUserId() {
        return SecurityUtils.getCurrentUserId()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
    }
}
