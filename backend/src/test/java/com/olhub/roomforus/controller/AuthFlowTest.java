package com.olhub.roomforus.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.entity.PasswordResetCode;
import com.olhub.roomforus.repository.PasswordResetCodeRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.service.mail.InMemoryPasswordResetMailSender;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class AuthFlowTest {

    private static final String AUTH = "/api/v1/auth";
    private static final String PASSWORD = "integration-password";

    @Autowired private MockMvc http;
    @Autowired private ObjectMapper json;
    @Autowired private UserRepository users;
    @Autowired private PasswordResetCodeRepository resetCodes;
    @Autowired private PasswordEncoder passwords;
    @Autowired private InMemoryPasswordResetMailSender mailSender;

    @Test
    void twoAccountsCanSignInAndAccessOnlyTheirOwnProfile() throws Exception {
        String first = UUID.randomUUID() + "@example.test";
        String second = UUID.randomUUID() + "@example.test";
        register("Người tìm phòng", first);
        register("Chủ tin", second);

        var stored = users.findByEmail(first).orElseThrow();
        assertThat(stored.getPasswordHash()).isNotEqualTo(PASSWORD);
        assertThat(passwords.matches(PASSWORD, stored.getPasswordHash())).isTrue();

        String tokenA = login(first);
        String tokenB = login(second);
        assertThat(tokenA).isNotEqualTo(tokenB);
        assertProfile(tokenA, first);
        assertProfile(tokenB, second);

        http.perform(get(AUTH + "/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("AUTH_UNAUTHORIZED"));
        http.perform(get(AUTH + "/me").header(HttpHeaders.AUTHORIZATION, "Bearer invalid"))
                .andExpect(status().isUnauthorized());
        http.perform(post(AUTH + "/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", second, "password", "wrong-password"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
    }

    @Test
    void updatesOnlyTheSignedInUsersPhone() throws Exception {
        String first = UUID.randomUUID() + "@example.test";
        String second = UUID.randomUUID() + "@example.test";
        register("Người tìm phòng", first);
        register("Chủ tin", second);
        String firstToken = "Bearer " + login(first);
        String secondToken = "Bearer " + login(second);
        String endpoint = AUTH + "/me/phone";
        http.perform(patch(endpoint).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"phone\":\"+84912345678\"}"))
                .andExpect(status().isUnauthorized());
        http.perform(patch(endpoint).header(HttpHeaders.AUTHORIZATION, firstToken)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"phone\":\"abc\"}"))
                .andExpect(status().isBadRequest());
        http.perform(patch(endpoint).header(HttpHeaders.AUTHORIZATION, firstToken)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"phone\":\"+84912345678\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.phone").value("+84912345678"));
        http.perform(get(AUTH + "/me").header(HttpHeaders.AUTHORIZATION, firstToken))
                .andExpect(jsonPath("$.data.phone").value("+84912345678"));
        http.perform(get(AUTH + "/me").header(HttpHeaders.AUTHORIZATION, secondToken))
                .andExpect(jsonPath("$.data.phone").doesNotExist());
    }

    @Test
    void changesPasswordOnlyWithTheSignedInUsersEmailCode() throws Exception {
        String email = UUID.randomUUID() + "@example.test";
        register("Người thuê", email);
        String token = "Bearer " + login(email);
        String endpoint = AUTH + "/me/password";
        http.perform(patch(endpoint).header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                          .content(json.writeValueAsString(Map.of("currentPassword", PASSWORD, "newPassword", "changed-password"))))
                .andExpect(status().isBadRequest());
        http.perform(post(endpoint + "/otp").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk());
        String code = mailSender.latestCodeFor(email);
        assertThat(code).matches("[0-9]{6}");
        String wrongCode = "123456".equals(code) ? "654321" : "123456";
        http.perform(patch(endpoint).header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("code", wrongCode, "newPassword", "changed-password"))))
                .andExpect(status().isBadRequest());
        http.perform(patch(endpoint).header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("code", code, "newPassword", "changed-password"))))
                .andExpect(status().isOk());
        http.perform(post(AUTH + "/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email, "password", PASSWORD))))
                .andExpect(status().isUnauthorized());
        http.perform(post(AUTH + "/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email, "password", "changed-password"))))
                .andExpect(status().isOk());
    }

    @Test
    void forgotAndResetPasswordValidatesResendExpiryWrongCodeAndSingleUse() throws Exception {
        mailSender.clear();
        String email = UUID.randomUUID() + "@example.test";
        String unknownEmail = "missing-" + email;
        register("Người quên mật khẩu", email);
        UUID userId = users.findByEmail(email).orElseThrow().getId();

        // Unknown and registered emails get consistent 200 responses
        String unknownBody = http.perform(post(AUTH + "/forgot-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", unknownEmail))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(mailSender.codesFor(unknownEmail)).isEmpty();

        String registeredBody = http.perform(post(AUTH + "/forgot-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(json.readTree(registeredBody).path("message").asText())
                .isEqualTo(json.readTree(unknownBody).path("message").asText());

        String firstCode = mailSender.latestCodeFor(email);
        assertThat(firstCode).matches("^\\d{6}$");
        assertThat(resetCodes.countByUserIdAndUsedAtIsNull(userId)).isEqualTo(1);

        // Sequential resend invalidates the first code and leaves only one unused code
        http.perform(post(AUTH + "/forgot-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email))))
                .andExpect(status().isOk());
        String secondCode = mailSender.latestCodeFor(email);
        assertThat(secondCode).matches("^\\d{6}$");
        assertThat(resetCodes.countByUserIdAndUsedAtIsNull(userId)).isEqualTo(1);

        if (!firstCode.equals(secondCode)) {
            http.perform(post(AUTH + "/reset-password").contentType(MediaType.APPLICATION_JSON)
                            .content(json.writeValueAsString(Map.of(
                                    "email", email, "code", firstCode, "newPassword", "recovered-password"))))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("RESET_CODE_INVALID"));
        }

        // Wrong code fails with 400 RESET_CODE_INVALID
        String wrongCode = secondCode.equals("000000") ? "111111" : "000000";
        http.perform(post(AUTH + "/reset-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "email", email, "code", wrongCode, "newPassword", "recovered-password"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("RESET_CODE_INVALID"));

        // Expired code fails with 400 RESET_CODE_EXPIRED
        PasswordResetCode active = resetCodes.lockUnusedByUserId(userId).getFirst();
        active.setExpiresAt(Instant.now().minusSeconds(30));
        resetCodes.saveAndFlush(active);
        http.perform(post(AUTH + "/reset-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "email", email, "code", secondCode, "newPassword", "recovered-password"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("RESET_CODE_EXPIRED"));

        // Fresh code resets password once
        http.perform(post(AUTH + "/forgot-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email))))
                .andExpect(status().isOk());
        String finalCode = mailSender.latestCodeFor(email);
        assertThat(resetCodes.countByUserIdAndUsedAtIsNull(userId)).isEqualTo(1);

        http.perform(post(AUTH + "/reset-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "email", email, "code", finalCode, "newPassword", "recovered-password"))))
                .andExpect(status().isOk());

        // Old password fails with 401; new password logs in and calls /auth/me successfully
        http.perform(post(AUTH + "/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email, "password", PASSWORD))))
                .andExpect(status().isUnauthorized());
        String newLoginBody = http.perform(post(AUTH + "/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email, "password", "recovered-password"))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String newToken = json.readTree(newLoginBody).path("data").path("accessToken").asText();
        assertProfile(newToken, email);

        // Reusing the same code fails (single-use)
        http.perform(post(AUTH + "/reset-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "email", email, "code", finalCode, "newPassword", "another-password"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("RESET_CODE_INVALID"));
    }

    private void register(String name, String email) throws Exception {
        http.perform(post(AUTH + "/register").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("fullName", name, "email", email, "password", PASSWORD))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.email").value(email))
                .andExpect(jsonPath("$.data.passwordHash").doesNotExist());
    }

    private String login(String email) throws Exception {
        String response = http.perform(post(AUTH + "/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email, "password", PASSWORD))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.user.email").value(email))
                .andReturn().getResponse().getContentAsString();
        return json.readTree(response).path("data").path("accessToken").asText();
    }

    private void assertProfile(String token, String email) throws Exception {
        http.perform(get(AUTH + "/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.email").value(email))
                .andExpect(jsonPath("$.data.passwordHash").doesNotExist());
    }
}
