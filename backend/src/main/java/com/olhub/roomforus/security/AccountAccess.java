package com.olhub.roomforus.security;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AccountAccess {
    private final JdbcClient db;

    public boolean active(JwtService.Session session) {
        return db.sql("""
                SELECT EXISTS(SELECT 1 FROM users WHERE id=? AND NOT locked AND session_version=?
                              AND (NOT ? OR role='ADMIN'))
                """).params(session.id(), session.version(), session.admin()).query(Boolean.class).single();
    }
}
