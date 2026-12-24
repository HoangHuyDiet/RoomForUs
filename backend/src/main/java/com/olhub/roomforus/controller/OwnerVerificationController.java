package com.olhub.roomforus.controller;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.service.message.MessageService;
import com.olhub.roomforus.service.verification.OwnerVerificationService;
import com.olhub.roomforus.service.verification.OwnerVerificationService.Applicant;
import com.olhub.roomforus.service.verification.OwnerVerificationService.Decision;
import com.olhub.roomforus.service.verification.OwnerVerificationService.Profile;
import com.olhub.roomforus.utils.SecurityUtils;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1")
public class OwnerVerificationController {
    private final OwnerVerificationService verification;
    private final MessageService messages;

    public record Submission(@NotBlank @Size(max = 500) String note) {}
    public record Review(@NotNull Decision decision) {}

    @GetMapping("/me/owner-verification")
    public ResponseGeneral<Profile> profile(Locale locale) {
        return ok(verification.profile(actor()), locale);
    }

    @PostMapping("/me/owner-verification")
    public ResponseGeneral<Profile> submit(@Valid @RequestBody Submission input, Locale locale) {
        return ok(verification.submit(actor(), input.note()), locale);
    }

    @GetMapping("/owner-verification/reviews")
    public ResponseGeneral<List<Applicant>> pending(Locale locale) {
        return ok(verification.pending(actor()), locale);
    }

    @PatchMapping("/owner-verification/reviews/{applicant}")
    public ResponseGeneral<Void> decide(@PathVariable UUID applicant, @Valid @RequestBody Review input, Locale locale) {
        verification.decide(actor(), applicant, input.decision());
        return ok(null, locale);
    }

    private UUID actor() {
        return SecurityUtils.getCurrentUserId().orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
    }

    private <T> ResponseGeneral<T> ok(T data, Locale locale) {
        return new ResponseGeneral<>("OK", messages.getMessage("verification.success", locale), data);
    }
}
