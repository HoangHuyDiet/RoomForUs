package com.olhub.roomforus.service.auth.impl;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.entity.PasswordResetCode;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.PasswordResetCodeRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.service.auth.PasswordResetService;
import com.olhub.roomforus.service.mail.PasswordResetMailSender;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
public class PasswordResetServiceImpl implements PasswordResetService {

    private static final int MAX_FAILED_ATTEMPTS = 5;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final UserRepository users;
    private final PasswordResetCodeRepository resetCodes;
    private final PasswordEncoder passwords;
    private final PasswordResetMailSender mailSender;
    private final int ttlMinutes;
    private final Clock clock;

    @Autowired
    public PasswordResetServiceImpl(
            UserRepository users,
            PasswordResetCodeRepository resetCodes,
            PasswordEncoder passwords,
            PasswordResetMailSender mailSender,
            @Value("${app.password-reset.ttl-minutes:10}") int ttlMinutes) {
        this(users, resetCodes, passwords, mailSender, ttlMinutes, Clock.systemUTC());
    }

    public PasswordResetServiceImpl(
            UserRepository users,
            PasswordResetCodeRepository resetCodes,
            PasswordEncoder passwords,
            PasswordResetMailSender mailSender,
            int ttlMinutes,
            Clock clock) {
        this.users = users;
        this.resetCodes = resetCodes;
        this.passwords = passwords;
        this.mailSender = mailSender;
        this.ttlMinutes = Math.max(1, ttlMinutes);
        this.clock = clock;
    }

    @Override
    @Transactional
    public void requestReset(String email, Locale locale) {
        // Validate mail delivery configuration before checking email existence
        // so registered and unregistered addresses get identical responses.
        mailSender.verifyReady();

        String normalized = normalizeEmail(email);
        User found = users.findByEmail(normalized).orElse(null);
        if (found == null) {
            log.info("(requestReset) ignored unknown email");
            return;
        }

        // Lock user row first (same lock order as resetPassword: users -> password_reset_codes)
        // to serialize concurrent reset code issuance per account without deadlocks.
        User user = users.lockById(found.getId()).orElse(null);
        if (user == null) {
            return;
        }

        issueResetCode(user, locale);
    }

    @Override
    @Transactional
    public void requestResetForUser(UUID userId, Locale locale) {
        mailSender.verifyReady();
        User user = users.lockById(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.AUTH_UNAUTHORIZED));
        issueResetCode(user, locale);
    }

    private void issueResetCode(User user, Locale locale) {
        Instant now = clock.instant();
        List<PasswordResetCode> existing = resetCodes.lockUnusedByUserId(user.getId());
        for (PasswordResetCode oldCode : existing) oldCode.setUsedAt(now);
        if (!existing.isEmpty()) resetCodes.flush();

        String rawCode = String.format("%06d", RANDOM.nextInt(1_000_000));
        PasswordResetCode record = new PasswordResetCode();
        record.setUserId(user.getId());
        record.setCodeHash(hashCode(user.getId(), rawCode));
        record.setExpiresAt(now.plusSeconds(ttlMinutes * 60L));
        record.setFailedAttempts(0);
        resetCodes.saveAndFlush(record);
        mailSender.sendResetCode(user.getEmail(), user.getFullName(), rawCode, ttlMinutes, locale);
    }

    @Override
    @Transactional(noRollbackFor = BusinessException.class)
    public void resetPassword(String email, String code, String newPassword) {
        if (newPassword == null || newPassword.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new BusinessException(ErrorCode.PASSWORD_LENGTH);
        }

        String normalized = normalizeEmail(email);
        User found = users.findByEmail(normalized).orElse(null);
        if (found == null) {
            throw new BusinessException(ErrorCode.RESET_CODE_INVALID);
        }
        resetPasswordLocked(found.getId(), code, newPassword);
    }

    @Override
    @Transactional(noRollbackFor = BusinessException.class)
    public void resetPasswordForUser(UUID userId, String code, String newPassword) {
        resetPasswordLocked(userId, code, newPassword);
    }

    private void resetPasswordLocked(UUID userId, String code, String newPassword) {
        if (newPassword == null || newPassword.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new BusinessException(ErrorCode.PASSWORD_LENGTH);
        }
        User user = users.lockById(userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.RESET_CODE_INVALID));

        List<PasswordResetCode> activeCodes = resetCodes.lockUnusedByUserId(user.getId());
        if (activeCodes.isEmpty()) {
            throw new BusinessException(ErrorCode.RESET_CODE_INVALID);
        }

        Instant now = clock.instant();
        PasswordResetCode latest = activeCodes.getFirst();
        if (!latest.getExpiresAt().isAfter(now)) {
            latest.setUsedAt(now);
            resetCodes.flush();
            throw new BusinessException(ErrorCode.RESET_CODE_EXPIRED);
        }

        if (latest.getFailedAttempts() >= MAX_FAILED_ATTEMPTS) {
            latest.setUsedAt(now);
            resetCodes.flush();
            throw new BusinessException(ErrorCode.RESET_CODE_INVALID);
        }

        String expectedHash = latest.getCodeHash();
        String providedHash = hashCode(user.getId(), code);
        boolean matches = MessageDigest.isEqual(
                expectedHash.getBytes(StandardCharsets.UTF_8),
                providedHash.getBytes(StandardCharsets.UTF_8));
        if (!matches) {
            int nextAttempts = latest.getFailedAttempts() + 1;
            latest.setFailedAttempts(nextAttempts);
            if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
                latest.setUsedAt(now);
            }
            resetCodes.flush();
            throw new BusinessException(ErrorCode.RESET_CODE_INVALID);
        }

        for (PasswordResetCode active : activeCodes) {
            active.setUsedAt(now);
        }
        user.setPasswordHash(passwords.encode(newPassword));
        resetCodes.flush();
        log.info("(resetPassword) password updated for user {}", user.getId());
    }

    private String normalizeEmail(String email) {
        return email.strip().toLowerCase(Locale.ROOT);
    }

    public static String hashCode(UUID userId, String code) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hashed = digest.digest((userId + ":" + code).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hashed);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 algorithm unavailable", exception);
        }
    }
}
