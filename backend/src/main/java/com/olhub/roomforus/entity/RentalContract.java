package com.olhub.roomforus.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "rental_contracts")
public class RentalContract extends AuditEntity {
    @Column(nullable = false)
    private UUID listingId;
    @Column(nullable = false)
    private UUID tenantId;
    @Column(nullable = false)
    private LocalDate startsOn;
    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal monthlyRent;
    private Instant endedAt;
}
