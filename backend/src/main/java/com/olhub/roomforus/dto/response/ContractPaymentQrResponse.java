package com.olhub.roomforus.dto.response;

import java.math.BigDecimal;
import java.util.UUID;

public record ContractPaymentQrResponse(
        UUID contractId,
        UUID listingId,
        String listingTitle,
        BigDecimal monthlyRent,
        UUID ownerId,
        String ownerName,
        String ownerPhone,
        String ownerPaymentQrUrl) {}
