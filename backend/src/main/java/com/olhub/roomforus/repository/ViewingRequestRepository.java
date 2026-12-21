package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.ViewingRequest;
import java.time.Instant;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ViewingRequestRepository extends JpaRepository<ViewingRequest, UUID> {
    boolean existsByListingIdAndRequesterIdAndPreferredAtAndStatus(
            UUID listingId, UUID requesterId, Instant preferredAt, ViewingRequest.Status status);
}
