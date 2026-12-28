package com.olhub.roomforus.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.entity.PasswordResetCode;
import com.olhub.roomforus.repository.PasswordResetCodeRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.service.auth.impl.PasswordResetServiceImpl;
import com.olhub.roomforus.service.mail.InMemoryPasswordResetMailSender;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PasswordResetConcurrencyTest {

    private static final String AUTH = "/api/v1/auth";
    private static final String PASSWORD = "concurrency-password";

    @Autowired private MockMvc http;
    @Autowired private ObjectMapper json;
    @Autowired private UserRepository users;
    @Autowired private PasswordResetCodeRepository resetCodes;
    @Autowired private InMemoryPasswordResetMailSender mailSender;

    @Test
    void concurrentForgotPasswordRequestsForNewAccountLeaveOnlyOneUnusedCode() throws Exception {
        mailSender.clear();
        String email = "concurrent-" + UUID.randomUUID() + "@example.test";
        UUID userId = null;
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            http.perform(post(AUTH + "/register").contentType(MediaType.APPLICATION_JSON)
                            .content(json.writeValueAsString(Map.of(
                                    "fullName", "Concurrent User",
                                    "email", email,
                                    "password", PASSWORD))))
                    .andExpect(status().isCreated());
            userId = users.findByEmail(email).orElseThrow().getId();
            assertThat(resetCodes.countByUserIdAndUsedAtIsNull(userId)).isZero();

            String payload = json.writeValueAsString(Map.of("email", email));
            CountDownLatch ready = new CountDownLatch(2);
            CountDownLatch start = new CountDownLatch(1);
            Callable<Integer> requestTask = () -> {
                ready.countDown();
                assertThat(start.await(5, TimeUnit.SECONDS)).isTrue();
                return http.perform(post(AUTH + "/forgot-password")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(payload))
                        .andReturn().getResponse().getStatus();
            };

            List<Future<Integer>> futures = new ArrayList<>();
            futures.add(pool.submit(requestTask));
            futures.add(pool.submit(requestTask));
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            start.countDown();

            for (Future<Integer> future : futures) {
                assertThat(future.get(15, TimeUnit.SECONDS)).isEqualTo(200);
            }

            List<PasswordResetCode> allRows = resetCodes.findByUserIdOrderByCreatedAtDescIdDesc(userId);
            assertThat(allRows).hasSize(2);
            assertThat(resetCodes.countByUserIdAndUsedAtIsNull(userId)).isEqualTo(1);
            List<PasswordResetCode> unusedRows = allRows.stream().filter(r -> r.getUsedAt() == null).toList();
            assertThat(unusedRows).hasSize(1);

            List<String> sentCodes = mailSender.codesFor(email);
            assertThat(sentCodes).hasSize(2);

            String activeHash = unusedRows.getFirst().getCodeHash();
            UUID finalUserId = userId;
            String activeCode = sentCodes.stream()
                    .filter(code -> PasswordResetServiceImpl.hashCode(finalUserId, code).equals(activeHash))
                    .findFirst()
                    .orElseThrow();
            String staleCode = sentCodes.stream()
                    .filter(code -> !code.equals(activeCode))
                    .findFirst()
                    .orElse(null);

            if (staleCode != null) {
                http.perform(post(AUTH + "/reset-password").contentType(MediaType.APPLICATION_JSON)
                                .content(json.writeValueAsString(Map.of(
                                        "email", email,
                                        "code", staleCode,
                                        "newPassword", "new-concurrent-pass"))))
                        .andExpect(status().isBadRequest())
                        .andExpect(jsonPath("$.code").value("RESET_CODE_INVALID"));
            }

            http.perform(post(AUTH + "/reset-password").contentType(MediaType.APPLICATION_JSON)
                            .content(json.writeValueAsString(Map.of(
                                    "email", email,
                                    "code", activeCode,
                                    "newPassword", "new-concurrent-pass"))))
                    .andExpect(status().isOk());

            http.perform(post(AUTH + "/login").contentType(MediaType.APPLICATION_JSON)
                            .content(json.writeValueAsString(Map.of("email", email, "password", PASSWORD))))
                    .andExpect(status().isUnauthorized());

            String loginBody = http.perform(post(AUTH + "/login").contentType(MediaType.APPLICATION_JSON)
                            .content(json.writeValueAsString(Map.of("email", email, "password", "new-concurrent-pass"))))
                    .andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString();
            String token = json.readTree(loginBody).path("data").path("accessToken").asText();

            http.perform(get(AUTH + "/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.email").value(email));
        } finally {
            pool.shutdownNow();
            if (userId != null) {
                resetCodes.deleteAll(resetCodes.findByUserIdOrderByCreatedAtDescIdDesc(userId));
                users.deleteById(userId);
            }
        }
    }
}
