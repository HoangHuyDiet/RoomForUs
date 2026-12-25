package com.olhub.roomforus.controller;

import com.olhub.roomforus.dto.Feedback.*;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.service.feedback.ListingReportService;
import com.olhub.roomforus.service.feedback.RentalFeedbackService;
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
@RequestMapping("/api/v1")
public class FeedbackController {
    private final RentalFeedbackService rentals;
    private final ListingReportService reports;
    private final MessageService messages;

    @GetMapping("/me/rental-contracts")
    public ResponseGeneral<List<Rental>> mine(Locale locale) {
        return ok(rentals.rentals(actor()), locale);
    }

    @GetMapping("/listings/{listing}/reviews")
    public ResponseGeneral<List<Review>> reviews(@PathVariable UUID listing, Locale locale) {
        return ok(rentals.reviews(listing), locale);
    }

    @PostMapping("/rental-contracts/{contract}/reviews")
    @ResponseStatus(HttpStatus.CREATED)
    public ResponseGeneral<Review> review(@PathVariable UUID contract, @Valid @RequestBody Rate input, Locale locale) {
        return ok(rentals.review(actor(), contract, input), locale);
    }

    @GetMapping("/rental-contracts/{contract}/incidents")
    public ResponseGeneral<List<Incident>> incidents(@PathVariable UUID contract, Locale locale) {
        return ok(rentals.incidents(actor(), contract), locale);
    }

    @PostMapping("/rental-contracts/{contract}/incidents")
    @ResponseStatus(HttpStatus.CREATED)
    public ResponseGeneral<Incident> create(@PathVariable UUID contract,
            @Valid @RequestBody NewIncident input, Locale locale) {
        return ok(rentals.reportIncident(actor(), contract, input), locale);
    }

    @PatchMapping("/rental-contracts/{contract}/incidents/{incident}")
    public ResponseGeneral<Incident> advance(@PathVariable UUID contract, @PathVariable UUID incident,
            @Valid @RequestBody ChangeStatus input, Locale locale) {
        return ok(rentals.advance(actor(), contract, incident, input.status()), locale);
    }

    @PostMapping("/listings/{listing}/reports")
    @ResponseStatus(HttpStatus.CREATED)
    public ResponseGeneral<Receipt> report(@PathVariable UUID listing, @Valid @RequestBody NewReport input, Locale locale) {
        return ok(reports.submit(actor(), listing, input), locale);
    }

    @GetMapping("/listing-reports")
    public ResponseGeneral<List<Report>> queue(Locale locale) {
        return ok(reports.pending(actor()), locale);
    }

    @PatchMapping("/listing-reports/{report}")
    public ResponseGeneral<Receipt> decide(@PathVariable UUID report,
            @Valid @RequestBody ChangeStatus input, Locale locale) {
        return ok(reports.decide(actor(), report, input.status()), locale);
    }

    private UUID actor() {
        return SecurityUtils.getCurrentUserId().orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
    }

    private <T> ResponseGeneral<T> ok(T data, Locale locale) {
        return new ResponseGeneral<>("OK", messages.getMessage("feedback.ok", locale), data);
    }
}
