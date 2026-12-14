package com.olhub.roomforus.dto.request;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;

public record ViewingRequestRequest(
    @NotNull Instant preferredAt,
    @Min(1) int occupantCount,
    boolean hasPets,
    @Size(max = 1000) String note
) {}
