package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.PaymentTransaction;
import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PaymentTransactionRepository extends JpaRepository<PaymentTransaction, UUID> {

    interface CallbackTarget {
        UUID getContractId();
        UUID getInvoiceId();
    }

    interface SimulationTarget {
        UUID getPayerId();
        String getProviderRef();
        BigDecimal getAmount();
    }

    Optional<PaymentTransaction> findByPayerIdAndIdempotencyKey(UUID payerId, String idempotencyKey);

    @Query("select p.contractId as contractId, p.invoiceId as invoiceId "
            + "from PaymentTransaction p where p.providerRef = :providerRef")
    Optional<CallbackTarget> findCallbackTargetByProviderRef(@Param("providerRef") String providerRef);

    @Query("select p.payerId as payerId, p.providerRef as providerRef, p.amount as amount "
            + "from PaymentTransaction p where p.id = :id")
    Optional<SimulationTarget> findSimulationTargetById(@Param("id") UUID id);

    boolean existsByContractIdAndTypeAndStatus(
            UUID contractId, PaymentTransaction.Type type, PaymentTransaction.Status status);

    boolean existsByInvoiceIdAndStatus(UUID invoiceId, PaymentTransaction.Status status);

    long countByContractIdAndTypeAndStatus(
            UUID contractId, PaymentTransaction.Type type, PaymentTransaction.Status status);

    List<PaymentTransaction> findByPayerIdOrRecipientIdOrderByCreatedAtDescIdDesc(UUID payerId, UUID recipientId);

    List<PaymentTransaction> findByContractIdOrderByCreatedAtDescIdDesc(UUID contractId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from PaymentTransaction p where p.providerRef = :providerRef")
    Optional<PaymentTransaction> lockByProviderRef(@Param("providerRef") String providerRef);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from PaymentTransaction p where p.id = :id")
    Optional<PaymentTransaction> lockById(@Param("id") UUID id);
}
