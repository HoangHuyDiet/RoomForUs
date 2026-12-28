package com.olhub.roomforus.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.JwtParser;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;
import javax.crypto.SecretKey;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class JwtService {

    private static final long EXPIRES_IN_SECONDS = 3600;

    private final JwtParser parser;
    private final SecretKey key;

    public JwtService(@Value("${app.jwt.secret}") String secret) {
        key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        parser = Jwts.parser()
                .verifyWith(key)
                .build();
    }

    public String issueToken(UUID userId) {
        return issueToken(userId, 0, false);
    }

    public String issueToken(UUID userId, int version, boolean admin) {
        Instant now = Instant.now();
        return Jwts.builder()
                .subject(userId.toString())
                .claim("version", version)
                .claim("admin", admin)
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plusSeconds(EXPIRES_IN_SECONDS)))
                .signWith(key)
                .compact();
    }

    public long expiresInSeconds() {
        return EXPIRES_IN_SECONDS;
    }

    public UUID getUserId(String token) {
        return read(token).id();
    }

    public record Session(UUID id, int version, boolean admin) {}

    public Session read(String token) {
        Claims claims = parser.parseSignedClaims(token).getPayload();
        if (claims.getExpiration() == null || claims.getSubject() == null) {
            throw new JwtException("JWT subject and expiration are required");
        }
        Integer version = claims.get("version", Integer.class);
        return new Session(UUID.fromString(claims.getSubject()), version == null ? 0 : version,
                Boolean.TRUE.equals(claims.get("admin", Boolean.class)));
    }
}
