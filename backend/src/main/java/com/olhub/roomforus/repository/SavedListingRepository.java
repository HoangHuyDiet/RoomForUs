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

    @Query("select saved.listingId from SavedListing saved where saved.userId = :userId "
            + "order by saved.createdAt desc, saved.id desc")
    List<UUID> findListingIdsByUserIdOrderByCreatedAtDesc(@Param("userId") UUID userId);

    void deleteByUserIdAndListingId(UUID userId, UUID listingId);

    @Modifying
    @Query(value = "INSERT INTO saved_listings (id, user_id, listing_id, created_at, updated_at, created_by, updated_by) "
            + "VALUES (:id, :userId, :listingId, clock_timestamp(), clock_timestamp(), :userId, :userId) "
            + "ON CONFLICT (user_id, listing_id) DO NOTHING", nativeQuery = true)
    void saveIfAbsent(
            @Param("id") UUID id,
            @Param("userId") UUID userId,
            @Param("listingId") UUID listingId);
}
