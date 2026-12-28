package com.olhub.roomforus.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "payment_transactions")
public class PaymentTransaction extends AuditEntity {

    public enum Type {
        DEPOSIT, INVOICE
    }

    public enum Status {
        PENDING, SUCCEEDED, FAILED
    }

    @Column(nullable = false)
    private UUID payerId;

    @Column(nullable = false)
    private UUID recipientId;

    @Column(nullable = false)
    private UUID contractId;

    private UUID invoiceId;

    @Column(nullable = false)
    private UUID listingId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Type type;

    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal amount;

    @Column(nullable = false, length = 255)
    private String description;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Status status = Status.PENDING;

    @Column(nullable = false, length = 32)
    private String provider = "VNPAY_SANDBOX";

    @Column(nullable = false, length = 100)
    private String idempotencyKey;

    @Column(nullable = false, length = 64, unique = true)
    private String providerRef;

    @Column(nullable = false, columnDefinition = "text")
    private String paymentUrl;

    @Column(length = 64)
    private String vnpTransactionNo;

    @Column(length = 16)
    private String vnpResponseCode;

    @Column(length = 255)
    private String failureReason;

    private Instant completedAt;
}
