package com.olhub.roomforus.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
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
        UUID requesterId = userId();
        ViewingRequest pending = viewingRequest(listing.getId(), requesterId, ViewingRequest.Status.PENDING);

        http.perform(post("/api/v1/listings/" + listing.getId() + "/viewing-requests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validInput(Instant.now().plus(1, ChronoUnit.DAYS), 1, false)))
                .andExpect(status().isUnauthorized());

        http.perform(get("/api/v1/me/viewing-requests"))
                .andExpect(status().isUnauthorized());

        http.perform(get("/api/v1/listings/" + listing.getId() + "/viewing-requests"))
                .andExpect(status().isUnauthorized());

        http.perform(patch("/api/v1/me/viewing-requests/" + pending.getId() + "/cancel"))
                .andExpect(status().isUnauthorized());

        http.perform(patch("/api/v1/viewing-requests/" + pending.getId() + "/status")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CANCELLED\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void ownerAcceptsAndRequesterSeesUpdatedStatusOnReload() throws Exception {
        UUID ownerId = userId("Chủ phòng A");
        Listing listing = listing(ownerId, Listing.Status.PUBLISHED, 3, true);
        UUID requesterId = userId("Người tìm phòng B");

        String createdBody = http.perform(post("/api/v1/listings/" + listing.getId() + "/viewing-requests")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validInput(Instant.now().plus(2, ChronoUnit.DAYS), 2, false)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PENDING"))
                .andExpect(jsonPath("$.data.listingTitle").value("Phòng test"))
                .andExpect(jsonPath("$.data.requesterName").value("Người tìm phòng B"))
                .andReturn().getResponse().getContentAsString();
        UUID requestId = UUID.fromString(json.readTree(createdBody).path("data").path("id").asText());

        http.perform(get("/api/v1/listings/" + listing.getId() + "/viewing-requests")
                        .header("Authorization", bearer(ownerId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].id").value(requestId.toString()))
                .andExpect(jsonPath("$.data.items[0].status").value("PENDING"))
                .andExpect(jsonPath("$.data.items[0].requesterName").value("Người tìm phòng B"));

        http.perform(patch("/api/v1/viewing-requests/" + requestId + "/status")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"ACCEPTED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("ACCEPTED"))
                .andExpect(jsonPath("$.data.updatedAt").isNotEmpty());

        http.perform(get("/api/v1/me/viewing-requests")
                        .header("Authorization", bearer(requesterId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].id").value(requestId.toString()))
                .andExpect(jsonPath("$.data.items[0].status").value("ACCEPTED"))
                .andExpect(jsonPath("$.data.items[0].listingTitle").value("Phòng test"))
                .andExpect(jsonPath("$.data.items[0].listingStatus").value("PUBLISHED"));
    }

    @Test
    void enforcesOwnerAndRequesterPermissions() throws Exception {
        UUID ownerId = userId("Chủ phòng");
        Listing listing = listing(ownerId, Listing.Status.PUBLISHED, 2, true);
        UUID requesterId = userId("Người gửi");
        UUID outsiderId = userId("Người ngoài");
        ViewingRequest pending = viewingRequest(listing.getId(), requesterId, ViewingRequest.Status.PENDING);

        // Non-owner cannot list received requests for the listing
        http.perform(get("/api/v1/listings/" + listing.getId() + "/viewing-requests")
                        .header("Authorization", bearer(requesterId)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        http.perform(get("/api/v1/listings/" + listing.getId() + "/viewing-requests")
                        .header("Authorization", bearer(outsiderId)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        // Requester cannot accept or reject
        http.perform(patch("/api/v1/viewing-requests/" + pending.getId() + "/status")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"ACCEPTED\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        http.perform(patch("/api/v1/viewing-requests/" + pending.getId() + "/status")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"REJECTED\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        // Owner cannot cancel requester's request (returns 404 like a missing request)
        http.perform(patch("/api/v1/viewing-requests/" + pending.getId() + "/status")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CANCELLED\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("VIEWING_REQUEST_NOT_FOUND"));

        // Third party gets 403 for owner actions and 404 for cancel
        for (String target : new String[] {"ACCEPTED", "REJECTED"}) {
            http.perform(patch("/api/v1/viewing-requests/" + pending.getId() + "/status")
                            .header("Authorization", bearer(outsiderId))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"status\":\"" + target + "\"}"))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        }
        http.perform(patch("/api/v1/viewing-requests/" + pending.getId() + "/status")
                        .header("Authorization", bearer(outsiderId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CANCELLED\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("VIEWING_REQUEST_NOT_FOUND"));

        // Other user's /me/viewing-requests is isolated
        http.perform(get("/api/v1/me/viewing-requests")
                        .header("Authorization", bearer(outsiderId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(0));
    }

    @Test
    void requesterCancelsPendingAndTerminalStatesCannotTransition() throws Exception {
        UUID ownerId = userId("Chủ phòng");
        Listing listing = listing(ownerId, Listing.Status.PUBLISHED, 2, true);
        UUID requesterId = userId("Người gửi");
        ViewingRequest pending = viewingRequest(listing.getId(), requesterId, ViewingRequest.Status.PENDING);

        // Requester cancels pending request
        http.perform(patch("/api/v1/viewing-requests/" + pending.getId() + "/status")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CANCELLED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("CANCELLED"));

        // Terminal CANCELLED cannot be accepted or rejected by owner
        http.perform(patch("/api/v1/viewing-requests/" + pending.getId() + "/status")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"ACCEPTED\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVALID_STATUS_TRANSITION"));

        http.perform(patch("/api/v1/viewing-requests/" + pending.getId() + "/status")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"REJECTED\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVALID_STATUS_TRANSITION"));

        // Re-sending CANCELLED by the original requester is idempotent and returns 200 with current status
        http.perform(patch("/api/v1/viewing-requests/" + pending.getId() + "/status")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CANCELLED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(pending.getId().toString()))
                .andExpect(jsonPath("$.data.status").value("CANCELLED"));

        // Requester cannot cancel an already ACCEPTED or REJECTED request
        ViewingRequest accepted = viewingRequest(listing.getId(), requesterId, ViewingRequest.Status.ACCEPTED);
        http.perform(patch("/api/v1/viewing-requests/" + accepted.getId() + "/status")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CANCELLED\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVALID_STATUS_TRANSITION"));

        ViewingRequest rejected = viewingRequest(listing.getId(), requesterId, ViewingRequest.Status.REJECTED);
        http.perform(patch("/api/v1/viewing-requests/" + rejected.getId() + "/status")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CANCELLED\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVALID_STATUS_TRANSITION"));

        // Invalid body & not found
        http.perform(patch("/api/v1/viewing-requests/" + pending.getId() + "/status")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"PENDING\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));

        http.perform(patch("/api/v1/viewing-requests/" + UUID.randomUUID() + "/status")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"ACCEPTED\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("VIEWING_REQUEST_NOT_FOUND"));

        http.perform(patch("/api/v1/viewing-requests/" + UUID.randomUUID() + "/status")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CANCELLED\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("VIEWING_REQUEST_NOT_FOUND"));
    }

    @Test
    void closedListingBlocksAcceptButAllowsRejectCancelAndHistory() throws Exception {
        UUID ownerId = userId("Chủ phòng");
        Listing closed = listing(ownerId, Listing.Status.CLOSED, 2, true);
        UUID requesterId = userId("Người gửi");
        ViewingRequest toReject = viewingRequest(closed.getId(), requesterId, ViewingRequest.Status.PENDING);
        ViewingRequest toCancel = viewingRequest(closed.getId(), requesterId, ViewingRequest.Status.PENDING);

        // History remains readable for owner
        http.perform(get("/api/v1/listings/" + closed.getId() + "/viewing-requests")
                        .header("Authorization", bearer(ownerId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(2));

        // Accepting on a CLOSED listing returns 409 LISTING_NOT_OPEN
        http.perform(patch("/api/v1/viewing-requests/" + toReject.getId() + "/status")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"ACCEPTED\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LISTING_NOT_OPEN"));

        // Owner can still REJECT on a CLOSED listing
        http.perform(patch("/api/v1/viewing-requests/" + toReject.getId() + "/status")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"REJECTED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("REJECTED"));

        // Requester can still CANCEL on a CLOSED listing
        http.perform(patch("/api/v1/viewing-requests/" + toCancel.getId() + "/status")
                        .header("Authorization", bearer(requesterId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CANCELLED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("CANCELLED"));
    }

    @Test
    void listsOwnViewingRequestsNewestFirstAndIsolatesAccounts() throws Exception {
        UUID ownerId = userId();
        Listing firstListing = listing(ownerId, Listing.Status.PUBLISHED, 2, false, "Phòng đầu tiên");
        Listing secondListing = listing(ownerId, Listing.Status.PUBLISHED, 3, true, "Studio ban công");
        UUID requesterA = userId();
        UUID requesterB = userId();

        String firstBody = http.perform(post("/api/v1/listings/" + firstListing.getId() + "/viewing-requests")
                        .header("Authorization", bearer(requesterA))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validInput(Instant.now().plus(1, ChronoUnit.DAYS), 1, false)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID firstId = UUID.fromString(json.readTree(firstBody).path("data").path("id").asText());

        String secondBody = http.perform(post("/api/v1/listings/" + secondListing.getId() + "/viewing-requests")
                        .header("Authorization", bearer(requesterA))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"preferredAt":"%s","occupantCount":2,"hasPets":true,"note":"Muốn xem chiều"}
                                """.formatted(Instant.now().plus(2, ChronoUnit.DAYS))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID secondId = UUID.fromString(json.readTree(secondBody).path("data").path("id").asText());

        http.perform(get("/api/v1/me/viewing-requests")
                        .header("Authorization", bearer(requesterA)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(2))
                .andExpect(jsonPath("$.data.items[0].id").value(secondId.toString()))
                .andExpect(jsonPath("$.data.items[0].listingId").value(secondListing.getId().toString()))
                .andExpect(jsonPath("$.data.items[0].listingTitle").value("Studio ban công"))
                .andExpect(jsonPath("$.data.items[0].occupantCount").value(2))
                .andExpect(jsonPath("$.data.items[0].hasPets").value(true))
                .andExpect(jsonPath("$.data.items[0].note").value("Muốn xem chiều"))
                .andExpect(jsonPath("$.data.items[0].status").value("PENDING"))
                .andExpect(jsonPath("$.data.items[0].createdAt").isNotEmpty())
                .andExpect(jsonPath("$.data.items[1].id").value(firstId.toString()))
                .andExpect(jsonPath("$.data.items[1].listingTitle").value("Phòng đầu tiên"));

        http.perform(get("/api/v1/me/viewing-requests")
                        .header("Authorization", bearer(requesterB)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(0))
                .andExpect(jsonPath("$.data.items").isEmpty());
    }

    @Test
    void validatesPaginationAndMissingListingForViewingLists() throws Exception {
        UUID userId = userId();

        http.perform(get("/api/v1/me/viewing-requests?page=-1")
                        .header("Authorization", bearer(userId)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));

        http.perform(get("/api/v1/me/viewing-requests?size=51")
                        .header("Authorization", bearer(userId)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));

        http.perform(get("/api/v1/listings/" + UUID.randomUUID() + "/viewing-requests")
                        .header("Authorization", bearer(userId)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("LISTING_NOT_FOUND"));
    }

    @Test
    void cancelsPendingIdempotentlyAndProtectsOwnershipAndNonPendingStates() throws Exception {
        UUID ownerId = userId();
        Listing listing = listing(ownerId, Listing.Status.PUBLISHED, 2, true, "Phòng gần trường");
        UUID requesterId = userId();
        UUID otherUserId = userId();

        ViewingRequest pending = viewingRequest(listing.getId(), requesterId, ViewingRequest.Status.PENDING);

        // Other account and listing owner get 404 (same as non-existent ID)
        http.perform(patch("/api/v1/me/viewing-requests/" + pending.getId() + "/cancel")
                        .header("Authorization", bearer(otherUserId)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("VIEWING_REQUEST_NOT_FOUND"));

        http.perform(patch("/api/v1/me/viewing-requests/" + pending.getId() + "/cancel")
                        .header("Authorization", bearer(ownerId)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("VIEWING_REQUEST_NOT_FOUND"));

        http.perform(patch("/api/v1/me/viewing-requests/" + UUID.randomUUID() + "/cancel")
                        .header("Authorization", bearer(requesterId)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("VIEWING_REQUEST_NOT_FOUND"));

        // Requester cancels pending request -> 200 CANCELLED
        http.perform(patch("/api/v1/me/viewing-requests/" + pending.getId() + "/cancel")
                        .header("Authorization", bearer(requesterId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(pending.getId().toString()))
                .andExpect(jsonPath("$.data.status").value("CANCELLED"))
                .andExpect(jsonPath("$.data.listingTitle").value("Phòng gần trường"));

        // Retrying cancel on already CANCELLED returns 200 idempotently
        http.perform(patch("/api/v1/me/viewing-requests/" + pending.getId() + "/cancel")
                        .header("Authorization", bearer(requesterId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(pending.getId().toString()))
                .andExpect(jsonPath("$.data.status").value("CANCELLED"));

        // Cancelled item stays in history
        http.perform(get("/api/v1/me/viewing-requests")
                        .header("Authorization", bearer(requesterId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].status").value("CANCELLED"));

        // Non-pending states (ACCEPTED, REJECTED) return 409 INVALID_STATUS_TRANSITION
        ViewingRequest accepted = viewingRequest(listing.getId(), requesterId, ViewingRequest.Status.ACCEPTED);
        http.perform(patch("/api/v1/me/viewing-requests/" + accepted.getId() + "/cancel")
                        .header("Authorization", bearer(requesterId)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVALID_STATUS_TRANSITION"));

        ViewingRequest rejected = viewingRequest(listing.getId(), requesterId, ViewingRequest.Status.REJECTED);
        http.perform(patch("/api/v1/me/viewing-requests/" + rejected.getId() + "/cancel")
                        .header("Authorization", bearer(requesterId)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVALID_STATUS_TRANSITION"));
    }

    private String validInput(Instant preferredAt, int occupants, boolean hasPets) {
        return """
                {"preferredAt":"%s","occupantCount":%d,"hasPets":%s,"note":"Test"}
                """.formatted(preferredAt, occupants, hasPets);
    }

    private Listing listing(UUID ownerId, Listing.Status status, int maxOccupants, boolean petsAllowed) {
        return listing(ownerId, status, maxOccupants, petsAllowed, "Phòng test");
    }

    private Listing listing(
            UUID ownerId, Listing.Status status, int maxOccupants, boolean petsAllowed, String title) {
        Listing listing = new Listing();
        listing.setOwnerId(ownerId);
        listing.setTitle(title);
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

    private ViewingRequest viewingRequest(UUID listingId, UUID requesterId, ViewingRequest.Status status) {
        ViewingRequest request = new ViewingRequest();
        request.setListingId(listingId);
        request.setRequesterId(requesterId);
        request.setPreferredAt(Instant.now().plus(1, ChronoUnit.DAYS));
        request.setOccupantCount(1);
        request.setHasPets(false);
        request.setNote("Test");
        request.setStatus(status);
        return viewingRequests.saveAndFlush(request);
    }

    private UUID userId() {
        return userId("Test user");
    }

    private UUID userId(String fullName) {
        User user = new User();
        user.setFullName(fullName);
        user.setEmail(UUID.randomUUID() + "@example.test");
        user.setPasswordHash("unused");
        return users.saveAndFlush(user).getId();
    }

    private String bearer(UUID userId) {
        return "Bearer " + jwt.issueToken(userId);
    }
}
