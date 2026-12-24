package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.RentalContract;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RentalContractRepository extends JpaRepository<RentalContract, UUID> {
    List<RentalContract> findByListingIdOrderByCreatedAtDescIdDesc(UUID listingId);
    Optional<RentalContract> findByIdAndListingId(UUID id, UUID listingId);
    boolean existsByListingIdAndEndedAtIsNull(UUID listingId);
}
