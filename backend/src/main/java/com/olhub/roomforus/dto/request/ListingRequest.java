package com.olhub.roomforus.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;

public record ListingRequest(
        @NotBlank @Size(max = 200) String title,
        @NotBlank String description,
        @NotBlank @Size(max = 120) String provinceCity,
        @NotBlank @Size(max = 120) String wardCommune,
        @NotBlank @Size(max = 255) String streetAddress,
        Double latitude,
        Double longitude,
        Boolean clearLocation,
        @NotNull @Positive @Digits(integer = 14, fraction = 0) BigDecimal monthlyRent,
        @NotNull @Positive @Digits(integer = 8, fraction = 2) BigDecimal areaM2,
        @NotNull @Positive Integer maxOccupants,
        Boolean roommateWanted,
        @Positive Integer availableSpots,
        @NotNull Boolean furnished,
        @NotNull Boolean petsAllowed,
        @NotNull List<@NotNull @Valid Photo> photos) {

    public record Photo(
            @NotBlank @Pattern(regexp = "https?://[^/\\s]+[^\\s]*") String imageUrl,
            @NotNull @PositiveOrZero Integer sortOrder) {
    }
}
