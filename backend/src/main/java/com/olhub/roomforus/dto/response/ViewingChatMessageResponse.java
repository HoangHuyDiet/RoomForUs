package com.olhub.roomforus.dto.response;

import java.time.Instant;
import java.util.UUID;

public record ViewingChatMessageResponse(
        UUID id,
        UUID viewingRequestId,
        UUID senderId,
        String senderName,
        String content,
        Instant createdAt) {}
