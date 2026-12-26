package com.olhub.roomforus.service.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.entity.PasswordResetCode;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.PasswordResetCodeRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.service.auth.impl.PasswordResetServiceImpl;
import com.olhub.roomforus.service.mail.PasswordResetMailSender;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class PasswordResetServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-25T10:00:00Z");
    private static final Clock FIXED_CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);

    @Mock
    private UserRepository users;
    @Mock
    private PasswordResetCodeRepository resetCodes;
    @Mock
    private PasswordResetMailSender mailSender;

    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder();

    @Test
    void requestResetVerifiesMailReadinessThenSilentlyIgnoresUnknownEmail() {
        when(users.findByEmail("unknown@example.test")).thenReturn(Optional.empty());

        service(FIXED_CLOCK).requestReset(" UNKNOWN@example.test ", Locale.forLanguageTag("vi"));

        verify(mailSender).verifyReady();
        verify(mailSender, never()).sendResetCode(any(), any(), any(), eq(10), any());
        verifyNoInteractions(resetCodes);
    }

    @Test
    void requestResetFailsBeforeCheckingAccountWhenMailUnavailable() {
        doThrow(new BusinessException(ErrorCode.MAIL_DELIVERY_FAILED)).when(mailSender).verifyReady();

        assertThatThrownBy(() -> service(FIXED_CLOCK).requestReset("anyone@example.test", Locale.ENGLISH))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.MAIL_DELIVERY_FAILED);

        verifyNoInteractions(users, resetCodes);
    }

    @Test
    void requestResetLocksUserBeforeResetCodesInvalidatesPreviousHashesNewCodeAndSendsMail() {
        UUID userId = UUID.randomUUID();
        User user = user(userId, "anna@example.test", "Anna");
        PasswordResetCode older = new PasswordResetCode();
        older.setUserId(userId);
        older.setExpiresAt(NOW.plusSeconds(300));

        when(users.findByEmail("anna@example.test")).thenReturn(Optional.of(user));
        when(users.lockById(userId)).thenReturn(Optional.of(user));
        when(resetCodes.lockUnusedByUserId(userId)).thenReturn(List.of(older));
        when(resetCodes.saveAndFlush(any(PasswordResetCode.class))).thenAnswer(inv -> inv.getArgument(0));

        service(FIXED_CLOCK).requestReset("ANNA@example.test", Locale.ENGLISH);

        assertThat(older.getUsedAt()).isEqualTo(NOW);

        ArgumentCaptor<String> sentCode = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<PasswordResetCode> savedRecord = ArgumentCaptor.forClass(PasswordResetCode.class);

        InOrder order = inOrder(mailSender, users, resetCodes);
        order.verify(mailSender).verifyReady();
        order.verify(users).findByEmail("anna@example.test");
        order.verify(users).lockById(userId);
        order.verify(resetCodes).lockUnusedByUserId(userId);
        order.verify(resetCodes).flush();
        order.verify(resetCodes).saveAndFlush(savedRecord.capture());
        order.verify(mailSender).sendResetCode(
                eq("anna@example.test"), eq("Anna"), sentCode.capture(), eq(10), eq(Locale.ENGLISH));

        assertThat(sentCode.getValue()).matches("^\\d{6}$");
        assertThat(savedRecord.getValue().getCodeHash())
                .isEqualTo(PasswordResetServiceImpl.hashCode(userId, sentCode.getValue()));
        assertThat(savedRecord.getValue().getExpiresAt()).isEqualTo(NOW.plusSeconds(600));
    }

    @Test
    void resetPasswordSucceedsOnceAndMarksCodeUsed() {
        UUID userId = UUID.randomUUID();
        User user = user(userId, "anna@example.test", "Anna");
        PasswordResetCode codeRecord = resetCode(userId, "123456", NOW.plusSeconds(600));

        when(users.findByEmail("anna@example.test")).thenReturn(Optional.of(user));
        when(users.lockById(userId)).thenReturn(Optional.of(user));
        when(resetCodes.lockUnusedByUserId(userId)).thenReturn(List.of(codeRecord));

        service(FIXED_CLOCK).resetPassword("anna@example.test", "123456", "new-strong-pass");

        InOrder order = inOrder(users, resetCodes);
        order.verify(users).lockById(userId);
        order.verify(resetCodes).lockUnusedByUserId(userId);
        order.verify(resetCodes).flush();

        assertThat(codeRecord.getUsedAt()).isEqualTo(NOW);
        assertThat(passwords.matches("new-strong-pass", user.getPasswordHash())).isTrue();
    }

    @Test
    void resetPasswordRejectsExpiredCode() {
        UUID userId = UUID.randomUUID();
        User user = user(userId, "anna@example.test", "Anna");
        PasswordResetCode expired = resetCode(userId, "123456", NOW.minusSeconds(1));

        when(users.findByEmail("anna@example.test")).thenReturn(Optional.of(user));
        when(users.lockById(userId)).thenReturn(Optional.of(user));
        when(resetCodes.lockUnusedByUserId(userId)).thenReturn(List.of(expired));

        assertThatThrownBy(() -> service(FIXED_CLOCK).resetPassword("anna@example.test", "123456", "new-strong-pass"))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.RESET_CODE_EXPIRED);
        assertThat(expired.getUsedAt()).isEqualTo(NOW);
    }

    @Test
    void resetPasswordIncrementsFailedAttemptsAndInvalidatesAfterFiveFailures() {
        UUID userId = UUID.randomUUID();
        User user = user(userId, "anna@example.test", "Anna");
        PasswordResetCode codeRecord = resetCode(userId, "123456", NOW.plusSeconds(600));
        codeRecord.setFailedAttempts(4);

        when(users.findByEmail("anna@example.test")).thenReturn(Optional.of(user));
        when(users.lockById(userId)).thenReturn(Optional.of(user));
        when(resetCodes.lockUnusedByUserId(userId)).thenReturn(List.of(codeRecord));

        assertThatThrownBy(() -> service(FIXED_CLOCK).resetPassword("anna@example.test", "999999", "new-strong-pass"))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.RESET_CODE_INVALID);
        assertThat(codeRecord.getFailedAttempts()).isEqualTo(5);
        assertThat(codeRecord.getUsedAt()).isEqualTo(NOW);
    }

    private PasswordResetService service(Clock clock) {
        return new PasswordResetServiceImpl(users, resetCodes, passwords, mailSender, 10, clock);
    }

    private User user(UUID id, String email, String fullName) {
        User user = new User();
        ReflectionTestUtils.setField(user, "id", id);
        user.setEmail(email);
        user.setFullName(fullName);
        user.setPasswordHash(passwords.encode("old-password"));
        return user;
    }

    private PasswordResetCode resetCode(UUID userId, String rawCode, Instant expiresAt) {
        PasswordResetCode record = new PasswordResetCode();
        ReflectionTestUtils.setField(record, "id", UUID.randomUUID());
        record.setUserId(userId);
        record.setCodeHash(PasswordResetServiceImpl.hashCode(userId, rawCode));
        record.setExpiresAt(expiresAt);
        return record;
    }
}
