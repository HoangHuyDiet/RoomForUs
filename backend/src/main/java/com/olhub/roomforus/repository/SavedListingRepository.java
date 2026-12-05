package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.SavedListing;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SavedListingRepository extends JpaRepository<SavedListing, UUID> {

    List<SavedListing> findAllByUserIdOrderByCreatedAtDesc(UUID userId);

    void deleteByUserIdAndListingId(UUID userId, UUID listingId);

    @Modifying
    @Query(value = "INSERT INTO saved_listings (id, user_id, listing_id, created_at, updated_at, created_by, updated_by) "
            + "VALUES (:id, :userId, :listingId, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, :userId, :userId) "
            + "ON CONFLICT (user_id, listing_id) DO NOTHING", nativeQuery = true)
    void saveIfAbsent(
            @Param("id") UUID id,
            @Param("userId") UUID userId,
            @Param("listingId") UUID listingId);
}
