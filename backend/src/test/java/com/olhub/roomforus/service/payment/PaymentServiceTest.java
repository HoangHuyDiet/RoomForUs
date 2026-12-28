package com.olhub.roomforus.service.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.CreatePaymentRequest;
import com.olhub.roomforus.entity.Invoice;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.PaymentTransaction;
import com.olhub.roomforus.entity.RentalContract;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.InvoiceRepository;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.PaymentTransactionRepository;
import com.olhub.roomforus.repository.RentalContractRepository;
import com.olhub.roomforus.service.payment.impl.PaymentServiceImpl;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class PaymentServiceTest {

    @Mock private PaymentTransactionRepository payments;
    @Mock private RentalContractRepository contracts;
    @Mock private InvoiceRepository invoices;
    @Mock private ListingRepository listings;

    private final VnpaySigner signer = new VnpaySigner(
            "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
            "ROOMFORUS",
            "test-vnpay-secret",
            "http://127.0.0.1:8080/api/v1/payments/vnpay/return");

    @Test
    void missingSecretRejectsCallbacksAndCannotSignPayments() {
        var unconfigured = new VnpaySigner("https://example.test", "TEST", " ", "http://localhost/return");
        var signed = signer.buildSignedCallbackParams("REF", BigDecimal.TEN, "00", "TEST");
        assertThat(unconfigured.verifySignature(signed)).isFalse();
        assertThatThrownBy(() -> unconfigured.signParams(signed))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    void disabledSimulationRejectsDirectServiceCallsBeforeLoadingTransactions() {
        var service = new PaymentServiceImpl(payments, contracts, invoices, listings, signer);
        assertThatThrownBy(() -> service.simulateSandboxCallback(UUID.randomUUID(), UUID.randomUUID(), "00", "TEST"))
                .isInstanceOf(BusinessException.class);
        org.mockito.Mockito.verifyNoInteractions(payments);
    }

    @Test
    void createsPendingDepositReturnsSameRecordOnRetryAndBlocksSecondPendingDeposit() {
        UUID ownerId = UUID.randomUUID();
        UUID tenantId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID contractId = UUID.randomUUID();

        RentalContract contract = contract(contractId, listingId, tenantId, BigDecimal.valueOf(3_000_000));
        Listing listing = listing(listingId, ownerId, "Phòng đẹp");

        when(contracts.lockById(contractId)).thenReturn(Optional.of(contract));
        when(listings.findById(listingId)).thenReturn(Optional.of(listing));
        when(payments.findByPayerIdAndIdempotencyKey(tenantId, "key-1")).thenReturn(Optional.empty());
        when(payments.existsByContractIdAndTypeAndStatus(
                contractId, PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.SUCCEEDED)).thenReturn(false);
        when(payments.existsByContractIdAndTypeAndStatus(
                contractId, PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.PENDING)).thenReturn(false);
        when(payments.saveAndFlush(any(PaymentTransaction.class))).thenAnswer(inv -> {
            PaymentTransaction tx = inv.getArgument(0);
            ReflectionTestUtils.setField(tx, "id", UUID.randomUUID());
            return tx;
        });

        var input = new CreatePaymentRequest(
                contractId, PaymentTransaction.Type.DEPOSIT, null, BigDecimal.valueOf(3_000_000), "Đặt cọc", "key-1");
        var first = service().create(tenantId, input, "127.0.0.1");

        assertThat(first.created()).isTrue();
        assertThat(first.transaction().status()).isEqualTo("PENDING");
        assertThat(first.transaction().paymentUrl())
                .startsWith("https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?")
                .contains("vnp_SecureHash=");

        // Retry with same idempotencyKey returns existing transaction without inserting again
        PaymentTransaction existing = new PaymentTransaction();
        ReflectionTestUtils.setField(existing, "id", first.transaction().id());
        existing.setPayerId(tenantId);
        existing.setRecipientId(ownerId);
        existing.setContractId(contractId);
        existing.setListingId(listingId);
        existing.setType(PaymentTransaction.Type.DEPOSIT);
        existing.setAmount(BigDecimal.valueOf(3_000_000));
        existing.setDescription("Đặt cọc");
        existing.setStatus(PaymentTransaction.Status.PENDING);
        existing.setIdempotencyKey("key-1");
        existing.setProviderRef(first.transaction().providerRef());
        existing.setPaymentUrl(first.transaction().paymentUrl());

        when(payments.findByPayerIdAndIdempotencyKey(tenantId, "key-1")).thenReturn(Optional.of(existing));
        var second = service().create(tenantId, input, "127.0.0.1");
        assertThat(second.created()).isFalse();
        assertThat(second.transaction().id()).isEqualTo(first.transaction().id());

        // Different amount with same idempotencyKey returns 409 conflict
        var conflictInput = new CreatePaymentRequest(
                contractId, PaymentTransaction.Type.DEPOSIT, null, BigDecimal.valueOf(5_000_000), "Khác", "key-1");
        assertThatThrownBy(() -> service().create(tenantId, conflictInput, "127.0.0.1"))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.PAYMENT_IDEMPOTENCY_CONFLICT);

        // New idempotencyKey while DEPOSIT is PENDING is blocked with 409 PAYMENT_PENDING_EXISTS
        when(payments.findByPayerIdAndIdempotencyKey(tenantId, "key-2")).thenReturn(Optional.empty());
        when(payments.existsByContractIdAndTypeAndStatus(
                contractId, PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.PENDING)).thenReturn(true);
        var secondDeposit = new CreatePaymentRequest(
                contractId, PaymentTransaction.Type.DEPOSIT, null, BigDecimal.valueOf(3_000_000), "Đặt cọc 2", "key-2");
        assertThatThrownBy(() -> service().create(tenantId, secondDeposit, "127.0.0.1"))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.PAYMENT_PENDING_EXISTS);
    }

    @Test
    void invoicePaymentRequiresMatchingInvoiceUsesInvoiceTotalAndMarksInvoicePaidOnCallback() {
        UUID ownerId = UUID.randomUUID();
        UUID tenantId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID contractId = UUID.randomUUID();
        UUID invoiceId = UUID.randomUUID();

        RentalContract contract = contract(contractId, listingId, tenantId, BigDecimal.valueOf(2_500_000));
        Listing listing = listing(listingId, ownerId, "Phòng trọ");
        Invoice invoice = invoice(invoiceId, contractId, "2026-12", BigDecimal.valueOf(2_765_000));

        when(contracts.lockById(contractId)).thenReturn(Optional.of(contract));
        when(listings.findById(listingId)).thenReturn(Optional.of(listing));

        // Missing invoiceId -> 400 VALIDATION_ERROR
        var missingInvoice = new CreatePaymentRequest(
                contractId, PaymentTransaction.Type.INVOICE, null, null, null, "inv-key-missing");
        assertThatThrownBy(() -> service().create(tenantId, missingInvoice, "127.0.0.1"))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.VALIDATION_ERROR);

        // Invoice belonging to another contract -> 404 INVOICE_NOT_FOUND
        UUID otherInvoiceId = UUID.randomUUID();
        Invoice otherInvoice = invoice(otherInvoiceId, UUID.randomUUID(), "2026-12", BigDecimal.valueOf(2_765_000));
        when(invoices.lockById(otherInvoiceId)).thenReturn(Optional.of(otherInvoice));
        var foreignInvoice = new CreatePaymentRequest(
                contractId, PaymentTransaction.Type.INVOICE, otherInvoiceId, null, null, "inv-key-other");
        assertThatThrownBy(() -> service().create(tenantId, foreignInvoice, "127.0.0.1"))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.INVOICE_NOT_FOUND);

        // Mismatched amount -> 400 VALIDATION_ERROR
        when(invoices.lockById(invoiceId)).thenReturn(Optional.of(invoice));
        var wrongAmount = new CreatePaymentRequest(
                contractId, PaymentTransaction.Type.INVOICE, invoiceId, BigDecimal.valueOf(2_500_000), null, "inv-key-bad");
        assertThatThrownBy(() -> service().create(tenantId, wrongAmount, "127.0.0.1"))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.VALIDATION_ERROR);

        // Omitted amount resolves authoritative invoice total (2.765.000, NOT 2.500.000 room rent)
        when(payments.findByPayerIdAndIdempotencyKey(tenantId, "inv-key-1")).thenReturn(Optional.empty());
        when(payments.existsByInvoiceIdAndStatus(invoiceId, PaymentTransaction.Status.SUCCEEDED)).thenReturn(false);
        when(payments.existsByInvoiceIdAndStatus(invoiceId, PaymentTransaction.Status.PENDING)).thenReturn(false);
        when(payments.saveAndFlush(any(PaymentTransaction.class))).thenAnswer(inv -> {
            PaymentTransaction saved = inv.getArgument(0);
            ReflectionTestUtils.setField(saved, "id", UUID.randomUUID());
            return saved;
        });

        var createInvoiceTx = new CreatePaymentRequest(
                contractId, PaymentTransaction.Type.INVOICE, invoiceId, null, null, "inv-key-1");
        var created = service().create(tenantId, createInvoiceTx, "127.0.0.1");
        assertThat(created.created()).isTrue();
        assertThat(created.transaction().amount()).isEqualByComparingTo("2765000");
        assertThat(created.transaction().invoiceId()).isEqualTo(invoiceId);

        // Callback locks contracts -> invoices -> payments and updates Invoice to PAID + paidAt
        PaymentTransaction tx = new PaymentTransaction();
        ReflectionTestUtils.setField(tx, "id", created.transaction().id());
        tx.setContractId(contractId);
        tx.setInvoiceId(invoiceId);
        tx.setListingId(listingId);
        tx.setType(PaymentTransaction.Type.INVOICE);
        tx.setAmount(BigDecimal.valueOf(2_765_000));
        tx.setStatus(PaymentTransaction.Status.PENDING);
        tx.setProviderRef("RFU_INV_1");

        clearInvocations(contracts, invoices, payments);
        when(payments.findCallbackTargetByProviderRef("RFU_INV_1"))
                .thenReturn(Optional.of(callbackTarget(contractId, invoiceId)));
        when(payments.lockByProviderRef("RFU_INV_1")).thenReturn(Optional.of(tx));

        Map<String, String> signed = signer.buildSignedCallbackParams(
                "RFU_INV_1", BigDecimal.valueOf(2_765_000), "00", "14567890");
        var callbackResult = service().handleVnpayCallback(signed);
        assertThat(callbackResult.rspCode()).isEqualTo("00");
        assertThat(callbackResult.transaction().status()).isEqualTo("SUCCEEDED");
        assertThat(invoice.getStatus()).isEqualTo(Invoice.Status.PAID);
        assertThat(invoice.getPaidAt()).isNotNull();

        InOrder order = inOrder(contracts, invoices, payments);
        order.verify(contracts).lockById(contractId);
        order.verify(invoices).lockById(invoiceId);
        order.verify(payments).lockByProviderRef("RFU_INV_1");
        order.verify(invoices).flush();
        order.verify(payments).flush();
    }

    @Test
    void vnpayCallbackRejectsTamperedSignatureAndNeverRecordsSecondSucceededDeposit() {
        UUID contractId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        PaymentTransaction tx = new PaymentTransaction();
        ReflectionTestUtils.setField(tx, "id", UUID.randomUUID());
        tx.setContractId(contractId);
        tx.setListingId(listingId);
        tx.setType(PaymentTransaction.Type.DEPOSIT);
        tx.setAmount(BigDecimal.valueOf(3_000_000));
        tx.setStatus(PaymentTransaction.Status.PENDING);
        tx.setProviderRef("RFU_DUP_DEP");

        // Invalid signature -> 97
        var bad = service().handleVnpayCallback(Map.of(
                "vnp_TxnRef", "RFU_DUP_DEP",
                "vnp_Amount", "300000000",
                "vnp_ResponseCode", "00",
                "vnp_SecureHash", "tampered"));
        assertThat(bad.rspCode()).isEqualTo("97");
        verify(payments, never()).flush();

        // Even if a duplicate PENDING deposit callback arrives, contract lock + SUCCEEDED check rejects it
        when(payments.findCallbackTargetByProviderRef("RFU_DUP_DEP"))
                .thenReturn(Optional.of(callbackTarget(contractId, null)));
        when(contracts.lockById(contractId)).thenReturn(Optional.empty());
        when(payments.lockByProviderRef("RFU_DUP_DEP")).thenReturn(Optional.of(tx));
        when(listings.findById(listingId)).thenReturn(Optional.empty());
        when(payments.existsByContractIdAndTypeAndStatus(
                contractId, PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.SUCCEEDED)).thenReturn(true);

        Map<String, String> signed = signer.buildSignedCallbackParams(
                "RFU_DUP_DEP", BigDecimal.valueOf(3_000_000), "00", "999999");
        var rejected = service().handleVnpayCallback(signed);
        assertThat(rejected.rspCode()).isEqualTo("02");
        assertThat(rejected.transaction().status()).isEqualTo("FAILED");
    }

    private PaymentService service() {
        return new PaymentServiceImpl(payments, contracts, invoices, listings, signer);
    }

    private RentalContract contract(UUID id, UUID listingId, UUID tenantId, BigDecimal rent) {
        RentalContract c = new RentalContract();
        ReflectionTestUtils.setField(c, "id", id);
        c.setListingId(listingId);
        c.setTenantId(tenantId);
        c.setStartsOn(LocalDate.of(2026, 12, 1));
        c.setMonthlyRent(rent);
        return c;
    }

    private Invoice invoice(UUID id, UUID contractId, String billingMonth, BigDecimal totalAmount) {
        Invoice inv = new Invoice();
        ReflectionTestUtils.setField(inv, "id", id);
        inv.setContractId(contractId);
        inv.setBillingMonth(billingMonth);
        inv.setTotalAmount(totalAmount);
        inv.setStatus(Invoice.Status.UNPAID);
        return inv;
    }

    private PaymentTransactionRepository.CallbackTarget callbackTarget(UUID contractId, UUID invoiceId) {
        return new PaymentTransactionRepository.CallbackTarget() {
            @Override
            public UUID getContractId() {
                return contractId;
            }

            @Override
            public UUID getInvoiceId() {
                return invoiceId;
            }
        };
    }

    private Listing listing(UUID id, UUID ownerId, String title) {
        Listing l = new Listing();
        ReflectionTestUtils.setField(l, "id", id);
        l.setOwnerId(ownerId);
        l.setTitle(title);
        return l;
    }
}
