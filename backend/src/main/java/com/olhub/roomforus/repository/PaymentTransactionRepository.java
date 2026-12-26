package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.PaymentTransaction;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PaymentTransactionRepository extends JpaRepository<PaymentTransaction, UUID> {

    Optional<PaymentTransaction> findByPayerIdAndIdempotencyKey(UUID payerId, String idempotencyKey);

    boolean existsByContractIdAndTypeAndStatus(
            UUID contractId, PaymentTransaction.Type type, PaymentTransaction.Status status);

    boolean existsByInvoiceIdAndStatus(UUID invoiceId, PaymentTransaction.Status status);

    List<PaymentTransaction> findByPayerIdOrRecipientIdOrderByCreatedAtDescIdDesc(UUID payerId, UUID recipientId);

    List<PaymentTransaction> findByContractIdOrderByCreatedAtDescIdDesc(UUID contractId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from PaymentTransaction p where p.providerRef = :providerRef")
    Optional<PaymentTransaction> lockByProviderRef(@Param("providerRef") String providerRef);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from PaymentTransaction p where p.id = :id")
    Optional<PaymentTransaction> lockById(@Param("id") UUID id);
}
