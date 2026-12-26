package com.olhub.roomforus.dto.response;

import java.math.BigDecimal;
import java.util.UUID;

public record SavedListingResponse(
        UUID id,
        String title,
        String provinceCity,
        String wardCommune,
        BigDecimal monthlyRent,
        BigDecimal areaM2,
        int maxOccupants,
        boolean roommateWanted,
        Integer availableSpots,
        String photoUrl) {
}
