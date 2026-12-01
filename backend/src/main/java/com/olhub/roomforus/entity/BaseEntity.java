package com.olhub.roomforus.entity;

import jakarta.persistence.Id;
import jakarta.persistence.MappedSuperclass;
import jakarta.persistence.PrePersist;
import java.security.SecureRandom;
import java.util.UUID;
import lombok.Getter;

@Getter
@MappedSuperclass
public abstract class BaseEntity {

    private static final SecureRandom RANDOM = new SecureRandom();

    @Id
    private UUID id;

    @PrePersist
    protected void assignId() {
        if (id == null) {
            long timestamp = System.currentTimeMillis() & 0xFFFFFFFFFFFFL;
            long mostSignificant = (timestamp << 16) | 0x7000L | RANDOM.nextInt(0x1000);
            long leastSignificant = (RANDOM.nextLong() & 0x3FFFFFFFFFFFFFFFL) | Long.MIN_VALUE;
            id = new UUID(mostSignificant, leastSignificant);
        }
    }
}
