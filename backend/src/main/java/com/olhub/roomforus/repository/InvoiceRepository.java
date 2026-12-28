package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.Invoice;
import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface InvoiceRepository extends JpaRepository<Invoice, UUID> {
    boolean existsByContractIdAndBillingMonth(UUID contractId, String billingMonth);

    List<Invoice> findByContractIdOrderByBillingMonthDescCreatedAtDesc(UUID contractId);

    List<Invoice> findByContractIdInOrderByBillingMonthDescCreatedAtDesc(Collection<UUID> contractIds);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from Invoice i where i.id = :id")
    Optional<Invoice> lockById(@Param("id") UUID id);

    @Query("select i.contractId from Invoice i where i.id = :id")
    Optional<UUID> findContractIdById(@Param("id") UUID id);
}
