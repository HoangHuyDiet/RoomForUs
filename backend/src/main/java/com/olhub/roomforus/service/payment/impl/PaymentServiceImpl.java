package com.olhub.roomforus.service.payment.impl;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.CreatePaymentRequest;
import com.olhub.roomforus.dto.response.ContractPaymentQrResponse;
import com.olhub.roomforus.dto.response.InvoiceResponse;
import com.olhub.roomforus.dto.response.PaymentTransactionResponse;
import com.olhub.roomforus.entity.Invoice;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.PaymentTransaction;
import com.olhub.roomforus.entity.RentalContract;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.InvoiceRepository;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.PaymentTransactionRepository;
import com.olhub.roomforus.repository.RentalContractRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.service.invoice.impl.InvoiceServiceImpl;
import com.olhub.roomforus.service.payment.PaymentQrService;
import com.olhub.roomforus.service.payment.PaymentService;
import java.math.BigDecimal;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class PaymentServiceImpl implements PaymentService {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String DEFAULT_NOT_RECEIVED_NOTE =
            "Chủ phòng chưa nhận được tiền. Vui lòng liên hệ chủ phòng để kiểm tra lại.";

    private final PaymentTransactionRepository payments;
    private final RentalContractRepository contracts;
    private final InvoiceRepository invoices;
    private final ListingRepository listings;
    private final UserRepository users;
    private final PaymentQrService paymentQrs;
    private final InvoiceServiceImpl invoiceMapper;

    @Override
    @Transactional(readOnly = true)
    public ContractPaymentQrResponse getContractQrInfo(UUID actorId, UUID contractId) {
        RentalContract contract = contracts.findById(contractId)
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_NOT_FOUND));
        Listing listing = listings.findById(contract.getListingId())
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_NOT_FOUND));
        if (!contract.getTenantId().equals(actorId) && !listing.getOwnerId().equals(actorId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.PAYMENT_FORBIDDEN);
        }
        User owner = users.findById(listing.getOwnerId()).orElse(null);
        return new ContractPaymentQrResponse(
                contract.getId(),
                listing.getId(),
                listing.getTitle(),
                contract.getMonthlyRent(),
                listing.getOwnerId(),
                owner != null ? owner.getFullName() : null,
                owner != null ? owner.getPhone() : null,
                paymentQrs.publicUrl(owner != null ? owner.getPaymentQrId() : null));
    }

    @Override
    @Transactional
    public CreateResult create(UUID payerId, CreatePaymentRequest input) {
        log.info("(create) payer: {}, contract: {}, type: {}, key: {}",
                payerId, input.contractId(), input.type(), input.idempotencyKey());

        // Canonical lock order across all payment paths: contracts -> invoices -> payments.
        RentalContract contract = contracts.lockById(input.contractId())
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_NOT_FOUND));
        Listing listing = listings.findById(contract.getListingId())
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_NOT_FOUND));

        if (!contract.getTenantId().equals(payerId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.PAYMENT_FORBIDDEN);
        }

        User owner = users.findById(listing.getOwnerId()).orElse(null);
        User tenant = users.findById(payerId).orElse(null);

        Invoice invoice = null;
        BigDecimal resolvedAmount;
        UUID qrId;
        if (input.type() == PaymentTransaction.Type.INVOICE) {
            if (input.invoiceId() == null) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, MessageKeyConstant.PAYMENT_INVOICE_REQUIRED);
            }
            invoice = invoices.lockById(input.invoiceId())
                    .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));
            if (!invoice.getContractId().equals(contract.getId())) {
                throw new BusinessException(ErrorCode.INVOICE_NOT_FOUND);
            }
            resolvedAmount = invoice.getTotalAmount();
            if (input.amount() != null && input.amount().compareTo(resolvedAmount) != 0) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, MessageKeyConstant.PAYMENT_AMOUNT_MISMATCH);
            }
            qrId = invoice.getPaymentQrId() != null
                    ? invoice.getPaymentQrId()
                    : (owner != null ? owner.getPaymentQrId() : null);
        } else {
            if (input.invoiceId() != null) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR);
            }
            resolvedAmount = input.amount() != null ? input.amount() : contract.getMonthlyRent();
            qrId = owner != null ? owner.getPaymentQrId() : null;
        }

        var existingOpt = payments.findByPayerIdAndIdempotencyKey(payerId, input.idempotencyKey());
        if (existingOpt.isPresent()) {
            PaymentTransaction existing = existingOpt.get();
            assertSamePayload(existing, input, resolvedAmount);
            return new CreateResult(toResponse(existing, listing, tenant, owner), false);
        }

        if (contract.getEndedAt() != null) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION, MessageKeyConstant.PAYMENT_CONTRACT_ENDED);
        }
        if (qrId == null) {
            throw new BusinessException(ErrorCode.PAYMENT_OWNER_QR_MISSING);
        }

        if (input.type() == PaymentTransaction.Type.DEPOSIT) {
            if (payments.existsByContractIdAndTypeAndStatus(
                    contract.getId(), PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.SUCCEEDED)) {
                throw new BusinessException(ErrorCode.PAYMENT_ALREADY_COMPLETED);
            }
            if (payments.existsByContractIdAndTypeAndStatus(
                    contract.getId(), PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.PENDING_CONFIRMATION)) {
                throw new BusinessException(ErrorCode.PAYMENT_PENDING_EXISTS);
            }
        } else {
            if (invoice.getStatus() == Invoice.Status.PAID
                    || payments.existsByInvoiceIdAndStatus(invoice.getId(), PaymentTransaction.Status.SUCCEEDED)) {
                throw new BusinessException(ErrorCode.PAYMENT_ALREADY_COMPLETED);
            }
            if (invoice.getStatus() == Invoice.Status.PENDING_CONFIRMATION
                    || payments.existsByInvoiceIdAndStatus(
                            invoice.getId(), PaymentTransaction.Status.PENDING_CONFIRMATION)) {
                throw new BusinessException(ErrorCode.PAYMENT_PENDING_EXISTS);
            }
        }

        Instant now = Instant.now();
        String providerRef = generateProviderRef(now);
        String description = input.description() != null
                ? input.description()
                : (input.type() == PaymentTransaction.Type.DEPOSIT
                        ? "Đặt cọc phòng " + listing.getTitle()
                        : "Thanh toán hóa đơn kỳ " + invoice.getBillingMonth() + " - " + listing.getTitle());

        PaymentTransaction tx = new PaymentTransaction();
        tx.setPayerId(payerId);
        tx.setRecipientId(listing.getOwnerId());
        tx.setContractId(contract.getId());
        tx.setInvoiceId(invoice != null ? invoice.getId() : null);
        tx.setListingId(listing.getId());
        tx.setPaymentQrId(qrId);
        tx.setType(input.type());
        tx.setAmount(resolvedAmount);
        tx.setDescription(description);
        tx.setStatus(PaymentTransaction.Status.PENDING_CONFIRMATION);
        tx.setProvider("BANK_QR");
        tx.setIdempotencyKey(input.idempotencyKey());
        tx.setProviderRef(providerRef);
        tx.setPaymentUrl(null);

        try {
            PaymentTransaction saved = payments.saveAndFlush(tx);
            if (invoice != null) {
                invoice.setStatus(Invoice.Status.PENDING_CONFIRMATION);
                invoice.setPaymentReportedAt(now);
                invoice.setPaymentFeedback(null);
                invoices.flush();
            }
            return new CreateResult(toResponse(saved, listing, tenant, owner), true);
        } catch (DataIntegrityViolationException exception) {
            var concurrentOpt = payments.findByPayerIdAndIdempotencyKey(payerId, input.idempotencyKey());
            if (concurrentOpt.isPresent()) {
                PaymentTransaction concurrent = concurrentOpt.get();
                assertSamePayload(concurrent, input, resolvedAmount);
                return new CreateResult(toResponse(concurrent, listing, tenant, owner), false);
            }
            if (input.type() == PaymentTransaction.Type.DEPOSIT) {
                if (payments.existsByContractIdAndTypeAndStatus(
                        contract.getId(), PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.SUCCEEDED)) {
                    throw new BusinessException(ErrorCode.PAYMENT_ALREADY_COMPLETED);
                }
                throw new BusinessException(ErrorCode.PAYMENT_PENDING_EXISTS);
            }
            if (invoice != null && (invoice.getStatus() == Invoice.Status.PAID
                    || payments.existsByInvoiceIdAndStatus(invoice.getId(), PaymentTransaction.Status.SUCCEEDED))) {
                throw new BusinessException(ErrorCode.PAYMENT_ALREADY_COMPLETED);
            }
            throw new BusinessException(ErrorCode.PAYMENT_PENDING_EXISTS);
        }
    }

    @Override
    @Transactional
    public PaymentTransactionResponse confirm(UUID ownerId, UUID transactionId) {
        log.info("(confirm) owner: {}, tx: {}", ownerId, transactionId);
        var target = payments.findTargetById(transactionId)
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_NOT_FOUND));

        // Canonical lock order: contracts -> invoices -> payments.
        contracts.lockById(target.getContractId());
        Invoice lockedInvoice = target.getInvoiceId() != null
                ? invoices.lockById(target.getInvoiceId()).orElse(null)
                : null;
        PaymentTransaction tx = payments.lockById(transactionId)
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_NOT_FOUND));

        if (!tx.getRecipientId().equals(ownerId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.PAYMENT_FORBIDDEN);
        }

        Listing listing = listings.findById(tx.getListingId()).orElse(null);
        User tenant = users.findById(tx.getPayerId()).orElse(null);
        User owner = users.findById(tx.getRecipientId()).orElse(null);

        if (tx.getStatus() == PaymentTransaction.Status.SUCCEEDED) {
            return toResponse(tx, listing, tenant, owner);
        }

        if (tx.getType() == PaymentTransaction.Type.DEPOSIT) {
            if (payments.existsByContractIdAndTypeAndStatus(
                    tx.getContractId(), PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.SUCCEEDED)) {
                throw new BusinessException(ErrorCode.PAYMENT_ALREADY_COMPLETED);
            }
            if (tx.getStatus() == PaymentTransaction.Status.NOT_RECEIVED
                    && payments.existsByContractIdAndTypeAndStatus(
                            tx.getContractId(),
                            PaymentTransaction.Type.DEPOSIT,
                            PaymentTransaction.Status.PENDING_CONFIRMATION)) {
                throw new BusinessException(ErrorCode.PAYMENT_PENDING_EXISTS);
            }
        } else {
            if (lockedInvoice == null || !lockedInvoice.getContractId().equals(tx.getContractId())) {
                throw new BusinessException(ErrorCode.INVOICE_NOT_FOUND);
            }
            if (lockedInvoice.getStatus() == Invoice.Status.PAID
                    || payments.existsByInvoiceIdAndStatus(tx.getInvoiceId(), PaymentTransaction.Status.SUCCEEDED)) {
                throw new BusinessException(ErrorCode.PAYMENT_ALREADY_COMPLETED);
            }
            if (tx.getStatus() == PaymentTransaction.Status.NOT_RECEIVED
                    && payments.existsByInvoiceIdAndStatus(
                            tx.getInvoiceId(), PaymentTransaction.Status.PENDING_CONFIRMATION)) {
                throw new BusinessException(ErrorCode.PAYMENT_PENDING_EXISTS);
            }
        }

        Instant now = Instant.now();
        tx.setStatus(PaymentTransaction.Status.SUCCEEDED);
        tx.setFailureReason(null);
        tx.setCompletedAt(now);
        payments.flush();

        if (lockedInvoice != null) {
            lockedInvoice.setStatus(Invoice.Status.PAID);
            lockedInvoice.setPaidAt(now);
            lockedInvoice.setPaymentFeedback(null);
            invoices.flush();
        }
        return toResponse(tx, listing, tenant, owner);
    }

    @Override
    @Transactional
    public PaymentTransactionResponse reject(UUID ownerId, UUID transactionId, String note) {
        log.info("(reject) owner: {}, tx: {}", ownerId, transactionId);
        var target = payments.findTargetById(transactionId)
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_NOT_FOUND));

        contracts.lockById(target.getContractId());
        Invoice lockedInvoice = target.getInvoiceId() != null
                ? invoices.lockById(target.getInvoiceId()).orElse(null)
                : null;
        PaymentTransaction tx = payments.lockById(transactionId)
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_NOT_FOUND));

        if (!tx.getRecipientId().equals(ownerId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.PAYMENT_FORBIDDEN);
        }
        if (tx.getStatus() == PaymentTransaction.Status.SUCCEEDED) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }

        Instant now = Instant.now();
        String reason = resolveNotReceivedReason(note);
        tx.setStatus(PaymentTransaction.Status.NOT_RECEIVED);
        tx.setFailureReason(reason);
        tx.setCompletedAt(now);
        payments.flush();

        if (lockedInvoice != null && lockedInvoice.getStatus() != Invoice.Status.PAID) {
            lockedInvoice.setStatus(Invoice.Status.NOT_RECEIVED);
            lockedInvoice.setPaymentRejectedAt(now);
            lockedInvoice.setPaymentFeedback(reason);
            invoices.flush();
        }

        Listing listing = listings.findById(tx.getListingId()).orElse(null);
        User tenant = users.findById(tx.getPayerId()).orElse(null);
        User owner = users.findById(tx.getRecipientId()).orElse(null);
        return toResponse(tx, listing, tenant, owner);
    }

    @Override
    @Transactional
    public InvoiceResponse confirmInvoice(UUID ownerId, UUID invoiceId) {
        log.info("(confirmInvoice) owner: {}, invoice: {}", ownerId, invoiceId);
        UUID contractId = invoices.findContractIdById(invoiceId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));

        RentalContract contract = contracts.lockById(contractId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));
        Invoice invoice = invoices.lockById(invoiceId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));
        Listing listing = listings.findById(contract.getListingId())
                .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));

        if (!listing.getOwnerId().equals(ownerId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.INVOICE_FORBIDDEN);
        }
        if (invoice.getStatus() == Invoice.Status.UNPAID) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }

        if (invoice.getStatus() != Invoice.Status.PAID) {
            Instant now = Instant.now();
            invoice.setStatus(Invoice.Status.PAID);
            invoice.setPaidAt(now);
            invoice.setPaymentFeedback(null);
            invoices.flush();

            payments.findFirstByInvoiceIdOrderByCreatedAtDescIdDesc(invoiceId).ifPresent(latestTx -> {
                PaymentTransaction lockedTx = payments.lockById(latestTx.getId()).orElse(latestTx);
                if (lockedTx.getStatus() != PaymentTransaction.Status.SUCCEEDED) {
                    lockedTx.setStatus(PaymentTransaction.Status.SUCCEEDED);
                    lockedTx.setFailureReason(null);
                    lockedTx.setCompletedAt(now);
                    payments.flush();
                }
            });
        }

        User tenant = users.findById(contract.getTenantId()).orElse(null);
        User owner = users.findById(listing.getOwnerId()).orElse(null);
        return invoiceMapper.toResponse(invoice, contract, listing, tenant, owner);
    }

    @Override
    @Transactional
    public InvoiceResponse rejectInvoice(UUID ownerId, UUID invoiceId, String note) {
        log.info("(rejectInvoice) owner: {}, invoice: {}", ownerId, invoiceId);
        UUID contractId = invoices.findContractIdById(invoiceId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));

        RentalContract contract = contracts.lockById(contractId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));
        Invoice invoice = invoices.lockById(invoiceId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));
        Listing listing = listings.findById(contract.getListingId())
                .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));

        if (!listing.getOwnerId().equals(ownerId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.INVOICE_FORBIDDEN);
        }
        if (invoice.getStatus() == Invoice.Status.PAID || invoice.getStatus() == Invoice.Status.UNPAID) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
        }

        Instant now = Instant.now();
        String reason = resolveNotReceivedReason(note);
        invoice.setStatus(Invoice.Status.NOT_RECEIVED);
        invoice.setPaymentRejectedAt(now);
        invoice.setPaymentFeedback(reason);
        invoices.flush();

        payments.findFirstByInvoiceIdOrderByCreatedAtDescIdDesc(invoiceId).ifPresent(latestTx -> {
            PaymentTransaction lockedTx = payments.lockById(latestTx.getId()).orElse(latestTx);
            if (lockedTx.getStatus() != PaymentTransaction.Status.SUCCEEDED) {
                lockedTx.setStatus(PaymentTransaction.Status.NOT_RECEIVED);
                lockedTx.setFailureReason(reason);
                lockedTx.setCompletedAt(now);
                payments.flush();
            }
        });

        User tenant = users.findById(contract.getTenantId()).orElse(null);
        User owner = users.findById(listing.getOwnerId()).orElse(null);
        return invoiceMapper.toResponse(invoice, contract, listing, tenant, owner);
    }

    @Override
    @Transactional(readOnly = true)
    public List<PaymentTransactionResponse> listMine(UUID userId) {
        List<PaymentTransaction> rows = payments.findByPayerIdOrRecipientIdOrderByCreatedAtDescIdDesc(userId, userId);
        return enrich(rows);
    }

    @Override
    @Transactional(readOnly = true)
    public List<PaymentTransactionResponse> listForContract(UUID actorId, UUID contractId) {
        RentalContract contract = contracts.findById(contractId)
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_NOT_FOUND));
        Listing listing = listings.findById(contract.getListingId())
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_NOT_FOUND));
        if (!contract.getTenantId().equals(actorId) && !listing.getOwnerId().equals(actorId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.PAYMENT_FORBIDDEN);
        }
        return enrich(payments.findByContractIdOrderByCreatedAtDescIdDesc(contractId));
    }

    @Override
    @Transactional(readOnly = true)
    public PaymentTransactionResponse getById(UUID actorId, UUID transactionId) {
        PaymentTransaction tx = payments.findById(transactionId)
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_NOT_FOUND));
        if (!tx.getPayerId().equals(actorId) && !tx.getRecipientId().equals(actorId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.PAYMENT_FORBIDDEN);
        }
        Listing listing = listings.findById(tx.getListingId()).orElse(null);
        User tenant = users.findById(tx.getPayerId()).orElse(null);
        User owner = users.findById(tx.getRecipientId()).orElse(null);
        return toResponse(tx, listing, tenant, owner);
    }

    private void assertSamePayload(
            PaymentTransaction existing, CreatePaymentRequest input, BigDecimal resolvedAmount) {
        boolean same = existing.getContractId().equals(input.contractId())
                && existing.getType() == input.type()
                && existing.getAmount().compareTo(resolvedAmount) == 0
                && Objects.equals(existing.getInvoiceId(), input.invoiceId());
        if (!same) {
            throw new BusinessException(ErrorCode.PAYMENT_IDEMPOTENCY_CONFLICT);
        }
    }

    private String resolveNotReceivedReason(String note) {
        return (note != null && !note.isBlank()) ? note.strip() : DEFAULT_NOT_RECEIVED_NOTE;
    }

    private List<PaymentTransactionResponse> enrich(List<PaymentTransaction> rows) {
        if (rows.isEmpty()) return List.of();
        List<UUID> listingIds = rows.stream().map(PaymentTransaction::getListingId).distinct().toList();
        Map<UUID, Listing> listingById = listings.findAllById(listingIds).stream()
                .collect(Collectors.toMap(Listing::getId, Function.identity()));
        Set<UUID> userIds = new HashSet<>();
        for (PaymentTransaction tx : rows) {
            userIds.add(tx.getPayerId());
            userIds.add(tx.getRecipientId());
        }
        Map<UUID, User> userById = users.findAllById(userIds).stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));
        return rows.stream()
                .map(tx -> toResponse(
                        tx,
                        listingById.get(tx.getListingId()),
                        userById.get(tx.getPayerId()),
                        userById.get(tx.getRecipientId())))
                .toList();
    }

    private String generateProviderRef(Instant now) {
        int suffix = RANDOM.nextInt(1_000_000);
        return "RFU" + now.toEpochMilli() + String.format("%06d", suffix);
    }

    private PaymentTransactionResponse toResponse(
            PaymentTransaction tx, Listing listing, User payer, User recipient) {
        UUID qrId = tx.getPaymentQrId() != null
                ? tx.getPaymentQrId()
                : (recipient != null ? recipient.getPaymentQrId() : null);
        return new PaymentTransactionResponse(
                tx.getId(),
                tx.getPayerId(),
                payer != null ? payer.getFullName() : null,
                tx.getRecipientId(),
                recipient != null ? recipient.getFullName() : null,
                recipient != null ? recipient.getPhone() : null,
                tx.getContractId(),
                tx.getInvoiceId(),
                tx.getListingId(),
                listing != null ? listing.getTitle() : null,
                tx.getType().name(),
                tx.getAmount(),
                tx.getDescription(),
                tx.getStatus().name(),
                tx.getProvider(),
                paymentQrs.publicUrl(qrId),
                tx.getIdempotencyKey(),
                tx.getProviderRef(),
                tx.getFailureReason(),
                tx.getCompletedAt(),
                tx.getCreatedAt()
        );
    }
}
