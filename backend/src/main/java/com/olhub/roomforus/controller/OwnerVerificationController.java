package com.olhub.roomforus.controller;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.service.message.MessageService;
import com.olhub.roomforus.service.verification.OwnerVerificationService;
import com.olhub.roomforus.utils.SecurityUtils;
import com.olhub.roomforus.service.verification.OwnerVerificationService.*;
import org.springframework.http.MediaType;
import org.springframework.web.multipart.MultipartHttpServletRequest;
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

    @GetMapping("/me/owner-verification")
    public ResponseGeneral<Profile> profile(Locale locale) {
        return ok(verification.profile(actor()), locale);
    }

    @PostMapping(value = "/me/owner-verification", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseGeneral<Profile> submit(
            @RequestParam ApplicantType applicantType, @RequestParam IdentityMethod identityMethod,
            @RequestParam ResidenceSupport residenceSupport, @RequestParam String address,
            @RequestParam(defaultValue = "") String note, @RequestParam boolean redactionConfirmed,
            MultipartHttpServletRequest request, Locale locale) {
        var input = new Submission(applicantType, identityMethod, residenceSupport, address, note, redactionConfirmed);
        return ok(verification.submit(actor(), input, request.getMultiFileMap()), locale);
    }

    private UUID actor() {
        return SecurityUtils.getCurrentUserId().orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
    }

    private <T> ResponseGeneral<T> ok(T data, Locale locale) {
        return new ResponseGeneral<>("OK", messages.getMessage("verification.success", locale), data);
    }
}
