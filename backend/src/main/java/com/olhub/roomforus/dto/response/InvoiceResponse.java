package com.olhub.roomforus.dto.response;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record InvoiceResponse(
        UUID id,
        UUID contractId,
        UUID listingId,
        String listingTitle,
        UUID tenantId,
        String tenantName,
        String ownerName,
        String ownerPhone,
        String billingMonth,
        BigDecimal roomRent,
        int electricStart,
        int electricEnd,
        int electricUsage,
        BigDecimal electricUnitPrice,
        BigDecimal electricAmount,
        int waterStart,
        int waterEnd,
        int waterUsage,
        BigDecimal waterUnitPrice,
        BigDecimal waterAmount,
        BigDecimal totalAmount,
        LocalDate dueDate,
        String note,
        String status,
        String paymentQrUrl,
        Instant paymentReportedAt,
        Instant paymentRejectedAt,
        String paymentFeedback,
        Instant paidAt,
        Instant createdAt) {}
