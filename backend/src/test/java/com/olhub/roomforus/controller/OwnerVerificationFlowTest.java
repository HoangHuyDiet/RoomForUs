package com.olhub.roomforus.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.security.JwtService;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(properties = "app.owner-verification.reviewer-id=" + OwnerVerificationFlowTest.REVIEWER)
@AutoConfigureMockMvc
@Transactional
class OwnerVerificationFlowTest {
    static final String REVIEWER = "018fe111-2222-7333-8444-555555555555";
    @Autowired private MockMvc http;
    @Autowired private UserRepository users;
    @Autowired private JwtService jwt;
    @Autowired private ObjectMapper json;
    @Autowired private JdbcTemplate jdbc;

    @Test
    void onlyReviewerCanApproveAndOnlyApprovedOwnersGetPublicBadge() throws Exception {
        jdbc.update("insert into users(id, full_name, email, password_hash, created_at, updated_at) "
                        + "values (?, 'Reviewer', 'review@example.test', 'unused', now(), now())", UUID.fromString(REVIEWER));
        User user = new User();
        user.setFullName("Chủ phòng");
        user.setEmail(UUID.randomUUID() + "@example.test");
        user.setPasswordHash("unused");
        UUID applicant = users.saveAndFlush(user).getId();
        String token = "Bearer " + jwt.issueToken(applicant);
        String reviewerToken = "Bearer " + jwt.issueToken(UUID.fromString(REVIEWER));
        String profile = "/api/v1/me/owner-verification";
        String reviews = "/api/v1/owner-verification/reviews";
        http.perform(get(profile).header("Authorization", token))
                .andExpect(jsonPath("$.data.status").value("NOT_SUBMITTED"));
        http.perform(post(profile).header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"Quản lý phòng mẫu\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("PENDING"));
        http.perform(get(reviews).header("Authorization", token)).andExpect(status().isForbidden());
        http.perform(patch(reviews + "/" + applicant).header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"VERIFIED\"}"))
                .andExpect(status().isForbidden());
        http.perform(get(reviews).header("Authorization", reviewerToken))
                .andExpect(jsonPath("$.data[0].id").value(applicant.toString()));

        var created = http.perform(post("/api/v1/listings").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON).content("""
                        {"title":"Phòng mẫu","description":"Phòng mẫu","provinceCity":"Hà Nội",
                         "wardCommune":"Cầu Giấy","streetAddress":"2 Đường A","monthlyRent":2200000,
                         "areaM2":20,"maxOccupants":2,"furnished":true,"petsAllowed":false,"photos":[]}
                        """)).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String listing = "/api/v1/listings/" + json.readTree(created).path("data").path("id").asText();
        http.perform(patch(listing + "/status").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"PUBLISHED\"}"))
                .andExpect(status().isOk());
        http.perform(get(listing)).andExpect(jsonPath("$.data.ownerVerified").value(false))
                .andExpect(jsonPath("$.data.verificationNote").doesNotExist());
        http.perform(patch(reviews + "/" + applicant).header("Authorization", reviewerToken)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"VERIFIED\"}"))
                .andExpect(status().isOk());
        http.perform(get(listing)).andExpect(jsonPath("$.data.ownerVerified").value(true));
    }
}
