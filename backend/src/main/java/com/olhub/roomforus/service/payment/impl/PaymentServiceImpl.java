package com.olhub.roomforus.service.payment.impl;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.CreatePaymentRequest;
import com.olhub.roomforus.dto.response.PaymentTransactionResponse;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.PaymentTransaction;
import com.olhub.roomforus.entity.RentalContract;
import com.olhub.roomforus.exception.business.BusinessException;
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
    private final ListingRepository listings;
    private final VnpaySigner vnpay;

    @Override
    @Transactional
    public CreateResult create(UUID payerId, CreatePaymentRequest input, String clientIp) {
        log.info("(create) payer: {}, contract: {}, type: {}, key: {}",
                payerId, input.contractId(), input.type(), input.idempotencyKey());

        RentalContract contract = contracts.lockById(input.contractId())
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_NOT_FOUND));
        Listing listing = listings.findById(contract.getListingId())
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_NOT_FOUND));

        if (!contract.getTenantId().equals(payerId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.PAYMENT_FORBIDDEN);
        }

        BigDecimal resolvedAmount = input.amount() != null ? input.amount() : contract.getMonthlyRent();

        var existingOpt = payments.findByPayerIdAndIdempotencyKey(payerId, input.idempotencyKey());
        if (existingOpt.isPresent()) {
            PaymentTransaction existing = existingOpt.get();
            assertSamePayload(existing, input, resolvedAmount);
            return new CreateResult(toResponse(existing, listing), false);
        }

        if (contract.getEndedAt() != null) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION, MessageKeyConstant.PAYMENT_CONTRACT_ENDED);
        }
        if (input.type() == PaymentTransaction.Type.DEPOSIT
                && payments.existsByContractIdAndTypeAndStatus(
                        contract.getId(), PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.SUCCEEDED)) {
            throw new BusinessException(ErrorCode.PAYMENT_ALREADY_COMPLETED);
        }
        if (input.type() == PaymentTransaction.Type.INVOICE
                && input.invoiceId() != null
                && payments.existsByInvoiceIdAndStatus(input.invoiceId(), PaymentTransaction.Status.SUCCEEDED)) {
            throw new BusinessException(ErrorCode.PAYMENT_ALREADY_COMPLETED);
        }

        Instant now = Instant.now();
        String providerRef = generateProviderRef(now);
        String description = input.description() != null
                ? input.description()
                : (input.type() == PaymentTransaction.Type.DEPOSIT
                        ? "Dat coc phong " + listing.getTitle()
                        : "Thanh toan hoa don " + listing.getTitle());
        String paymentUrl = vnpay.buildPaymentUrl(providerRef, resolvedAmount, description, clientIp, now);

        PaymentTransaction tx = new PaymentTransaction();
        tx.setPayerId(payerId);
        tx.setRecipientId(listing.getOwnerId());
        tx.setContractId(contract.getId());
        tx.setInvoiceId(input.invoiceId());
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
            PaymentTransaction concurrent = payments.findByPayerIdAndIdempotencyKey(payerId, input.idempotencyKey())
                    .orElseThrow(() -> exception);
            assertSamePayload(concurrent, input, resolvedAmount);
            return new CreateResult(toResponse(concurrent, listing), false);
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

        tx.setVnpResponseCode(responseCode);
        if (vnpTxnNo != null && !vnpTxnNo.isBlank()) {
            tx.setVnpTransactionNo(vnpTxnNo);
        }
        tx.setCompletedAt(Instant.now());
        if (succeeded) {
            tx.setStatus(PaymentTransaction.Status.SUCCEEDED);
            tx.setFailureReason(null);
        } else {
            tx.setStatus(PaymentTransaction.Status.FAILED);
            tx.setFailureReason(describeVnpayError(responseCode));
        }
        payments.flush();
        log.info("(vnpayCallback) ref: {} -> {} (code={})", providerRef, tx.getStatus(), responseCode);
        return new VnpayIpnResult("00", "Confirm Success", toResponse(tx, listing));
    }

    @Override
    @Transactional
    public PaymentTransactionResponse simulateSandboxCallback(
            UUID payerId, UUID transactionId, String responseCode, String transactionNo) {
        PaymentTransaction tx = payments.lockById(transactionId)
                .orElseThrow(() -> new BusinessException(ErrorCode.PAYMENT_NOT_FOUND));
        if (!tx.getPayerId().equals(payerId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.PAYMENT_FORBIDDEN);
        }
        String resolvedTxnNo = (transactionNo != null && !transactionNo.isBlank())
                ? transactionNo
                : "VNP" + System.currentTimeMillis();
        Map<String, String> signedParams = vnpay.buildSignedCallbackParams(
                tx.getProviderRef(), tx.getAmount(), responseCode, resolvedTxnNo);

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
                tx.getCreatedAt()
        );
    }
}
