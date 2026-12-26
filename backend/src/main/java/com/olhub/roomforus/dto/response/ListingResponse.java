package com.olhub.roomforus.dto.response;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record ListingResponse(
        UUID id, UUID ownerId,
        String title,
        String description,
        String provinceCity,
        String wardCommune,
        String streetAddress,
        Double latitude,
        Double longitude,
        BigDecimal monthlyRent,
        BigDecimal areaM2,
        Integer maxOccupants,
        boolean roommateWanted,
        Integer availableSpots,
        Boolean furnished,
        Boolean petsAllowed,
        String status, Instant createdAt, Instant updatedAt, List<Photo> photos, Boolean ownerVerified) {

    public record Photo(String imageUrl, int sortOrder) {
    }
}
