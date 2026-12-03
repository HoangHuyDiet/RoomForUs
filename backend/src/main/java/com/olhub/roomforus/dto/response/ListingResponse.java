package com.olhub.roomforus.dto.response;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public record ListingResponse(
        UUID id,
        String title,
        String description,
        String provinceCity,
        String wardCommune,
        String streetAddress,
        BigDecimal monthlyRent,
        BigDecimal areaM2,
        int maxOccupants,
        boolean furnished,
        boolean petsAllowed,
        List<String> photoUrls) {}
