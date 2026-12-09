package com.olhub.roomforus.service.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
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
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    private static final String EMAIL = "anna@example.test";
    private static final String PASSWORD = "test-password";
    private static final String TEST_KEY = "unit-test-key-for-roomforus-only-32-bytes";

    @Mock
    private UserRepository users;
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
        return new AuthServiceImpl(users, passwords, tokens);
    }
}
