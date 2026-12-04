package com.olhub.roomforus.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import io.jsonwebtoken.security.SignatureException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class JwtServiceTest {

    private static final String TEST_KEY = "unit-test-key-for-roomforus-only-32-bytes";
    private final JwtService tokens = new JwtService(TEST_KEY);

    @Test
    void parsesTokenIssuedWithUserId() {
        UUID id = UUID.randomUUID();
        assertThat(tokens.getUserId(tokens.issueToken(id))).isEqualTo(id);
    }

    @Test
    void rejectsTokenSignedWithOtherKey() {
        JwtService other = new JwtService("different-key-for-this-unit-test-32-bytes");

        assertThatThrownBy(() -> tokens.getUserId(other.issueToken(UUID.randomUUID())))
                .isInstanceOf(SignatureException.class);
    }

    @Test
    void rejectsExpiredToken() {
        String token = Jwts.builder()
                .subject(UUID.randomUUID().toString())
                .expiration(Date.from(Instant.now().minusSeconds(60)))
                .signWith(Keys.hmacShaKeyFor(TEST_KEY.getBytes(StandardCharsets.UTF_8)))
                .compact();

        assertThatThrownBy(() -> tokens.getUserId(token)).isInstanceOf(ExpiredJwtException.class);
    }
}
