package com.olhub.roomforus.websocket;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.security.AccountAccess;
import com.olhub.roomforus.security.JwtService;
import com.olhub.roomforus.dto.response.ViewingChatWsEvent;
import com.olhub.roomforus.service.chat.ViewingChatService;
import java.io.IOException;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@Slf4j
@Component
@RequiredArgsConstructor
public class ViewingChatWebSocketHandler extends TextWebSocketHandler {

    private final Map<UUID, Set<WebSocketSession>> rooms = new ConcurrentHashMap<>();
    private final ObjectMapper objectMapper;
    private final ViewingChatService chatService;
    private final AccountAccess accounts;

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        UUID requestId = (UUID) session.getAttributes().get(ViewingChatHandshakeInterceptor.ATTR_REQUEST_ID);
        if (requestId != null) {
            rooms.computeIfAbsent(requestId, ignored -> ConcurrentHashMap.newKeySet()).add(session);
            log.info("(wsConnect) request: {}, session: {}", requestId, session.getId());
        }
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        UUID userId = (UUID) session.getAttributes().get(ViewingChatHandshakeInterceptor.ATTR_USER_ID);
        UUID requestId = (UUID) session.getAttributes().get(ViewingChatHandshakeInterceptor.ATTR_REQUEST_ID);
        if (userId == null || requestId == null || !active(session)) {
            return;
        }
        try {
            var node = objectMapper.readTree(message.getPayload());
            String content = node.path("content").asText("");
            if (!content.isBlank()) {
                chatService.sendMessage(userId, requestId, content);
            }
        } catch (Exception exception) {
            log.warn("(wsMessage) invalid payload on session {}: {}", session.getId(), exception.getMessage());
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        removeSession(session);
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        removeSession(session);
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onChatEvent(ViewingChatWsEvent event) {
        Set<WebSocketSession> sessions = rooms.get(event.viewingRequestId());
        if (sessions == null || sessions.isEmpty()) {
            return;
        }
        String payload;
        try {
            payload = objectMapper.writeValueAsString(event);
        } catch (IOException exception) {
            log.error("(wsBroadcast) failed to serialize event", exception);
            return;
        }
        TextMessage textMessage = new TextMessage(payload);
        for (WebSocketSession session : sessions) {
            if (!session.isOpen() || !active(session)) {
                sessions.remove(session);
                continue;
            }
            try {
                synchronized (session) {
                    session.sendMessage(textMessage);
                }
            } catch (IOException exception) {
                log.warn("(wsBroadcast) failed to send to session {}", session.getId());
                sessions.remove(session);
            }
        }
    }

    private boolean active(WebSocketSession socket) {
        var session = (JwtService.Session) socket.getAttributes().get(ViewingChatHandshakeInterceptor.ATTR_SESSION);
        if (session != null && accounts.active(session)) return true;
        try {
            socket.close(CloseStatus.POLICY_VIOLATION);
        } catch (IOException ignored) {
            removeSession(socket);
        }
        return false;
    }

    private void removeSession(WebSocketSession session) {
        UUID requestId = (UUID) session.getAttributes().get(ViewingChatHandshakeInterceptor.ATTR_REQUEST_ID);
        if (requestId == null) return;
        Set<WebSocketSession> sessions = rooms.get(requestId);
        if (sessions != null) {
            sessions.remove(session);
            if (sessions.isEmpty()) {
                rooms.remove(requestId, sessions);
            }
        }
    }
}
