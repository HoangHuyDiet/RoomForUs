package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.ViewingRequest;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ViewingRequestRepository extends JpaRepository<ViewingRequest, UUID> {
    boolean existsByListingIdAndRequesterIdAndPreferredAtAndStatus(
            UUID listingId, UUID requesterId, Instant preferredAt, ViewingRequest.Status status);

    Page<ViewingRequest> findByRequesterId(UUID requesterId, Pageable pageable);

    Page<ViewingRequest> findByListingId(UUID listingId, Pageable pageable);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select request from ViewingRequest request where request.id = :id")
    Optional<ViewingRequest> lockById(@Param("id") UUID id);
}
