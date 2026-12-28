package com.olhub.roomforus.dto.response;

import java.util.UUID;

public record ViewingChatWsEvent(
        String type,
        UUID viewingRequestId,
        ViewingChatMessageResponse message,
        Boolean ownerPhoneShared,
        String ownerPhone) {

    public static ViewingChatWsEvent messageEvent(ViewingChatMessageResponse message) {
        return new ViewingChatWsEvent("MESSAGE", message.viewingRequestId(), message, null, null);
    }

    public static ViewingChatWsEvent contactSharingEvent(
            UUID viewingRequestId, boolean ownerPhoneShared, String ownerPhone) {
        return new ViewingChatWsEvent(
                "CONTACT_SHARING", viewingRequestId, null, ownerPhoneShared, ownerPhoneShared ? ownerPhone : null);
    }
}
