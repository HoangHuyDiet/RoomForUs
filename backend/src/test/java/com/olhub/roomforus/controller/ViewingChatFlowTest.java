package com.olhub.roomforus.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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
class ViewingChatFlowTest {

    @Autowired private MockMvc http;
    @Autowired private UserRepository users;
    @Autowired private ListingRepository listings;
    @Autowired private ViewingRequestRepository viewingRequests;
    @Autowired private JwtService jwt;

    @Test
    void allowsMessagingAndOptInPhoneSharingOnlyOnAcceptedViewingRequest() throws Exception {
        User owner = createUser("Chủ phòng A", null);
        User requester = createUser("Người thuê B", "+84911111111");
        User outsider = createUser("Người ngoài", null);
        Listing listing = createListing(owner.getId());
        ViewingRequest pending = createViewing(listing.getId(), requester.getId(), ViewingRequest.Status.PENDING);
        ViewingRequest accepted = createViewing(listing.getId(), requester.getId(), ViewingRequest.Status.ACCEPTED);

        // PENDING viewing request cannot chat -> 409 CHAT_NOT_ACCEPTED
        http.perform(get("/api/v1/viewing-requests/" + pending.getId() + "/chat")
                        .header("Authorization", bearer(requester.getId())))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CHAT_NOT_ACCEPTED"));

        // Outsider cannot access accepted chat -> 403
        http.perform(get("/api/v1/viewing-requests/" + accepted.getId() + "/chat")
                        .header("Authorization", bearer(outsider.getId())))
                .andExpect(status().isForbidden());

        // Phone is hidden by default
        http.perform(get("/api/v1/viewing-requests/" + accepted.getId() + "/chat")
                        .header("Authorization", bearer(requester.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.ownerPhoneShared").value(false))
                .andExpect(jsonPath("$.data.ownerPhone").doesNotExist());

        // Owner without phone cannot enable sharing -> 400 CHAT_OWNER_PHONE_MISSING
        http.perform(patch("/api/v1/viewing-requests/" + accepted.getId() + "/contact-sharing")
                        .header("Authorization", bearer(owner.getId()))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"shared\":true}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("CHAT_OWNER_PHONE_MISSING"));

        // Requester cannot toggle owner phone sharing -> 403
        http.perform(patch("/api/v1/viewing-requests/" + accepted.getId() + "/contact-sharing")
                        .header("Authorization", bearer(requester.getId()))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"shared\":true}"))
                .andExpect(status().isForbidden());

        // Owner sets phone and enables sharing -> requester sees ownerPhone
        owner.setPhone("+84987654321");
        users.saveAndFlush(owner);
        http.perform(patch("/api/v1/viewing-requests/" + accepted.getId() + "/contact-sharing")
                        .header("Authorization", bearer(owner.getId()))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"shared\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.ownerPhoneShared").value(true))
                .andExpect(jsonPath("$.data.ownerPhone").value("+84987654321"));

        // Two participants exchange text messages
        http.perform(post("/api/v1/viewing-requests/" + accepted.getId() + "/messages")
                        .header("Authorization", bearer(requester.getId()))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"Em chào anh, 9h sáng mai em qua xem nhé!\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.senderName").value("Người thuê B"));

        http.perform(post("/api/v1/viewing-requests/" + accepted.getId() + "/messages")
                        .header("Authorization", bearer(owner.getId()))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"Ok em, tới cổng gọi anh nhé.\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.senderName").value("Chủ phòng A"));

        http.perform(get("/api/v1/viewing-requests/" + accepted.getId() + "/chat")
                        .header("Authorization", bearer(requester.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.ownerPhoneShared").value(true))
                .andExpect(jsonPath("$.data.ownerPhone").value("+84987654321"))
                .andExpect(jsonPath("$.data.messages.length()").value(2))
                .andExpect(jsonPath("$.data.messages[0].content").value("Em chào anh, 9h sáng mai em qua xem nhé!"))
                .andExpect(jsonPath("$.data.messages[1].content").value("Ok em, tới cổng gọi anh nhé."));

        // Owner revokes phone sharing -> GET /chat hides ownerPhone again
        http.perform(patch("/api/v1/viewing-requests/" + accepted.getId() + "/contact-sharing")
                        .header("Authorization", bearer(owner.getId()))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"shared\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.ownerPhoneShared").value(false))
                .andExpect(jsonPath("$.data.ownerPhone").doesNotExist());

        http.perform(get("/api/v1/viewing-requests/" + accepted.getId() + "/chat")
                        .header("Authorization", bearer(requester.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.ownerPhoneShared").value(false))
                .andExpect(jsonPath("$.data.ownerPhone").doesNotExist());
    }

    private User createUser(String fullName, String phone) {
        User u = new User();
        u.setFullName(fullName);
        u.setEmail(UUID.randomUUID() + "@example.test");
        u.setPasswordHash("unused");
        u.setPhone(phone);
        return users.saveAndFlush(u);
    }

    private Listing createListing(UUID ownerId) {
        Listing l = new Listing();
        l.setOwnerId(ownerId);
        l.setTitle("Studio chat test");
        l.setDescription("Mô tả");
        l.setProvinceCity("Hà Nội");
        l.setWardCommune("Cầu Giấy");
        l.setStreetAddress("10 Đường A");
        l.setMonthlyRent(BigDecimal.valueOf(3_000_000));
        l.setAreaM2(BigDecimal.valueOf(25));
        l.setMaxOccupants(2);
        l.setFurnished(true);
        l.setPetsAllowed(false);
        l.setStatus(Listing.Status.PUBLISHED);
        return listings.saveAndFlush(l);
    }

    private ViewingRequest createViewing(UUID listingId, UUID requesterId, ViewingRequest.Status status) {
        ViewingRequest v = new ViewingRequest();
        v.setListingId(listingId);
        v.setRequesterId(requesterId);
        v.setPreferredAt(Instant.now().plus(1, ChronoUnit.DAYS));
        v.setOccupantCount(1);
        v.setHasPets(false);
        v.setNote("Test");
        v.setStatus(status);
        return viewingRequests.saveAndFlush(v);
    }

    private String bearer(UUID userId) {
        return "Bearer " + jwt.issueToken(userId);
    }
}
