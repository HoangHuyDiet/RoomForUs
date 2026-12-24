package com.olhub.roomforus.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "listings")
public class Listing extends AuditEntity {

    @Column(nullable = false)
    private UUID ownerId;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(nullable = false, columnDefinition = "text")
    private String description;

    @Column(nullable = false, length = 120)
    private String provinceCity;

    @Column(nullable = false, length = 120)
    private String wardCommune;

    @Column(nullable = false, length = 255)
    private String streetAddress;

    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal monthlyRent;

    @Column(name = "area_m2", nullable = false, precision = 10, scale = 2)
    private BigDecimal areaM2;

    @Column(nullable = false)
    private int maxOccupants;

    @Enumerated(EnumType.STRING)
    @Column(name = "listing_type", nullable = false, length = 16)
    private Type listingType = Type.RENT;

    @Column(name = "available_slots", nullable = false)
    private int availableSlots;

    public enum Type {
        RENT, ROOMMATE
    }

    @Column(nullable = false)
    private boolean furnished;

    @Column(nullable = false)
    private boolean petsAllowed;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Status status = Status.DRAFT;

    public enum Status {
        DRAFT, PUBLISHED, CLOSED
    }
}
