package com.olhub.roomforus.dto.response;

import java.time.Instant;
import java.util.UUID;

public record ViewingRequestResponse(
    UUID id,
    UUID listingId,
    UUID requesterId,
    Instant preferredAt,
    int occupantCount,
    boolean hasPets,
    String note,
    String status,
    Instant createdAt,
    Instant updatedAt,
    String listingTitle,
    String listingStatus,
    String requesterName
) {}
