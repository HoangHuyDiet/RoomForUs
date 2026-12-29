package com.olhub.roomforus.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.assertj.core.api.Assertions.assertThat;
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;
import org.springframework.mock.web.MockMultipartFile;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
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

@SpringBootTest(properties = "app.verification.document-key=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
@AutoConfigureMockMvc
@Transactional
class OwnerVerificationFlowTest {
    static final String REVIEWER = "018fe111-2222-7333-8444-555555555555";
    @Autowired private MockMvc http;
    @Autowired private UserRepository users;
    @Autowired private JwtService jwt;
    @Autowired private ObjectMapper json;
    @Autowired private JdbcTemplate jdbc;

    private MockMultipartFile image(String kind) throws Exception {
        var out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(12, 20, BufferedImage.TYPE_INT_RGB), "png", out);
        return new MockMultipartFile(kind, "private.png", "image/png", out.toByteArray());
    }

    private MockMultipartHttpServletRequestBuilder form(String token, String type, String identity) {
        var request = multipart("/api/v1/me/owner-verification");
        request.header("Authorization", token).param("applicantType", type)
                .param("address", "12 Tran Phu").param("residenceSupport", "UNKNOWN")
                .param("identityMethod", identity).param("redactionConfirmed", "true");
        return request;
    }

    @Test
    void onlyReviewerCanApproveAndOnlyApprovedOwnersGetPublicBadge() throws Exception {
        jdbc.update("insert into users(id, full_name, email, password_hash, created_at, updated_at) "
                        + "values (?, 'Reviewer', 'review@example.test', 'unused', now(), now())", UUID.fromString(REVIEWER));
        jdbc.update("update users set role='ADMIN' where id=?", UUID.fromString(REVIEWER));
        User user = new User();
        user.setFullName("Chủ phòng");
        user.setEmail(UUID.randomUUID() + "@example.test");
        user.setPasswordHash("unused");
        UUID applicant = users.saveAndFlush(user).getId();
        String token = "Bearer " + jwt.issueToken(applicant);
        String reviewerToken = "Bearer " + jwt.issueToken(UUID.fromString(REVIEWER), 0, true);
        String profile = "/api/v1/me/owner-verification";
        String reviews = "/api/v1/admin/verifications";
        http.perform(get(profile).header("Authorization", token))
                .andExpect(jsonPath("$.data.status").value("NOT_SUBMITTED"));
        http.perform(post(profile).header("Authorization",token).contentType(MediaType.APPLICATION_JSON)
                .content("{\"note\":\"Only a note\"}")).andExpect(status().isUnsupportedMediaType());
        http.perform(form(token,"OWNER","REDACTED_ID").file(image("DEED"))).andExpect(status().isBadRequest());
        http.perform(form(token,"AUTHORIZED","IN_PERSON_ID").file(image("DEED"))).andExpect(status().isBadRequest());
        http.perform(form(token,"SUBLESSOR","IN_PERSON_ID").file(image("DEED"))).andExpect(status().isBadRequest());
        http.perform(form(token,"OWNER","IN_PERSON_ID").file(image("DEED")).file(image("IDENTITY")))
                .andExpect(status().isBadRequest());
        http.perform(form(token,"OWNER","IN_PERSON_ID").file(new MockMultipartFile("DEED","fake.jpg",
                "image/jpeg", "text".getBytes()))).andExpect(status().isUnsupportedMediaType());
        http.perform(form(token,"AUTHORIZED","REDACTED_ID")
                        .file(image("DEED")).file(image("DEED")).file(image("DEED"))
                        .file(image("AUTHORIZATION")).file(image("IDENTITY")).file(image("IDENTITY"))
                        .file(image("FIRE")).file(image("SECURITY")).file(image("FIRE")))
                .andExpect(status().isBadRequest());
        assertThat(jdbc.queryForObject("select count(*) from verification_submissions where applicant_id=?",
                Integer.class, applicant)).isZero();
        http.perform(form(token,"AUTHORIZED","REDACTED_ID").file(image("DEED")).file(image("AUTHORIZATION"))
                        .file(image("DEED")).file(image("DEED")).file(image("IDENTITY")).file(image("IDENTITY"))
                        .file(image("FIRE")).file(image("SECURITY")).param("note","Quản lý phòng mẫu"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("PENDING"));
        users.flush();
        http.perform(form(token,"OWNER","IN_PERSON_ID").file(image("DEED"))).andExpect(status().isConflict());
        var first = jdbc.queryForObject("select id from verification_submissions where applicant_id=?", UUID.class, applicant);
        assertThat(jdbc.queryForObject("select count(*) from verification_documents where submission_id=?",
                Integer.class, first)).isEqualTo(8);
        assertThat(jdbc.queryForObject("select max(page_number) from verification_documents where submission_id=? and kind='DEED'",
                Integer.class, first)).isEqualTo(3);
        assertThat(jdbc.queryForObject("select count(*) from verification_documents where submission_id=? and kind='IDENTITY'",
                Integer.class, first)).isEqualTo(2);
        var doc = jdbc.queryForObject("select id from verification_documents where submission_id=? and kind='IDENTITY' and page_number=1",
                UUID.class, first);
        String url = reviews + "/" + applicant + "/documents/" + doc;
        http.perform(get(url)).andExpect(status().isUnauthorized());
        http.perform(get(url).header("Authorization",token)).andExpect(status().isForbidden());
        http.perform(get(url.replace(applicant.toString(), UUID.randomUUID().toString()))
                .header("Authorization",reviewerToken)).andExpect(status().isNotFound());
        var bytes = http.perform(get(url).header("Authorization",reviewerToken)).andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_JPEG))
                .andExpect(header().string("Cache-Control", "no-store")).andReturn().getResponse().getContentAsByteArray();
        assertThat(ImageIO.read(new java.io.ByteArrayInputStream(bytes)).getWidth()).isEqualTo(12);
        assertThat(jdbc.queryForObject("select encrypted_image from verification_documents where id=?",
                byte[].class,doc)).isNotEqualTo(bytes);
        http.perform(get(reviews+"/"+applicant).header("Authorization",reviewerToken))
                .andExpect(jsonPath("$.data.documents.length()").value(8))
                .andExpect(jsonPath("$.data.applicant_type").value("AUTHORIZED"));
        String target = reviews+"/"+applicant;
        String approval = "{\"status\":\"VERIFIED\",\"submissionId\":\"%s\",\"identityChecked\":true,"
                + "\"rightsChecked\":true,\"reason\":\"Checked ownership\"}";
        http.perform(patch(target).header("Authorization",reviewerToken).contentType(MediaType.APPLICATION_JSON)
                .content(approval.formatted(first).replace("true","false"))).andExpect(status().isBadRequest());
        http.perform(patch(target).header("Authorization",reviewerToken).contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"REJECTED\",\"submissionId\":\""+first+"\",\"reason\":\"Incomplete\"}"))
                .andExpect(status().isOk());
        users.flush();
        http.perform(get(profile).header("Authorization",token)).andExpect(jsonPath("$.data.rejectionReason").value("Incomplete"));
        http.perform(get(url).header("Authorization",reviewerToken)).andExpect(status().isNotFound());
        assertThat(jdbc.queryForObject("select count(*) from verification_documents where submission_id=?",
                Integer.class,first)).isZero();
        http.perform(form(token,"SUBLESSOR","IN_PERSON_VNEID").file(image("LEASE")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("PENDING"));
        users.flush();
        var second = jdbc.queryForObject("select id from verification_submissions where applicant_id=?", UUID.class,applicant);
        http.perform(patch(target).header("Authorization",reviewerToken).contentType(MediaType.APPLICATION_JSON)
                .content(approval.formatted(first))).andExpect(status().isConflict());
        http.perform(get(reviews).header("Authorization", token)).andExpect(status().isForbidden());
        http.perform(patch(reviews + "/" + applicant).header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON).content(approval.formatted(second)))
                .andExpect(status().isForbidden());
        http.perform(get(reviews).header("Authorization", reviewerToken))
                .andExpect(jsonPath("$.data.items[0].id").value(applicant.toString()));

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
                        .contentType(MediaType.APPLICATION_JSON).content(approval.formatted(second)))
                .andExpect(status().isOk());
        assertThat(jdbc.queryForObject("select count(*) from verification_documents where submission_id=?",
                Integer.class,second)).isZero();
        http.perform(get(listing)).andExpect(jsonPath("$.data.ownerVerified").value(true))
                .andExpect(jsonPath("$.data.documents").doesNotExist());
    }
}
