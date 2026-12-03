package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.ListingPhoto;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ListingPhotoRepository extends JpaRepository<ListingPhoto, UUID> {

    List<ListingPhoto> findByListingIdInOrderBySortOrderAsc(Collection<UUID> listingIds);

    List<ListingPhoto> findByListingIdOrderBySortOrderAsc(UUID listingId);
}
