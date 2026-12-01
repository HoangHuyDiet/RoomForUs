package com.olhub.roomforus.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "saved_listings", uniqueConstraints = @UniqueConstraint(columnNames = {"user_id", "listing_id"}))
public class SavedListing extends AuditEntity {

    @Column(nullable = false)
    private UUID userId;

    @Column(nullable = false)
    private UUID listingId;
}
