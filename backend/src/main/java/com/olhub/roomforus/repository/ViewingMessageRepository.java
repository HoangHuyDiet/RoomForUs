package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.ViewingMessage;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ViewingMessageRepository extends JpaRepository<ViewingMessage, UUID> {
    List<ViewingMessage> findByViewingRequestIdOrderByCreatedAtAscIdAsc(UUID viewingRequestId);
}
