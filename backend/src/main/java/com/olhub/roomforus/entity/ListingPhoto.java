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
@Table(name = "listing_photos", uniqueConstraints = @UniqueConstraint(columnNames = {"listing_id", "sort_order"}))
public class ListingPhoto extends AuditEntity {

    @Column(nullable = false)
    private UUID listingId;

    @Column(nullable = false, columnDefinition = "text")
    private String imageUrl;

    @Column(nullable = false)
    private int sortOrder;
}
