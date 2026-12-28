package com.olhub.roomforus.dto.response;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record PaymentTransactionResponse(
        UUID id,
        UUID payerId,
        String payerName,
        UUID recipientId,
        String recipientName,
        String recipientPhone,
        UUID contractId,
        UUID invoiceId,
        UUID listingId,
        String listingTitle,
        String type,
        BigDecimal amount,
        String description,
        String status,
        String provider,
        String paymentQrUrl,
        String idempotencyKey,
        String providerRef,
        String failureReason,
        Instant completedAt,
        Instant createdAt) {}
