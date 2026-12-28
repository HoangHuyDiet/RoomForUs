package com.olhub.roomforus.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.repository.SavedListingRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.security.JwtService;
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
class SavedListingFlowTest {

    @Autowired private MockMvc http;
    @Autowired private ObjectMapper json;
    @Autowired private UserRepository users;
    @Autowired private SavedListingRepository savedListings;
    @Autowired private JwtService jwt;

    @Test
    void savedListingsArePrivateIdempotentAndExposeOnlyPublishedRooms() throws Exception {
        Account owner = account("Listing owner");
        Account anotherUser = account("Another user");
        String firstListingId = createListing(owner.token());
        String secondListingId = createListing(owner.token());
        String firstSavedPath = "/api/v1/saved-listings/" + firstListingId;
        String secondSavedPath = "/api/v1/saved-listings/" + secondListingId;

        http.perform(put(firstSavedPath))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("AUTH_UNAUTHORIZED"));
        http.perform(put(firstSavedPath).header("Authorization", owner.token()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("LISTING_NOT_FOUND"));

        publishListing(owner.token(), firstListingId);
        publishListing(owner.token(), secondListingId);

        http.perform(put(firstSavedPath).header("Authorization", owner.token())
                        .header("Accept-Language", "en"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Listing saved."));
        http.perform(put(secondSavedPath).header("Authorization", owner.token()))
                .andExpect(status().isOk());
        http.perform(put(firstSavedPath).header("Authorization", owner.token()))
                .andExpect(status().isOk());

        var records = savedListings.findAllByUserIdOrderByCreatedAtDesc(owner.id());
        assertThat(records).hasSize(2);
        assertThat(records).allSatisfy(record -> assertThat(record.getId().version()).isEqualTo(7));

        http.perform(get("/api/v1/saved-listings").header("Authorization", owner.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2))
                .andExpect(jsonPath("$.data[0].id").value(secondListingId))
                .andExpect(jsonPath("$.data[0].roommateWanted").value(true))
                .andExpect(jsonPath("$.data[0].availableSpots").value(1))
                .andExpect(jsonPath("$.data[0].photoUrl").value("https://example.test/cover.jpg"))
                .andExpect(jsonPath("$.data[1].id").value(firstListingId));
        http.perform(get("/api/v1/saved-listings").header("Authorization", anotherUser.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(0));

        http.perform(delete(firstSavedPath).header("Authorization", anotherUser.token()))
                .andExpect(status().isOk());
        http.perform(get("/api/v1/saved-listings").header("Authorization", owner.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2));

        closeListing(owner.token(), secondListingId);
        http.perform(get("/api/v1/saved-listings").header("Authorization", owner.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].id").value(firstListingId));

        closeListing(owner.token(), firstListingId);
        http.perform(get("/api/v1/saved-listings").header("Authorization", owner.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(0));

        http.perform(delete(firstSavedPath).header("Authorization", owner.token()))
                .andExpect(status().isOk());
        http.perform(delete(firstSavedPath).header("Authorization", owner.token()))
                .andExpect(status().isOk());
        assertThat(savedListings.findListingIdsByUserIdOrderByCreatedAtDesc(owner.id()))
                .containsExactly(UUID.fromString(secondListingId));

        http.perform(delete(secondSavedPath).header("Authorization", owner.token()))
                .andExpect(status().isOk());
        assertThat(savedListings.findAllByUserIdOrderByCreatedAtDesc(owner.id())).isEmpty();
    }

    private void publishListing(String bearer, String listingId) throws Exception {
        http.perform(patch("/api/v1/listings/" + listingId + "/status")
                        .header("Authorization", bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"PUBLISHED\"}"))
                .andExpect(status().isOk());
    }

    private void closeListing(String bearer, String listingId) throws Exception {
        http.perform(patch("/api/v1/listings/" + listingId + "/status")
                        .header("Authorization", bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CLOSED\"}"))
                .andExpect(status().isOk());
    }

    private String createListing(String bearer) throws Exception {
        String input = """
                {"title":"Saved listing %s","description":"Bright room","provinceCity":"Ho Chi Minh City",
                 "wardCommune":"Linh Trung","streetAddress":"12 Example Street","monthlyRent":3200000,
                 "areaM2":25,"maxOccupants":2,"roommateWanted":true,"availableSpots":1,"furnished":true,"petsAllowed":false,
                 "photos":[{"imageUrl":"https://example.test/cover.jpg","sortOrder":0},
                           {"imageUrl":"https://example.test/second.jpg","sortOrder":1}]}
                """.formatted(UUID.randomUUID());
        String response = http.perform(post("/api/v1/listings")
                        .header("Authorization", bearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(input))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return json.readTree(response).path("data").path("id").asText();
    }

    private Account account(String name) {
        User user = new User();
        user.setFullName(name);
        user.setEmail(UUID.randomUUID() + "@example.test");
        user.setPasswordHash("unused");
        user = users.saveAndFlush(user);
        return new Account(user.getId(), "Bearer " + jwt.issueToken(user.getId()));
    }

    private record Account(UUID id, String token) {
    }
}
