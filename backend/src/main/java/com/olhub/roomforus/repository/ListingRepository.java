package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.Listing;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ListingRepository extends JpaRepository<Listing, UUID> {

    boolean existsByIdAndStatus(UUID id, Listing.Status status);
}
