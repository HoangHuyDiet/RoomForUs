package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.ListingPhoto;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ListingPhotoRepository extends JpaRepository<ListingPhoto, UUID> {

    java.util.Optional<ListingPhoto> findFirstByListingIdOrderBySortOrderAsc(UUID listingId);
}
