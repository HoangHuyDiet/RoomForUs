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
import com.olhub.roomforus.service.auth.impl.PasswordResetServiceImpl;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class AuthFlowTest {

    private static final String AUTH = "/api/v1/auth";
    private static final String PASSWORD = "integration-password";

    @Autowired private MockMvc http;
    @Autowired private ObjectMapper json;
    @Autowired private UserRepository users;
    @Autowired private PasswordResetCodeRepository resetCodes;
    @Autowired private PasswordEncoder passwords;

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
    void changesPasswordOnlyWithCurrentPassword() throws Exception {
        String email = UUID.randomUUID() + "@example.test";
        register("Người thuê", email);
        String token = "Bearer " + login(email);
        String endpoint = AUTH + "/me/password";
        http.perform(patch(endpoint).header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\":\"wrong-password\",\"newPassword\":\"changed-password\"}"))
                .andExpect(status().isBadRequest());
        http.perform(patch(endpoint).header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("currentPassword", PASSWORD, "newPassword", "changed-password"))))
                .andExpect(status().isOk());
        http.perform(post(AUTH + "/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email, "password", PASSWORD))))
                .andExpect(status().isUnauthorized());
        http.perform(post(AUTH + "/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email, "password", "changed-password"))))
                .andExpect(status().isOk());
    }

    @Test
    void forgotAndResetPasswordValidatesExpiryWrongCodeAndSingleUse() throws Exception {
        String email = UUID.randomUUID() + "@example.test";
        register("Người quên mật khẩu", email);
        UUID userId = users.findByEmail(email).orElseThrow().getId();

        // Unknown email returns 200 without creating a reset code
        http.perform(post(AUTH + "/forgot-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", "missing-" + email))))
                .andExpect(status().isOk());

        // Registered email creates an unused reset code
        http.perform(post(AUTH + "/forgot-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email))))
                .andExpect(status().isOk());
        var active = resetCodes.lockUnusedByUserId(userId);
        assertThat(active).hasSize(1);
        PasswordResetCode record = active.getFirst();

        // Set deterministic hash for testing valid / wrong / expired / single-use flows
        record.setCodeHash(PasswordResetServiceImpl.hashCode(userId, "654321"));
        resetCodes.saveAndFlush(record);

        // Wrong code fails with 400 RESET_CODE_INVALID
        http.perform(post(AUTH + "/reset-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "email", email, "code", "000000", "newPassword", "recovered-password"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("RESET_CODE_INVALID"));

        // Expired code fails with 400 RESET_CODE_EXPIRED
        record.setExpiresAt(Instant.now().minusSeconds(30));
        resetCodes.saveAndFlush(record);
        http.perform(post(AUTH + "/reset-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "email", email, "code", "654321", "newPassword", "recovered-password"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("RESET_CODE_EXPIRED"));

        // Fresh valid code resets password once
        PasswordResetCode fresh = new PasswordResetCode();
        fresh.setUserId(userId);
        fresh.setCodeHash(PasswordResetServiceImpl.hashCode(userId, "246810"));
        fresh.setExpiresAt(Instant.now().plusSeconds(600));
        resetCodes.saveAndFlush(fresh);

        http.perform(post(AUTH + "/reset-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "email", email, "code", "246810", "newPassword", "recovered-password"))))
                .andExpect(status().isOk());

        // Old password fails; new password logs in
        http.perform(post(AUTH + "/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email, "password", PASSWORD))))
                .andExpect(status().isUnauthorized());
        http.perform(post(AUTH + "/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email, "password", "recovered-password"))))
                .andExpect(status().isOk());

        // Reusing the same code fails (single-use)
        http.perform(post(AUTH + "/reset-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "email", email, "code", "246810", "newPassword", "another-password"))))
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
