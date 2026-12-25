package com.olhub.roomforus.dto;

import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;

public final class Feedback {
    private Feedback() {}

    public record Rental(UUID id, UUID listingId, String title, LocalDate startsOn, boolean active, boolean reviewed) {}
    public record Rate(@NotNull @Digits(integer = 1, fraction = 0) @Min(1) @Max(5) BigDecimal roomRating,
                       @NotNull @Digits(integer = 1, fraction = 0) @Min(1) @Max(5) BigDecimal ownerRating,
                       @NotNull @Size(max = 1000) String comment) {}
    public record Review(int roomRating, int ownerRating, String comment, OffsetDateTime createdAt) {}
    public record NewIncident(@NotBlank @Size(max = 1000) String description) {}
    public record Incident(UUID id, String description, String status, OffsetDateTime createdAt) {}
    public record NewReport(@NotNull @Pattern(regexp = "SCAM|WRONG_INFO|UNAVAILABLE|DUPLICATE|OTHER") String reason,
                            @NotNull @Size(max = 1000) String description) {}
    public record Report(UUID id, UUID listingId, String title, String address, String reason,
                         String description, OffsetDateTime createdAt) {}
    public record ChangeStatus(@NotBlank String status) {}
    public record Receipt(UUID id, String status) {}
}
