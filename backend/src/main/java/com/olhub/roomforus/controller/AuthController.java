package com.olhub.roomforus.controller;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.ChangePasswordOtpRequest;
import com.olhub.roomforus.dto.request.ForgotPasswordRequest;
import com.olhub.roomforus.dto.request.LoginRequest;
import com.olhub.roomforus.dto.request.RegisterRequest;
import com.olhub.roomforus.dto.request.ResetPasswordRequest;
import com.olhub.roomforus.dto.request.UpdatePhoneRequest;
import com.olhub.roomforus.dto.response.LoginResponse;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.dto.response.UserResponse;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.service.auth.AuthService;
import com.olhub.roomforus.service.auth.PasswordResetService;
import com.olhub.roomforus.service.message.MessageService;
import com.olhub.roomforus.utils.SecurityUtils;
import jakarta.validation.Valid;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@Slf4j
@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService auth;
    private final PasswordResetService passwordReset;
    private final MessageService messages;

    @PostMapping("/forgot-password")
    public ResponseGeneral<Void> forgotPassword(
            @Valid @RequestBody ForgotPasswordRequest request, Locale locale) {
        log.info("(forgotPassword)");
        passwordReset.requestReset(request.email(), locale);
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.RESET_CODE_SENT, locale), null);
    }

    @PostMapping("/reset-password")
    public ResponseGeneral<Void> resetPassword(
            @Valid @RequestBody ResetPasswordRequest request, Locale locale) {
        log.info("(resetPassword)");
        passwordReset.resetPassword(request.email(), request.code(), request.newPassword());
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.PASSWORD_RESET, locale), null);
    }

    @PostMapping("/me/password/otp")
    public ResponseGeneral<Void> requestPasswordChangeCode(Locale locale) {
        var userId = SecurityUtils.getCurrentUserId()
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
        passwordReset.requestResetForUser(userId, locale);
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.RESET_CODE_SENT, locale), null);
    }

    @PatchMapping("/me/password")
    public ResponseGeneral<Void> changePasswordWithCode(
            @Valid @RequestBody ChangePasswordOtpRequest request, Locale locale) {
        var userId = SecurityUtils.getCurrentUserId()
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
        passwordReset.resetPasswordForUser(userId, request.code(), request.newPassword());
        return new ResponseGeneral<>("OK", messages.getMessage("auth.password-updated", locale), null);
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public ResponseGeneral<UserResponse> register(@Valid @RequestBody RegisterRequest request, Locale locale) {
        log.info("(register)");
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.REGISTERED, locale),
                auth.register(request));
    }

    @PostMapping("/login")
    public ResponseGeneral<LoginResponse> login(@Valid @RequestBody LoginRequest request, Locale locale) {
        log.info("(login)");
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.SIGNED_IN, locale),
                auth.login(request));
    }

    @GetMapping("/me")
    public ResponseGeneral<UserResponse> me(Locale locale) {
        log.info("(me)");
        var userId = SecurityUtils.getCurrentUserId()
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.PROFILE_LOADED, locale),
                auth.currentUser(userId));
    }

    @PatchMapping("/me/phone")
    public ResponseGeneral<UserResponse> updatePhone(@Valid @RequestBody UpdatePhoneRequest request, Locale locale) {
        var userId = SecurityUtils.getCurrentUserId()
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.PHONE_UPDATED, locale),
                auth.updatePhone(userId, request.phone()));
    }

    @PostMapping(value = "/me/payment-qr", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseGeneral<UserResponse> uploadPaymentQr(
            @RequestPart("file") MultipartFile file, Locale locale) {
        var userId = SecurityUtils.getCurrentUserId()
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.PAYMENT_QR_UPDATED, locale),
                auth.updatePaymentQr(userId, file));
    }

    @DeleteMapping("/me/payment-qr")
    public ResponseGeneral<UserResponse> removePaymentQr(Locale locale) {
        var userId = SecurityUtils.getCurrentUserId()
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.PAYMENT_QR_REMOVED, locale),
                auth.removePaymentQr(userId));
    }
}
