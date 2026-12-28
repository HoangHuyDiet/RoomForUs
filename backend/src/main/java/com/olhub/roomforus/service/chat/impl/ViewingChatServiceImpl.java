package com.olhub.roomforus.service.chat.impl;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.response.ViewingChatMessageResponse;
import com.olhub.roomforus.dto.response.ViewingChatResponse;
import com.olhub.roomforus.dto.response.ViewingChatWsEvent;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.entity.ViewingMessage;
import com.olhub.roomforus.entity.ViewingRequest;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.repository.ViewingMessageRepository;
import com.olhub.roomforus.repository.ViewingRequestRepository;
import com.olhub.roomforus.service.chat.ViewingChatService;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class ViewingChatServiceImpl implements ViewingChatService {

    private final ViewingRequestRepository viewingRequests;
    private final ViewingMessageRepository messages;
    private final ListingRepository listings;
    private final UserRepository users;
    private final ApplicationEventPublisher events;

    @Override
    @Transactional(readOnly = true)
    public ViewingChatResponse getChat(UUID actorId, UUID viewingRequestId) {
        AccessContext context = loadAndAuthorize(actorId, viewingRequestId, false);
        return buildChatResponse(context, actorId);
    }

    @Override
    @Transactional
    public ViewingChatMessageResponse sendMessage(UUID actorId, UUID viewingRequestId, String rawContent) {
        String content = rawContent == null ? "" : rawContent.strip();
        if (content.isEmpty() || content.length() > 1000) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        AccessContext context = loadAndAuthorize(actorId, viewingRequestId, false);
        ViewingMessage message = new ViewingMessage();
        message.setViewingRequestId(context.request().getId());
        message.setSenderId(actorId);
        message.setContent(content);
        ViewingMessage saved = messages.saveAndFlush(message);

        User sender = users.findById(actorId).orElse(null);
        ViewingChatMessageResponse response = new ViewingChatMessageResponse(
                saved.getId(),
                saved.getViewingRequestId(),
                saved.getSenderId(),
                sender != null ? sender.getFullName() : null,
                saved.getContent(),
                saved.getCreatedAt()
        );
        events.publishEvent(ViewingChatWsEvent.messageEvent(response));
        log.info("(sendMessage) request: {}, sender: {}", viewingRequestId, actorId);
        return response;
    }

    @Override
    @Transactional
    public ViewingChatResponse updateContactSharing(UUID ownerId, UUID viewingRequestId, boolean shared) {
        AccessContext context = loadAndAuthorize(ownerId, viewingRequestId, true);
        if (!context.isOwner()) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.CHAT_FORBIDDEN);
        }
        User owner = users.findById(ownerId).orElse(null);
        String ownerPhone = owner != null ? owner.getPhone() : null;
        if (shared && (ownerPhone == null || ownerPhone.isBlank())) {
            throw new BusinessException(ErrorCode.CHAT_OWNER_PHONE_MISSING);
        }

        context.request().setOwnerPhoneShared(shared);
        viewingRequests.flush();

        events.publishEvent(ViewingChatWsEvent.contactSharingEvent(viewingRequestId, shared, ownerPhone));
        log.info("(updateContactSharing) request: {}, shared: {}", viewingRequestId, shared);
        return buildChatResponse(context, ownerId);
    }

    @Override
    @Transactional(readOnly = true)
    public void assertCanAccess(UUID actorId, UUID viewingRequestId) {
        loadAndAuthorize(actorId, viewingRequestId, false);
    }

    private AccessContext loadAndAuthorize(UUID actorId, UUID viewingRequestId, boolean lockRequest) {
        ViewingRequest request = (lockRequest
                ? viewingRequests.lockById(viewingRequestId)
                : viewingRequests.findById(viewingRequestId))
                .orElseThrow(() -> new BusinessException(ErrorCode.VIEWING_REQUEST_NOT_FOUND));
        Listing listing = listings.findById(request.getListingId())
                .orElseThrow(() -> new BusinessException(ErrorCode.LISTING_NOT_FOUND));

        boolean isOwner = listing.getOwnerId().equals(actorId);
        boolean isRequester = request.getRequesterId().equals(actorId);
        if (!isOwner && !isRequester) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.CHAT_FORBIDDEN);
        }
        if (request.getStatus() != ViewingRequest.Status.ACCEPTED) {
            throw new BusinessException(ErrorCode.CHAT_NOT_ACCEPTED);
        }
        return new AccessContext(request, listing, isOwner);
    }

    private ViewingChatResponse buildChatResponse(AccessContext context, UUID actorId) {
        ViewingRequest request = context.request();
        Listing listing = context.listing();
        List<ViewingMessage> rawMessages =
                messages.findByViewingRequestIdOrderByCreatedAtAscIdAsc(request.getId());

        UUID ownerId = listing.getOwnerId();
        UUID requesterId = request.getRequesterId();
        Map<UUID, User> participants = users.findAllById(List.of(ownerId, requesterId)).stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));
        User owner = participants.get(ownerId);
        User requester = participants.get(requesterId);

        String otherPartyName = context.isOwner()
                ? (requester != null ? requester.getFullName() : null)
                : (owner != null ? owner.getFullName() : null);

        String exposedPhone = request.isOwnerPhoneShared() && owner != null ? owner.getPhone() : null;

        List<ViewingChatMessageResponse> messageResponses = rawMessages.stream()
                .map(m -> {
                    User sender = participants.get(m.getSenderId());
                    return new ViewingChatMessageResponse(
                            m.getId(),
                            m.getViewingRequestId(),
                            m.getSenderId(),
                            sender != null ? sender.getFullName() : null,
                            m.getContent(),
                            m.getCreatedAt()
                    );
                })
                .toList();

        return new ViewingChatResponse(
                request.getId(),
                listing.getId(),
                listing.getTitle(),
                request.getPreferredAt(),
                actorId,
                context.isOwner(),
                otherPartyName,
                request.isOwnerPhoneShared(),
                exposedPhone,
                messageResponses
        );
    }

    private record AccessContext(ViewingRequest request, Listing listing, boolean isOwner) {}
}
