package com.olhub.roomforus.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.entity.ViewingRequest;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.repository.ViewingRequestRepository;
import com.olhub.roomforus.security.JwtService;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(properties = "app.storage.enabled=false")
@AutoConfigureMockMvc
@Transactional
class ViewingRequestFlowTest {
    @Autowired private MockMvc http;
    @Autowired private ObjectMapper json;
    @Autowired private UserRepository users;
    @Autowired private ListingRepository listings;
    @Autowired private ViewingRequestRepository viewingRequests;
    @Autowired private JwtService jwt;

    @Test
    void validRequestIsSavedAsPending() throws Exception {
        UUID ownerId = userId();
        Listing listing = listing(ownerId, Listing.Status.PUBLISHED, 3, true);
        UUID requesterId = userId();
        String preferredAt = Instant.now().plus(1, ChronoUnit.DAYS).toString();

        String body = http.perform(post("/api/v1/listings/" + listing.getId() + "/viewing-requests")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"preferredAt":"%s","occupantCount":2,"hasPets":true,"note":"Buổi sáng"}
                                """.formatted(preferredAt)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PENDING"))
                .andExpect(jsonPath("$.data.occupantCount").value(2))
                .andReturn().getResponse().getContentAsString();

        UUID requestId = UUID.fromString(json.readTree(body).path("data").path("id").asText());
        ViewingRequest saved = viewingRequests.findById(requestId).orElseThrow();
        assertThat(saved.getStatus()).isEqualTo(ViewingRequest.Status.PENDING);
        assertThat(saved.getListingId()).isEqualTo(listing.getId());
        assertThat(saved.getRequesterId()).isEqualTo(requesterId);
    }

    @Test
    void rejectsUnavailableListingPastTimeAndOccupancy() throws Exception {
        UUID ownerId = userId();
        Listing draft = listing(ownerId, Listing.Status.DRAFT, 2, true);
        UUID requesterId = userId();

        http.perform(post("/api/v1/listings/" + draft.getId() + "/viewing-requests")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validInput(Instant.now().plus(1, ChronoUnit.DAYS), 1, false)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VIEWING_NOT_PUBLISHED"));

        Listing closed = listing(ownerId, Listing.Status.CLOSED, 2, true);
        http.perform(post("/api/v1/listings/" + closed.getId() + "/viewing-requests")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validInput(Instant.now().plus(1, ChronoUnit.DAYS), 1, false)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VIEWING_NOT_PUBLISHED"));

        Listing published = listing(ownerId, Listing.Status.PUBLISHED, 2, true);
        http.perform(post("/api/v1/listings/" + published.getId() + "/viewing-requests")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validInput(Instant.now().minus(1, ChronoUnit.DAYS), 1, false)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VIEWING_INVALID_TIME"));

        http.perform(post("/api/v1/listings/" + published.getId() + "/viewing-requests")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validInput(Instant.now().plus(1, ChronoUnit.DAYS), 3, false)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VIEWING_EXCEEDS_OCCUPANTS"));
    }

    @Test
    void rejectsPetsAndSelfRequest() throws Exception {
        UUID ownerId = userId();
        Listing noPets = listing(ownerId, Listing.Status.PUBLISHED, 2, false);

        http.perform(post("/api/v1/listings/" + noPets.getId() + "/viewing-requests")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validInput(Instant.now().plus(1, ChronoUnit.DAYS), 1, true)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("VIEWING_SELF_REQUEST"));

        UUID requesterId = userId();
        http.perform(post("/api/v1/listings/" + noPets.getId() + "/viewing-requests")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validInput(Instant.now().plus(1, ChronoUnit.DAYS), 1, true)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VIEWING_PETS_NOT_ALLOWED"));
    }

    @Test
    void rejectsDuplicatePendingRequestForSameListingAndTime() throws Exception {
        UUID ownerId = userId();
        Listing listing = listing(ownerId, Listing.Status.PUBLISHED, 3, true);
        UUID requesterId = userId();
        Instant preferredAt = Instant.now().plus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);

        http.perform(post("/api/v1/listings/" + listing.getId() + "/viewing-requests")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validInput(preferredAt, 2, false)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PENDING"));

        http.perform(post("/api/v1/listings/" + listing.getId() + "/viewing-requests")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validInput(preferredAt, 2, false)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("VIEWING_DUPLICATE_REQUEST"));

        long countForSlot = viewingRequests.findAll().stream()
                .filter(vr -> vr.getListingId().equals(listing.getId()) && vr.getRequesterId().equals(requesterId))
                .count();
        assertThat(countForSlot).isEqualTo(1);

        // Different viewing time on the same listing is still allowed
        http.perform(post("/api/v1/listings/" + listing.getId() + "/viewing-requests")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validInput(preferredAt.plus(2, ChronoUnit.HOURS), 2, false)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PENDING"));
    }

    @Test
    void unauthenticatedRequestIsUnauthorized() throws Exception {
        UUID ownerId = userId();
        Listing listing = listing(ownerId, Listing.Status.PUBLISHED, 2, true);

        http.perform(post("/api/v1/listings/" + listing.getId() + "/viewing-requests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validInput(Instant.now().plus(1, ChronoUnit.DAYS), 1, false)))
                .andExpect(status().isUnauthorized());
    }

    private String validInput(Instant preferredAt, int occupants, boolean hasPets) {
        return """
                {"preferredAt":"%s","occupantCount":%d,"hasPets":%s,"note":"Test"}
                """.formatted(preferredAt, occupants, hasPets);
    }

    private Listing listing(UUID ownerId, Listing.Status status, int maxOccupants, boolean petsAllowed) {
        Listing listing = new Listing();
        listing.setOwnerId(ownerId);
        listing.setTitle("Phòng test");
        listing.setDescription("Phòng gần trường");
        listing.setProvinceCity("Hà Nội");
        listing.setWardCommune("Cầu Giấy");
        listing.setStreetAddress("1 Đường test");
        listing.setMonthlyRent(BigDecimal.valueOf(2200000));
        listing.setAreaM2(BigDecimal.valueOf(20));
        listing.setMaxOccupants(maxOccupants);
        listing.setFurnished(true);
        listing.setPetsAllowed(petsAllowed);
        listing.setStatus(status);
        return listings.saveAndFlush(listing);
    }

    private UUID userId() {
        User user = new User();
        user.setFullName("Test user");
        user.setEmail(UUID.randomUUID() + "@example.test");
        user.setPasswordHash("unused");
        return users.saveAndFlush(user).getId();
    }

    private String bearer(UUID userId) {
        return "Bearer " + jwt.issueToken(userId);
    }
}
