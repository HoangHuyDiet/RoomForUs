package com.olhub.roomforus.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "viewing_requests")
public class ViewingRequest extends AuditEntity {

    @Column(nullable = false)
    private UUID listingId;

    @Column(nullable = false)
    private UUID requesterId;

    @Column(nullable = false)
    private Instant preferredAt;

    @Column(nullable = false)
    private int occupantCount;

    @Column(nullable = false)
    private boolean hasPets;

    @Column(columnDefinition = "text")
    private String note;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Status status = Status.PENDING;

    @Column(nullable = false)
    private boolean ownerPhoneShared = false;

    public enum Status {
        PENDING, ACCEPTED, REJECTED, CANCELLED
    }
}
