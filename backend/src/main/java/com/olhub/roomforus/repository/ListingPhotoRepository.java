package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.ListingPhoto;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ListingPhotoRepository extends JpaRepository<ListingPhoto, UUID> {

    Optional<ListingPhoto> findFirstByListingIdOrderBySortOrderAsc(UUID listingId);

    List<ListingPhoto> findByListingIdInOrderBySortOrderAsc(List<UUID> listingIds);

    @Modifying
    @Query("delete from ListingPhoto photo where photo.listingId = :listingId")
    void removeForListing(@Param("listingId") UUID listingId);
}
