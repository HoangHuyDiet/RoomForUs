package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.RentalContract;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface RentalContractRepository extends JpaRepository<RentalContract, UUID> {
    List<RentalContract> findByListingIdOrderByCreatedAtDescIdDesc(UUID listingId);
    List<RentalContract> findByTenantIdOrderByCreatedAtDescIdDesc(UUID tenantId);
    Optional<RentalContract> findByIdAndListingId(UUID id, UUID listingId);
    boolean existsByListingIdAndEndedAtIsNull(UUID listingId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from RentalContract c where c.id = :id")
    Optional<RentalContract> lockById(@Param("id") UUID id);
}
