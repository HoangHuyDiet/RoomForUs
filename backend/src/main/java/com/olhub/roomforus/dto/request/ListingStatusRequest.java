package com.olhub.roomforus.dto.request;

import jakarta.validation.constraints.NotNull;

public record ListingStatusRequest(@NotNull Status status) {
    public enum Status {
        PUBLISHED, CLOSED
    }
}
