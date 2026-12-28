package com.olhub.roomforus.service.payment.impl;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.CreatePaymentRequest;
import com.olhub.roomforus.dto.response.PaymentTransactionResponse;
import com.olhub.roomforus.entity.Invoice;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.PaymentTransaction;
import com.olhub.roomforus.entity.RentalContract;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.InvoiceRepository;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.PaymentTransactionRepository;
import com.olhub.roomforus.repository.RentalContractRepository;
import com.olhub.roomforus.service.payment.PaymentService;
import com.olhub.roomforus.service.payment.VnpaySigner;
import java.math.BigDecimal;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class PaymentServiceImpl implements PaymentService {

    private static final SecureRandom RANDOM = new SecureRandom();

    private final PaymentTransactionRepository payments;
    private final RentalContractRepository contracts;
    private final InvoiceRepository invoices;
    private final ListingRepository listings;
    private final VnpaySigner vnpay;

    @Value("${app.vnpay.simulation-enabled:false}")
    private boolean simulationEnabled;

    @Override
    @Transactional
    public CreateResult create(UUID payerId, CreatePaymentRequest input, String clientIp) {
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

        Invoice invoice = null;
        BigDecimal resolvedAmount;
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
        } else {
            if (input.invoiceId() != null) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR);
            }
            resolvedAmount = input.amount() != null ? input.amount() : contract.getMonthlyRent();
        }

        var existingOpt = payments.findByPayerIdAndIdempotencyKey(payerId, input.idempotencyKey());
        if (existingOpt.isPresent()) {
            PaymentTransaction existing = existingOpt.get();
            assertSamePayload(existing, input, resolvedAmount);
            return new CreateResult(toResponse(existing, listing), false);
        }

        if (contract.getEndedAt() != null) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION, MessageKeyConstant.PAYMENT_CONTRACT_ENDED);
        }

        if (input.type() == PaymentTransaction.Type.DEPOSIT) {
            if (payments.existsByContractIdAndTypeAndStatus(
                    contract.getId(), PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.SUCCEEDED)) {
                throw new BusinessException(ErrorCode.PAYMENT_ALREADY_COMPLETED);
            }
            if (payments.existsByContractIdAndTypeAndStatus(
                    contract.getId(), PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.PENDING)) {
                throw new BusinessException(ErrorCode.PAYMENT_PENDING_EXISTS);
            }
        } else {
            if (invoice.getStatus() == Invoice.Status.PAID
                    || payments.existsByInvoiceIdAndStatus(invoice.getId(), PaymentTransaction.Status.SUCCEEDED)) {
                throw new BusinessException(ErrorCode.PAYMENT_ALREADY_COMPLETED);
            }
            if (payments.existsByInvoiceIdAndStatus(invoice.getId(), PaymentTransaction.Status.PENDING)) {
                throw new BusinessException(ErrorCode.PAYMENT_PENDING_EXISTS);
            }
        }

        Instant now = Instant.now();
        String providerRef = generateProviderRef(now);
        String description = input.description() != null
                ? input.description()
                : (input.type() == PaymentTransaction.Type.DEPOSIT
                        ? "Dat coc phong " + listing.getTitle()
                        : "Thanh toan hoa don ky " + invoice.getBillingMonth() + " - " + listing.getTitle());
        String paymentUrl = vnpay.buildPaymentUrl(providerRef, resolvedAmount, description, clientIp, now);

        PaymentTransaction tx = new PaymentTransaction();
        tx.setPayerId(payerId);
        tx.setRecipientId(listing.getOwnerId());
        tx.setContractId(contract.getId());
        tx.setInvoiceId(invoice != null ? invoice.getId() : null);
        tx.setListingId(listing.getId());
        tx.setType(input.type());
        tx.setAmount(resolvedAmount);
        tx.setDescription(description);
        tx.setStatus(PaymentTransaction.Status.PENDING);
        tx.setProvider("VNPAY_SANDBOX");
        tx.setIdempotencyKey(input.idempotencyKey());
        tx.setProviderRef(providerRef);
        tx.setPaymentUrl(paymentUrl);

        try {
            PaymentTransaction saved = payments.saveAndFlush(tx);
            return new CreateResult(toResponse(saved, listing), true);
        } catch (DataIntegrityViolationException exception) {
            var concurrentOpt = payments.findByPayerIdAndIdempotencyKey(payerId, input.idempotencyKey());
            if (concurrentOpt.isPresent()) {
                PaymentTransaction concurrent = concurrentOpt.get();
                assertSamePayload(concurrent, input, resolvedAmount);
                return new CreateResult(toResponse(concurrent, listing), false);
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
    public VnpayIpnResult handleVnpayCallback(Map<String, String> vnpParams) {
        if (!vnpay.verifySignature(vnpParams)) {
            log.warn("(vnpayCallback) invalid signature");
            return new VnpayIpnResult("97", "Invalid Signature", null);
        }

        String providerRef = vnpParams.get("vnp_TxnRef");
        if (providerRef == null || providerRef.isBlank()) {
            return new VnpayIpnResult("01", "Order not found", null);
        }

        var target = payments.findCallbackTargetByProviderRef(providerRef).orElse(null);
        if (target == null) {
            return new VnpayIpnResult("01", "Order not found", null);
        }

        // Canonical lock order: contracts -> invoices -> payments.
        // Using a scalar projection above avoids loading a stale PaymentTransaction into Hibernate's L1 cache.
        contracts.lockById(target.getContractId());
        Invoice lockedInvoice = target.getInvoiceId() != null
                ? invoices.lockById(target.getInvoiceId()).orElse(null)
                : null;
        PaymentTransaction tx = payments.lockByProviderRef(providerRef).orElse(null);
        if (tx == null) {
            return new VnpayIpnResult("01", "Order not found", null);
        }

        Listing listing = listings.findById(tx.getListingId()).orElse(null);

        String vnpAmountRaw = vnpParams.get("vnp_Amount");
        BigDecimal expectedAmountX100 = tx.getAmount().multiply(BigDecimal.valueOf(100));
        if (vnpAmountRaw == null || !vnpAmountRaw.matches("^\\d+$")
                || new BigDecimal(vnpAmountRaw).compareTo(expectedAmountX100) != 0) {
            return new VnpayIpnResult("04", "Invalid amount", toResponse(tx, listing));
        }

        String responseCode = vnpParams.getOrDefault("vnp_ResponseCode", "99");
        String transactionStatus = vnpParams.getOrDefault("vnp_TransactionStatus", responseCode);
        String vnpTxnNo = vnpParams.get("vnp_TransactionNo");
        boolean succeeded = "00".equals(responseCode) && "00".equals(transactionStatus);

        // Idempotent handling for duplicate VNPay IPN / Return callbacks
        if (tx.getStatus() != PaymentTransaction.Status.PENDING) {
            log.info("(vnpayCallback) duplicate callback for ref {}, already {}", providerRef, tx.getStatus());
            return new VnpayIpnResult("02", "Order already confirmed", toResponse(tx, listing));
        }

        Instant now = Instant.now();
        tx.setVnpResponseCode(responseCode);
        if (vnpTxnNo != null && !vnpTxnNo.isBlank()) {
            tx.setVnpTransactionNo(vnpTxnNo);
        }
        tx.setCompletedAt(now);

        if (succeeded) {
            if (tx.getType() == PaymentTransaction.Type.DEPOSIT
                    && payments.existsByContractIdAndTypeAndStatus(
                            tx.getContractId(), PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.SUCCEEDED)) {
                tx.setStatus(PaymentTransaction.Status.FAILED);
                tx.setFailureReason("Hợp đồng đã ghi nhận giao dịch đặt cọc thành công trước đó.");
                payments.flush();
                log.warn("(vnpayCallback) rejected duplicate deposit success for contract {} ref {}",
                        tx.getContractId(), providerRef);
                return new VnpayIpnResult("02", "Order already confirmed", toResponse(tx, listing));
            }
            if (tx.getType() == PaymentTransaction.Type.INVOICE) {
                if (lockedInvoice == null
                        || !lockedInvoice.getContractId().equals(tx.getContractId())
                        || lockedInvoice.getStatus() == Invoice.Status.PAID
                        || payments.existsByInvoiceIdAndStatus(
                                tx.getInvoiceId(), PaymentTransaction.Status.SUCCEEDED)) {
                    tx.setStatus(PaymentTransaction.Status.FAILED);
                    tx.setFailureReason("Hóa đơn đã được thanh toán hoặc không còn hợp lệ.");
                    payments.flush();
                    log.warn("(vnpayCallback) rejected duplicate invoice payment for invoice {} ref {}",
                            tx.getInvoiceId(), providerRef);
                    return new VnpayIpnResult("02", "Order already confirmed", toResponse(tx, listing));
                }
                tx.setStatus(PaymentTransaction.Status.SUCCEEDED);
                tx.setFailureReason(null);
                lockedInvoice.setStatus(Invoice.Status.PAID);
                lockedInvoice.setPaidAt(now);
                invoices.flush();
                payments.flush();
            } else {
                tx.setStatus(PaymentTransaction.Status.SUCCEEDED);
                tx.setFailureReason(null);
                payments.flush();
            }
        } else {
            tx.setStatus(PaymentTransaction.Status.FAILED);
            tx.setFailureReason(describeVnpayError(responseCode));
            payments.flush();
        }
        log.info("(vnpayCallback) ref: {} -> {} (code={})", providerRef, tx.getStatus(), responseCode);
        return new VnpayIpnResult("00", "Confirm Success", toResponse(tx, listing));
    }

    @Override
    @Transactional
    public PaymentTransactionResponse simulateSandboxCallback(
            UUID payerId, UUID transactionId, String responseCode, String transactionNo) {
        if (!simulationEnabled) {
            throw new BusinessException(ErrorCode.PAYMENT_NOT_FOUND);
        }
        var target = payments.findSimulationTargetById(transactionId)
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_NOT_FOUND));
        if (!target.getPayerId().equals(payerId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.PAYMENT_FORBIDDEN);
        }
        String resolvedTxnNo = (transactionNo != null && !transactionNo.isBlank())
                ? transactionNo
                : "VNP" + System.currentTimeMillis();
        Map<String, String> signedParams = vnpay.buildSignedCallbackParams(
                target.getProviderRef(), target.getAmount(), responseCode, resolvedTxnNo);

        VnpayIpnResult result = handleVnpayCallback(signedParams);
        if ("97".equals(result.rspCode())) {
            throw new BusinessException(ErrorCode.PAYMENT_INVALID_SIGNATURE);
        }
        if (result.transaction() == null) {
            throw new BusinessException(ErrorCode.PAYMENT_NOT_FOUND);
        }
        return result.transaction();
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
        return payments.findByContractIdOrderByCreatedAtDescIdDesc(contractId).stream()
                .map(tx -> toResponse(tx, listing))
                .toList();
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
        return toResponse(tx, listing);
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

    private List<PaymentTransactionResponse> enrich(List<PaymentTransaction> rows) {
        if (rows.isEmpty()) return List.of();
        List<UUID> listingIds = rows.stream().map(PaymentTransaction::getListingId).distinct().toList();
        Map<UUID, Listing> listingById = listings.findAllById(listingIds).stream()
                .collect(Collectors.toMap(Listing::getId, Function.identity()));
        return rows.stream().map(tx -> toResponse(tx, listingById.get(tx.getListingId()))).toList();
    }

    private String generateProviderRef(Instant now) {
        int suffix = RANDOM.nextInt(1_000_000);
        return "RFU" + now.toEpochMilli() + String.format("%06d", suffix);
    }

    private String describeVnpayError(String responseCode) {
        return switch (responseCode) {
            case "24" -> "Người dùng đã hủy giao dịch trên cổng VNPay (mã 24).";
            case "51" -> "Tài khoản không đủ số dư để thực hiện giao dịch (mã 51).";
            case "65" -> "Tài khoản vượt quá hạn mức giao dịch trong ngày (mã 65).";
            default -> "Giao dịch VNPay Sandbox thất bại (mã " + responseCode + ").";
        };
    }

    private PaymentTransactionResponse toResponse(PaymentTransaction tx, Listing listing) {
        return new PaymentTransactionResponse(
                tx.getId(),
                tx.getPayerId(),
                tx.getRecipientId(),
                tx.getContractId(),
                tx.getInvoiceId(),
                tx.getListingId(),
                listing != null ? listing.getTitle() : null,
                tx.getType().name(),
                tx.getAmount(),
                tx.getDescription(),
                tx.getStatus().name(),
                tx.getProvider(),
                tx.getIdempotencyKey(),
                tx.getProviderRef(),
                tx.getPaymentUrl(),
                tx.getVnpTransactionNo(),
                tx.getVnpResponseCode(),
                tx.getFailureReason(),
                tx.getCompletedAt(),
                tx.getCreatedAt(),
                simulationEnabled && vnpay.isConfigured()
        );
    }
}
