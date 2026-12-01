package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.SavedListing;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SavedListingRepository extends JpaRepository<SavedListing, UUID> {
}
