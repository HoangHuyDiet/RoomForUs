package com.olhub.roomforus.service.chat;

import com.olhub.roomforus.dto.response.ViewingChatMessageResponse;
import com.olhub.roomforus.dto.response.ViewingChatResponse;
import java.util.UUID;

public interface ViewingChatService {
    ViewingChatResponse getChat(UUID actorId, UUID viewingRequestId);

    ViewingChatMessageResponse sendMessage(UUID actorId, UUID viewingRequestId, String content);

    ViewingChatResponse updateContactSharing(UUID ownerId, UUID viewingRequestId, boolean shared);

    void assertCanAccess(UUID actorId, UUID viewingRequestId);
}
