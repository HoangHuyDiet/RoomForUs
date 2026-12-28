package com.olhub.roomforus.controller;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.SendChatMessageRequest;
import com.olhub.roomforus.dto.request.UpdateContactSharingRequest;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.dto.response.ViewingChatMessageResponse;
import com.olhub.roomforus.dto.response.ViewingChatResponse;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.service.chat.ViewingChatService;
import com.olhub.roomforus.service.message.MessageService;
import com.olhub.roomforus.utils.SecurityUtils;
import jakarta.validation.Valid;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Slf4j
@RestController
@RequestMapping("/api/v1/viewing-requests/{requestId}")
@RequiredArgsConstructor
public class ViewingChatController {

    private final ViewingChatService chatService;
    private final MessageService messages;

    @GetMapping("/chat")
    public ResponseGeneral<ViewingChatResponse> getChat(@PathVariable UUID requestId, Locale locale) {
        log.info("(getChat) request: {}", requestId);
        var data = chatService.getChat(currentUser(), requestId);
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.CHAT_LOADED, locale), data);
    }

    @PostMapping("/messages")
    @ResponseStatus(HttpStatus.CREATED)
    public ResponseGeneral<ViewingChatMessageResponse> sendMessage(
            @PathVariable UUID requestId,
            @Valid @RequestBody SendChatMessageRequest input,
            Locale locale) {
        log.info("(sendMessage) request: {}", requestId);
        var data = chatService.sendMessage(currentUser(), requestId, input.content());
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.CHAT_MESSAGE_SENT, locale), data);
    }

    @PatchMapping("/contact-sharing")
    public ResponseGeneral<ViewingChatResponse> updateContactSharing(
            @PathVariable UUID requestId,
            @Valid @RequestBody UpdateContactSharingRequest input,
            Locale locale) {
        log.info("(updateContactSharing) request: {}, shared: {}", requestId, input.shared());
        var data = chatService.updateContactSharing(currentUser(), requestId, input.shared());
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.CHAT_CONTACT_UPDATED, locale), data);
    }

    private UUID currentUser() {
        return SecurityUtils.getCurrentUserId()
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
    }
}
