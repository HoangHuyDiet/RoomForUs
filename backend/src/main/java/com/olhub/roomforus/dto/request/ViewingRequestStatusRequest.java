package com.olhub.roomforus.dto.request;

import jakarta.validation.constraints.NotNull;

public record ViewingRequestStatusRequest(@NotNull Status status) {
    public enum Status {
        ACCEPTED, REJECTED, CANCELLED
    }
}
