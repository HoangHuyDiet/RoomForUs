package com.olhub.roomforus.websocket;

import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.security.AccountAccess;
import com.olhub.roomforus.security.JwtService;
import com.olhub.roomforus.service.chat.ViewingChatService;
import java.net.URI;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;
import org.springframework.web.util.UriComponentsBuilder;

@Slf4j
@Component
@RequiredArgsConstructor
public class ViewingChatHandshakeInterceptor implements HandshakeInterceptor {

    static final String ATTR_SESSION = "chatSession";
    public static final String ATTR_USER_ID = "chatUserId";
    public static final String ATTR_REQUEST_ID = "chatViewingRequestId";

    private final JwtService jwtService;
    private final ViewingChatService chatService;
    private final AccountAccess accounts;

    @Override
    public boolean beforeHandshake(
            ServerHttpRequest request,
            ServerHttpResponse response,
            WebSocketHandler wsHandler,
            Map<String, Object> attributes) {
        UUID viewingRequestId = extractRequestId(request.getURI());
        if (viewingRequestId == null) {
            response.setStatusCode(HttpStatus.BAD_REQUEST);
            return false;
        }

        String token = extractToken(request);
        if (token == null || token.isBlank()) {
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }

        UUID userId;
        try {
            var session = jwtService.read(token);
            if (session.admin() || !accounts.active(session)) {
                response.setStatusCode(HttpStatus.UNAUTHORIZED);
                return false;
            }
            attributes.put(ATTR_SESSION, session);
            userId = session.id();
        } catch (RuntimeException exception) {
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }

        try {
            chatService.assertCanAccess(userId, viewingRequestId);
        } catch (BusinessException exception) {
            response.setStatusCode(exception.getErrorCode().getStatus());
            return false;
        }

        attributes.put(ATTR_USER_ID, userId);
        attributes.put(ATTR_REQUEST_ID, viewingRequestId);
        return true;
    }

    @Override
    public void afterHandshake(
            ServerHttpRequest request,
            ServerHttpResponse response,
            WebSocketHandler wsHandler,
            Exception exception) {
        // No-op
    }

    private UUID extractRequestId(URI uri) {
        String path = uri.getPath();
        if (path == null) return null;
        String[] segments = path.split("/");
        if (segments.length == 0) return null;
        String last = segments[segments.length - 1];
        try {
            return UUID.fromString(last);
        } catch (IllegalArgumentException exception) {
            return null;
        }
    }

    private String extractToken(ServerHttpRequest request) {
        String authHeader = request.getHeaders().getFirst(HttpHeaders.AUTHORIZATION);
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            return authHeader.substring(7).strip();
        }
        return UriComponentsBuilder.fromUri(request.getURI())
                .build()
                .getQueryParams()
                .getFirst("token");
    }
}
