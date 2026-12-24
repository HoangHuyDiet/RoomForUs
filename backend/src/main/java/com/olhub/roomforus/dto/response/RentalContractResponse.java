package com.olhub.roomforus.dto.response;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record RentalContractResponse(UUID id, UUID listingId, UUID tenantId, String tenantName,
        String tenantEmail, LocalDate startsOn, BigDecimal monthlyRent, String status, Instant endedAt) {
}
