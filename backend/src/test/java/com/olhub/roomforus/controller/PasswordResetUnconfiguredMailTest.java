package com.olhub.roomforus.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.repository.PasswordResetCodeRepository;
import com.olhub.roomforus.repository.UserRepository;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class PasswordResetUnconfiguredMailTest {

    private static final String AUTH = "/api/v1/auth";

    @Autowired private MockMvc http;
    @Autowired private ObjectMapper json;
    @Autowired private UserRepository users;
    @Autowired private PasswordResetCodeRepository resetCodes;

    @Test
    void defaultProfileFailsConsistentlyWithoutCreatingResetCodeWhenMailDisabled() throws Exception {
        String email = "unconfigured-" + UUID.randomUUID() + "@example.test";
        String unknownEmail = "missing-" + email;

        http.perform(post(AUTH + "/register").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "fullName", "Unconfigured Mail User",
                                "email", email,
                                "password", "valid-password-123"))))
                .andExpect(status().isCreated());
        UUID userId = users.findByEmail(email).orElseThrow().getId();

        String registeredResponse = http.perform(post(AUTH + "/forgot-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email))))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("MAIL_DELIVERY_FAILED"))
                .andReturn().getResponse().getContentAsString();

        String unknownResponse = http.perform(post(AUTH + "/forgot-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", unknownEmail))))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("MAIL_DELIVERY_FAILED"))
                .andReturn().getResponse().getContentAsString();

        assertThat(json.readTree(registeredResponse).path("code").asText())
                .isEqualTo(json.readTree(unknownResponse).path("code").asText());
        assertThat(json.readTree(registeredResponse).path("message").asText())
                .isEqualTo(json.readTree(unknownResponse).path("message").asText());
        assertThat(resetCodes.findByUserIdOrderByCreatedAtDescIdDesc(userId)).isEmpty();
    }
}
