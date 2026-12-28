package com.olhub.roomforus.service.auth.impl;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.LoginRequest;
import com.olhub.roomforus.dto.request.RegisterRequest;
import com.olhub.roomforus.dto.response.LoginResponse;
import com.olhub.roomforus.dto.response.UserResponse;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.security.JwtService;
import com.olhub.roomforus.service.auth.AuthService;
import com.olhub.roomforus.service.payment.PaymentQrService;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.hibernate.exception.ConstraintViolationException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthServiceImpl implements AuthService {

    private static final String DUMMY_HASH = new BCryptPasswordEncoder().encode("missing-account");

    private final UserRepository users;
    private final PasswordEncoder passwords;
    private final JwtService tokens;
    private final PaymentQrService paymentQrs;

    @Override
    @Transactional
    public UserResponse register(RegisterRequest request) {
        log.info("(register)");
        if (request.password().getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new BusinessException(ErrorCode.PASSWORD_LENGTH);
        }
        String email = normalizeEmail(request.email());
        if (users.existsByEmail(email)) {
            throw new BusinessException(ErrorCode.EMAIL_ALREADY_EXISTS);
        }

        User user = new User();
        user.setFullName(request.fullName());
        user.setEmail(email);
        user.setPasswordHash(passwords.encode(request.password()));

        User saved;
        try {
            saved = users.saveAndFlush(user);
        } catch (DataIntegrityViolationException exception) {
            if (exception.getCause() instanceof ConstraintViolationException constraint
                    && "users_email_key".equals(constraint.getConstraintName())) {
                throw new BusinessException(ErrorCode.EMAIL_ALREADY_EXISTS);
            }
            throw exception;
        }

        if (request.paymentQrBase64() != null) {
            UUID qrId = paymentQrs.saveFromBase64(saved.getId(), request.paymentQrBase64());
            saved.setPaymentQrId(qrId);
            users.saveAndFlush(saved);
        }

        return toResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public LoginResponse login(LoginRequest request) {
        log.info("(login)");
        if (request.password().getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new AuthException(ErrorCode.INVALID_CREDENTIALS);
        }
        User user = users.findByEmail(normalizeEmail(request.email())).orElse(null);
        String hash = user == null ? DUMMY_HASH : user.getPasswordHash();
        if (!passwords.matches(request.password(), hash) || user == null || user.isLocked()) {
            throw new AuthException(ErrorCode.INVALID_CREDENTIALS);
        }
        return new LoginResponse(tokens.issueToken(user.getId(), user.getSessionVersion(), false), "Bearer", tokens.expiresInSeconds(), toResponse(user));
    }

    @Override
    @Transactional(readOnly = true)
    public UserResponse currentUser(UUID id) {
        log.info("(currentUser) id: {}", id);
        return users.findById(id).map(this::toResponse)
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
    }

    private String normalizeEmail(String email) {
        return email.toLowerCase(Locale.ROOT);
    }

    @Override
    @Transactional
    public void changePassword(UUID id, String currentPassword, String newPassword) {
        if (currentPassword.getBytes(StandardCharsets.UTF_8).length > 72
                || newPassword.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new BusinessException(ErrorCode.PASSWORD_LENGTH);
        }
        User user = users.lockById(id).orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
        if (!passwords.matches(currentPassword, user.getPasswordHash())) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "auth.current-password-invalid");
        }
        user.setPasswordHash(passwords.encode(newPassword));
    }

    @Override
    @Transactional
    public UserResponse updatePhone(UUID id, String phone) {
        var user = users.findById(id)
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
        user.setPhone(phone);
        return toResponse(user);
    }

    @Override
    @Transactional
    public UserResponse updatePaymentQr(UUID id, MultipartFile file) {
        User user = users.lockById(id)
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
        UUID qrId = paymentQrs.saveFromMultipart(user.getId(), file);
        user.setPaymentQrId(qrId);
        users.saveAndFlush(user);
        return toResponse(user);
    }

    @Override
    @Transactional
    public UserResponse removePaymentQr(UUID id) {
        User user = users.lockById(id)
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
        user.setPaymentQrId(null);
        users.saveAndFlush(user);
        return toResponse(user);
    }

    private UserResponse toResponse(User user) {
        return new UserResponse(
                user.getId(),
                user.getFullName(),
                user.getEmail(),
                user.getPhone(),
                paymentQrs.publicUrl(user.getPaymentQrId()));
    }
}
