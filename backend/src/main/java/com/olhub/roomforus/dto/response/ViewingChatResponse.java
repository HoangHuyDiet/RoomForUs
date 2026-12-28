package com.olhub.roomforus.dto.response;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record ViewingChatResponse(
        UUID viewingRequestId,
        UUID listingId,
        String listingTitle,
        Instant preferredAt,
        UUID currentUserId,
        boolean owner,
        String otherPartyName,
        boolean ownerPhoneShared,
        String ownerPhone,
        List<ViewingChatMessageResponse> messages) {}
