package com.olhub.roomforus.dto.response;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record PaymentTransactionResponse(
        UUID id,
        UUID payerId,
        UUID recipientId,
        UUID contractId,
        UUID invoiceId,
        UUID listingId,
        String listingTitle,
        String type,
        BigDecimal amount,
        String description,
        String status,
        String provider,
        String idempotencyKey,
        String providerRef,
        String paymentUrl,
        String vnpTransactionNo,
        String vnpResponseCode,
        String failureReason,
        Instant completedAt,
        Instant createdAt,
        boolean simulationEnabled) {}
