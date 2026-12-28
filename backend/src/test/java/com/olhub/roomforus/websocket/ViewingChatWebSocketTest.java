package com.olhub.roomforus.websocket;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.entity.ViewingRequest;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.repository.ViewingMessageRepository;
import com.olhub.roomforus.repository.ViewingRequestRepository;
import com.olhub.roomforus.security.JwtService;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "app.storage.enabled=false")
class ViewingChatWebSocketTest {

    @LocalServerPort private int port;
    @Autowired private UserRepository users;
    @Autowired private ListingRepository listings;
    @Autowired private ViewingRequestRepository viewingRequests;
    @Autowired private ViewingMessageRepository messages;
    @Autowired private JwtService jwt;
    @Autowired private ObjectMapper json;

    @Test
    void twoConnectedAccountsReceiveRealTimeMessagesAndOutsiderIsRejected() throws Exception {
        User owner = new User();
        owner.setFullName("Chủ WS");
        owner.setEmail(UUID.randomUUID() + "@ws.test");
        owner.setPasswordHash("unused");
        owner.setPhone("+84900001111");
        owner = users.saveAndFlush(owner);

        User tenant = new User();
        tenant.setFullName("Thuê WS");
        tenant.setEmail(UUID.randomUUID() + "@ws.test");
        tenant.setPasswordHash("unused");
        tenant = users.saveAndFlush(tenant);

        User outsider = new User();
        outsider.setFullName("Ngoài WS");
        outsider.setEmail(UUID.randomUUID() + "@ws.test");
        outsider.setPasswordHash("unused");
        outsider = users.saveAndFlush(outsider);

        Listing listing = new Listing();
        listing.setOwnerId(owner.getId());
        listing.setTitle("Phòng WS");
        listing.setDescription("Test WS");
        listing.setProvinceCity("Hà Nội");
        listing.setWardCommune("Cầu Giấy");
        listing.setStreetAddress("1 WS");
        listing.setMonthlyRent(BigDecimal.valueOf(2_500_000));
        listing.setAreaM2(BigDecimal.valueOf(20));
        listing.setMaxOccupants(2);
        listing.setFurnished(true);
        listing.setPetsAllowed(false);
        listing.setStatus(Listing.Status.PUBLISHED);
        listing = listings.saveAndFlush(listing);

        ViewingRequest accepted = new ViewingRequest();
        accepted.setListingId(listing.getId());
        accepted.setRequesterId(tenant.getId());
        accepted.setPreferredAt(Instant.now().plus(1, ChronoUnit.DAYS));
        accepted.setOccupantCount(1);
        accepted.setHasPets(false);
        accepted.setNote("WS");
        accepted.setStatus(ViewingRequest.Status.ACCEPTED);
        accepted = viewingRequests.saveAndFlush(accepted);

        StandardWebSocketClient client = new StandardWebSocketClient();
        BlockingQueue<String> ownerInbox = new LinkedBlockingQueue<>();
        BlockingQueue<String> tenantInbox = new LinkedBlockingQueue<>();
        WebSocketSession ownerSession = null;
        WebSocketSession tenantSession = null;

        try {
            String baseUrl = "ws://127.0.0.1:" + port + "/ws/viewing-chat/" + accepted.getId();
            ownerSession = client.execute(recordingHandler(ownerInbox), baseUrl + "?token=" + jwt.issueToken(owner.getId()))
                    .get(5, TimeUnit.SECONDS);
            tenantSession = client.execute(recordingHandler(tenantInbox), baseUrl + "?token=" + jwt.issueToken(tenant.getId()))
                    .get(5, TimeUnit.SECONDS);

            // Outsider handshake fails
            String outsiderUrl = baseUrl + "?token=" + jwt.issueToken(outsider.getId());
            assertThatThrownBy(() -> client.execute(recordingHandler(new LinkedBlockingQueue<>()), outsiderUrl)
                    .get(5, TimeUnit.SECONDS)).isInstanceOf(Exception.class);

            // Tenant sends a message via WebSocket -> owner receives it immediately
            tenantSession.sendMessage(new TextMessage("{\"content\":\"Xin chào chủ phòng qua WebSocket!\"}"));

            String ownerReceived = ownerInbox.poll(5, TimeUnit.SECONDS);
            assertThat(ownerReceived).isNotNull();
            var ownerEvent = json.readTree(ownerReceived);
            assertThat(ownerEvent.path("type").asText()).isEqualTo("MESSAGE");
            assertThat(ownerEvent.path("message").path("content").asText())
                    .isEqualTo("Xin chào chủ phòng qua WebSocket!");
            assertThat(ownerEvent.path("message").path("senderName").asText()).isEqualTo("Thuê WS");

            String tenantEcho = tenantInbox.poll(5, TimeUnit.SECONDS);
            assertThat(tenantEcho).isNotNull();
            assertThat(json.readTree(tenantEcho).path("message").path("content").asText())
                    .isEqualTo("Xin chào chủ phòng qua WebSocket!");
        } finally {
            if (ownerSession != null && ownerSession.isOpen()) ownerSession.close();
            if (tenantSession != null && tenantSession.isOpen()) tenantSession.close();
            messages.deleteAll(messages.findByViewingRequestIdOrderByCreatedAtAscIdAsc(accepted.getId()));
            viewingRequests.deleteById(accepted.getId());
            listings.deleteById(listing.getId());
            users.deleteById(owner.getId());
            users.deleteById(tenant.getId());
            users.deleteById(outsider.getId());
        }
    }

    private TextWebSocketHandler recordingHandler(BlockingQueue<String> queue) {
        return new TextWebSocketHandler() {
            @Override
            protected void handleTextMessage(WebSocketSession session, TextMessage message) {
                queue.offer(message.getPayload());
            }
        };
    }
}
