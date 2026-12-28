package com.olhub.roomforus.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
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
@Table(name = "invoices")
public class Invoice extends AuditEntity {

    public enum Status {
        UNPAID, PENDING_CONFIRMATION, PAID, NOT_RECEIVED
    }

    @Column(nullable = false)
    private UUID contractId;

    @Column(nullable = false, length = 7)
    private String billingMonth;

    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal roomRent;

    @Column(nullable = false)
    private int electricStart;

    @Column(nullable = false)
    private int electricEnd;

    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal electricUnitPrice;

    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal electricAmount;

    @Column(nullable = false)
    private int waterStart;

    @Column(nullable = false)
    private int waterEnd;

    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal waterUnitPrice;

    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal waterAmount;

    @Column(nullable = false, precision = 14, scale = 0)
    private BigDecimal totalAmount;

    private LocalDate dueDate;

    @Column(columnDefinition = "text")
    private String note;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    private Status status = Status.UNPAID;

    private UUID paymentQrId;

    private Instant paymentReportedAt;

    private Instant paymentRejectedAt;

    @Column(length = 500)
    private String paymentFeedback;

    private Instant paidAt;
}
