package com.olhub.roomforus.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "users")
public class User extends AuditEntity {

    // Managed by the admin service, never bound from registration or profile updates.
    @Column(insertable = false, updatable = false)
    private boolean locked;

    @Column(insertable = false, updatable = false)
    private int sessionVersion;

    public enum VerificationStatus { PENDING, VERIFIED, REJECTED }

    @Enumerated(EnumType.STRING)
    @Column(length = 16)
    private VerificationStatus verificationStatus;

    @Column(length = 500)
    private String verificationNote;

    @Column(nullable = false, length = 150)
    private String fullName;

    @Column(nullable = false, length = 254, unique = true)
    private String email;

    @Column(nullable = false, length = 255)
    private String passwordHash;

    @Column(length = 16)
    private String phone;

    private UUID paymentQrId;
}
