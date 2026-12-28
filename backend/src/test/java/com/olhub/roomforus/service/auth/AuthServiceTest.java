package com.olhub.roomforus.service.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.olhub.roomforus.dto.request.LoginRequest;
import com.olhub.roomforus.dto.request.RegisterRequest;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.security.JwtService;
import com.olhub.roomforus.service.auth.impl.AuthServiceImpl;
import com.olhub.roomforus.service.payment.PaymentQrService;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    private static final String EMAIL = "anna@example.test";
    private static final String PASSWORD = "test-password";
    private static final String TEST_KEY = "unit-test-key-for-roomforus-only-32-bytes";

    @Mock private UserRepository users;
    @Mock private PaymentQrService paymentQrs;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder();
    private final JwtService tokens = new JwtService(TEST_KEY);

    @Test
    void registersNormalizedEmailAndStoresOnlyBcryptHash() {
        when(users.saveAndFlush(any(User.class))).thenAnswer(invocation -> {
            User user = invocation.getArgument(0);
            assertThat(user.getEmail()).isEqualTo(EMAIL);
            assertThat(user.getPasswordHash()).isNotEqualTo(PASSWORD);
            assertThat(passwords.matches(PASSWORD, user.getPasswordHash())).isTrue();
            return user;
        });

        var result = service().register(new RegisterRequest(" Anna ", " ANNA@EXAMPLE.TEST ", PASSWORD));

        assertThat(result.email()).isEqualTo(EMAIL);
        assertThat(result.fullName()).isEqualTo("Anna");
    }

    @Test
    void registersAccountWithOptionalPaymentQrAndReturnsPublicQrUrl() {
        UUID userId = UUID.randomUUID();
        UUID qrId = UUID.randomUUID();
        when(users.saveAndFlush(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            if (u.getId() == null) ReflectionTestUtils.setField(u, "id", userId);
            return u;
        });
        when(paymentQrs.saveFromBase64(userId, "base64-qr")).thenReturn(qrId);
        when(paymentQrs.publicUrl(qrId)).thenReturn("http://127.0.0.1:8080/api/v1/payment-qrs/" + qrId);

        var result = service().register(new RegisterRequest("Owner", EMAIL, PASSWORD, "base64-qr"));

        assertThat(result.paymentQrUrl()).isEqualTo("http://127.0.0.1:8080/api/v1/payment-qrs/" + qrId);
        verify(paymentQrs).saveFromBase64(userId, "base64-qr");
    }

    @Test
    void rejectsDuplicateEmail() {
        when(users.existsByEmail(EMAIL)).thenReturn(true);

        assertThatThrownBy(() -> service().register(new RegisterRequest("Anna", EMAIL, PASSWORD)))
                .isInstanceOf(BusinessException.class)
                .hasMessage("EMAIL_ALREADY_EXISTS");
    }

    @Test
    void rejectsPasswordsLongerThan72Utf8Bytes() {
        assertThatThrownBy(() -> service().register(new RegisterRequest("Anna", EMAIL, "ế".repeat(25))))
                .isInstanceOf(BusinessException.class)
                .hasMessage("PASSWORD_LENGTH");
        verifyNoInteractions(users);
    }

    @Test
    void issuesTokenWithUserIdForValidCredentials() {
        UUID id = UUID.randomUUID();
        User user = org.mockito.Mockito.mock(User.class);
        when(user.getId()).thenReturn(id);
        when(user.getEmail()).thenReturn(EMAIL);
        when(user.getPasswordHash()).thenReturn(passwords.encode(PASSWORD));
        when(users.findByEmail(EMAIL)).thenReturn(Optional.of(user));

        var result = service().login(new LoginRequest("ANNA@example.test", PASSWORD));

        assertThat(tokens.getUserId(result.accessToken())).isEqualTo(id);
        assertThat(result.tokenType()).isEqualTo("Bearer");
        assertThat(result.expiresIn()).isEqualTo(3600);
        assertThat(result.user().id()).isEqualTo(id);
    }

    @Test
    void returnsTheSameErrorForUnknownUserAndWrongPassword() {
        when(users.findByEmail("missing@example.test")).thenReturn(Optional.empty());
        User user = new User();
        user.setPasswordHash(passwords.encode(PASSWORD));
        when(users.findByEmail(EMAIL)).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> service().login(new LoginRequest("missing@example.test", PASSWORD)))
                .isInstanceOf(AuthException.class).hasMessage("INVALID_CREDENTIALS");
        assertThatThrownBy(() -> service().login(new LoginRequest(EMAIL, "wrong-password")))
                .isInstanceOf(AuthException.class).hasMessage("INVALID_CREDENTIALS");
    }

    private AuthService service() {
        return new AuthServiceImpl(users, passwords, tokens, paymentQrs);
    }
}
