package com.olhub.roomforus.controller;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.response.ListingResponse;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.service.listing.ListingService;
import com.olhub.roomforus.service.message.MessageService;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Slf4j
@Validated
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/listings")
public class ListingController {

        private final ListingService listingService;
        private final MessageService messageService;

        @GetMapping
        public ResponseGeneral<List<ListingResponse>> findListings(
                        @RequestParam(required = false) String area,
                        @RequestParam(required = false) @DecimalMin("0.0") BigDecimal minPrice,
                        @RequestParam(required = false) @DecimalMin("0.0") BigDecimal maxPrice,
                        @RequestParam(required = false) @Min(1) Integer occupants,
                        @RequestParam(required = false) Boolean petsAllowed) {
                log.info("(findListings) param: area={}, minPrice={}, maxPrice={}, occupants={}, petsAllowed={}",
                                area, minPrice, maxPrice, occupants, petsAllowed);
                List<ListingResponse> listings = listingService.findPublishedListings(
                                area, minPrice, maxPrice, occupants, petsAllowed);
                return new ResponseGeneral<>("SUCCESS", messageService.getMessage(
                                MessageKeyConstant.LISTING_LIST_SUCCESS, currentLocale()), listings);
        }

        @GetMapping("/{id}")
        public ResponseEntity<ResponseGeneral<ListingResponse>> findListing(@PathVariable UUID id) {
                log.info("(findListing) param: {}", id);
                return listingService.findPublishedListing(id)
                                .map(listing -> ResponseEntity.ok(new ResponseGeneral<>(
                                                "SUCCESS", messageService.getMessage(
                                                                MessageKeyConstant.LISTING_DETAIL_SUCCESS,
                                                                currentLocale()),
                                                listing)))
                                .orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).body(new ResponseGeneral<>(
                                                "LISTING_NOT_FOUND",
                                                messageService.getMessage(MessageKeyConstant.LISTING_NOT_FOUND,
                                                                currentLocale()),
                                                null)));
        }

        private Locale currentLocale() {
                return LocaleContextHolder.getLocale();
        }
}
