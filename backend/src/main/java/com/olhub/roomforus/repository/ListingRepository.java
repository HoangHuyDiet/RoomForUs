package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.Listing;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ListingRepository extends JpaRepository<Listing, UUID> {

    Page<Listing> findByOwnerId(UUID ownerId, Pageable pageable);

    boolean existsByIdAndStatus(UUID id, Listing.Status status);

    Optional<Listing> findByIdAndStatus(UUID id, Listing.Status status);

    List<Listing> findByIdInAndStatus(List<UUID> ids, Listing.Status status);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select listing from Listing listing where listing.id = :id")
    Optional<Listing> lockById(@Param("id") UUID id);
}
