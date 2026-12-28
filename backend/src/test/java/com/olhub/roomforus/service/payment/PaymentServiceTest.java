package com.olhub.roomforus.service.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.when;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.CreatePaymentRequest;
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
import com.olhub.roomforus.service.payment.impl.PaymentServiceImpl;
import java.math.BigDecimal;
import java.time.LocalDate;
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
    @Mock private UserRepository users;
    @Mock private PaymentQrService paymentQrs;
    @Mock private InvoiceServiceImpl invoiceMapper;

    @Test
    void createsPendingQrDepositReturnsSameOnRetryBlocksSecondPendingAndRequiresOwnerQr() {
        UUID ownerId = UUID.randomUUID();
        UUID tenantId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID contractId = UUID.randomUUID();
        UUID qrId = UUID.randomUUID();

        RentalContract contract = contract(contractId, listingId, tenantId, BigDecimal.valueOf(3_000_000));
        Listing listing = listing(listingId, ownerId, "Phòng đẹp");
        User ownerWithoutQr = user(ownerId, "Chủ phòng", "+84912345678", null);
        User ownerWithQr = user(ownerId, "Chủ phòng", "+84912345678", qrId);
        User tenant = user(tenantId, "Người thuê", null, null);

        when(contracts.lockById(contractId)).thenReturn(Optional.of(contract));
        when(listings.findById(listingId)).thenReturn(Optional.of(listing));
        when(users.findById(tenantId)).thenReturn(Optional.of(tenant));
        when(payments.findByPayerIdAndIdempotencyKey(tenantId, "key-1")).thenReturn(Optional.empty());

        // Owner without QR -> 400 PAYMENT_OWNER_QR_MISSING
        when(users.findById(ownerId)).thenReturn(Optional.of(ownerWithoutQr));
        var input = new CreatePaymentRequest(
                contractId, PaymentTransaction.Type.DEPOSIT, null, BigDecimal.valueOf(3_000_000), "Đặt cọc", "key-1");
        assertThatThrownBy(() -> service().create(tenantId, input))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.PAYMENT_OWNER_QR_MISSING);

        // Owner with QR -> 201 PENDING_CONFIRMATION with BANK_QR and paymentQrUrl
        when(users.findById(ownerId)).thenReturn(Optional.of(ownerWithQr));
        when(payments.existsByContractIdAndTypeAndStatus(
                contractId, PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.SUCCEEDED)).thenReturn(false);
        when(payments.existsByContractIdAndTypeAndStatus(
                contractId, PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.PENDING_CONFIRMATION))
                .thenReturn(false);
        when(payments.saveAndFlush(any(PaymentTransaction.class))).thenAnswer(inv -> {
            PaymentTransaction tx = inv.getArgument(0);
            ReflectionTestUtils.setField(tx, "id", UUID.randomUUID());
            return tx;
        });
        when(paymentQrs.publicUrl(qrId)).thenReturn("http://127.0.0.1:8080/api/v1/payment-qrs/" + qrId);

        var first = service().create(tenantId, input);
        assertThat(first.created()).isTrue();
        assertThat(first.transaction().status()).isEqualTo("PENDING_CONFIRMATION");
        assertThat(first.transaction().provider()).isEqualTo("BANK_QR");
        assertThat(first.transaction().paymentQrUrl()).endsWith("/" + qrId);

        // Retry with same idempotencyKey returns same transaction
        PaymentTransaction existing = new PaymentTransaction();
        ReflectionTestUtils.setField(existing, "id", first.transaction().id());
        existing.setPayerId(tenantId);
        existing.setRecipientId(ownerId);
        existing.setContractId(contractId);
        existing.setListingId(listingId);
        existing.setPaymentQrId(qrId);
        existing.setType(PaymentTransaction.Type.DEPOSIT);
        existing.setAmount(BigDecimal.valueOf(3_000_000));
        existing.setDescription("Đặt cọc");
        existing.setStatus(PaymentTransaction.Status.PENDING_CONFIRMATION);
        existing.setProvider("BANK_QR");
        existing.setIdempotencyKey("key-1");
        existing.setProviderRef(first.transaction().providerRef());

        when(payments.findByPayerIdAndIdempotencyKey(tenantId, "key-1")).thenReturn(Optional.of(existing));
        var second = service().create(tenantId, input);
        assertThat(second.created()).isFalse();
        assertThat(second.transaction().id()).isEqualTo(first.transaction().id());

        // Different amount with same idempotencyKey -> 409 PAYMENT_IDEMPOTENCY_CONFLICT
        var conflictInput = new CreatePaymentRequest(
                contractId, PaymentTransaction.Type.DEPOSIT, null, BigDecimal.valueOf(5_000_000), "Khác", "key-1");
        assertThatThrownBy(() -> service().create(tenantId, conflictInput))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.PAYMENT_IDEMPOTENCY_CONFLICT);

        // New key while PENDING_CONFIRMATION exists -> 409 PAYMENT_PENDING_EXISTS
        when(payments.findByPayerIdAndIdempotencyKey(tenantId, "key-2")).thenReturn(Optional.empty());
        when(payments.existsByContractIdAndTypeAndStatus(
                contractId, PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.PENDING_CONFIRMATION))
                .thenReturn(true);
        var dupDeposit = new CreatePaymentRequest(
                contractId, PaymentTransaction.Type.DEPOSIT, null, BigDecimal.valueOf(3_000_000), "Cọc 2", "key-2");
        assertThatThrownBy(() -> service().create(tenantId, dupDeposit))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.PAYMENT_PENDING_EXISTS);
    }

    @Test
    void invoiceQrPaymentTransitionsPendingThenNotReceivedThenPaidWithCanonicalLockOrder() {
        UUID ownerId = UUID.randomUUID();
        UUID tenantId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID contractId = UUID.randomUUID();
        UUID invoiceId = UUID.randomUUID();
        UUID qrId = UUID.randomUUID();

        RentalContract contract = contract(contractId, listingId, tenantId, BigDecimal.valueOf(2_500_000));
        Listing listing = listing(listingId, ownerId, "Phòng trọ");
        User owner = user(ownerId, "Chủ phòng", "+84912345678", qrId);
        User tenant = user(tenantId, "Người thuê", null, null);
        Invoice invoice = invoice(invoiceId, contractId, "2026-12", BigDecimal.valueOf(2_765_000), qrId);

        when(contracts.lockById(contractId)).thenReturn(Optional.of(contract));
        when(listings.findById(listingId)).thenReturn(Optional.of(listing));
        when(users.findById(ownerId)).thenReturn(Optional.of(owner));
        when(users.findById(tenantId)).thenReturn(Optional.of(tenant));
        when(invoices.lockById(invoiceId)).thenReturn(Optional.of(invoice));
        when(payments.findByPayerIdAndIdempotencyKey(tenantId, "inv-key-1")).thenReturn(Optional.empty());
        when(payments.existsByInvoiceIdAndStatus(invoiceId, PaymentTransaction.Status.SUCCEEDED)).thenReturn(false);
        when(payments.existsByInvoiceIdAndStatus(invoiceId, PaymentTransaction.Status.PENDING_CONFIRMATION))
                .thenReturn(false);
        UUID txId = UUID.randomUUID();
        when(payments.saveAndFlush(any(PaymentTransaction.class))).thenAnswer(inv -> {
            PaymentTransaction tx = inv.getArgument(0);
            ReflectionTestUtils.setField(tx, "id", txId);
            return tx;
        });

        // Tenant marks invoice paid (omitted amount -> resolves authoritative 2.765.000)
        var created = service().create(tenantId, new CreatePaymentRequest(
                contractId, PaymentTransaction.Type.INVOICE, invoiceId, null, null, "inv-key-1"));
        assertThat(created.created()).isTrue();
        assertThat(created.transaction().amount()).isEqualByComparingTo("2765000");
        assertThat(created.transaction().status()).isEqualTo("PENDING_CONFIRMATION");
        assertThat(invoice.getStatus()).isEqualTo(Invoice.Status.PENDING_CONFIRMATION);
        assertThat(invoice.getPaymentReportedAt()).isNotNull();

        PaymentTransaction tx = new PaymentTransaction();
        ReflectionTestUtils.setField(tx, "id", txId);
        tx.setPayerId(tenantId);
        tx.setRecipientId(ownerId);
        tx.setContractId(contractId);
        tx.setInvoiceId(invoiceId);
        tx.setListingId(listingId);
        tx.setPaymentQrId(qrId);
        tx.setType(PaymentTransaction.Type.INVOICE);
        tx.setAmount(BigDecimal.valueOf(2_765_000));
        tx.setStatus(PaymentTransaction.Status.PENDING_CONFIRMATION);

        when(payments.findTargetById(txId)).thenReturn(Optional.of(target(contractId, invoiceId)));
        when(payments.lockById(txId)).thenReturn(Optional.of(tx));

        // Tenant cannot confirm own payment -> 403
        assertThatThrownBy(() -> service().confirm(tenantId, txId))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.FORBIDDEN);

        // Owner marks NOT_RECEIVED with feedback
        var rejected = service().reject(ownerId, txId, "Chưa thấy tiền vào VCB");
        assertThat(rejected.status()).isEqualTo("NOT_RECEIVED");
        assertThat(invoice.getStatus()).isEqualTo(Invoice.Status.NOT_RECEIVED);
        assertThat(invoice.getPaymentFeedback()).isEqualTo("Chưa thấy tiền vào VCB");

        // Owner later confirms PAID (canonical lock order: contracts -> invoices -> payments)
        clearInvocations(contracts, invoices, payments);
        var confirmed = service().confirm(ownerId, txId);
        assertThat(confirmed.status()).isEqualTo("SUCCEEDED");
        assertThat(invoice.getStatus()).isEqualTo(Invoice.Status.PAID);
        assertThat(invoice.getPaidAt()).isNotNull();

        InOrder order = inOrder(contracts, invoices, payments);
        order.verify(contracts).lockById(contractId);
        order.verify(invoices).lockById(invoiceId);
        order.verify(payments).lockById(txId);

        // Cannot reject an already confirmed payment
        assertThatThrownBy(() -> service().reject(ownerId, txId, "Late reject"))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.INVALID_STATUS_TRANSITION);
    }

    private PaymentService service() {
        return new PaymentServiceImpl(payments, contracts, invoices, listings, users, paymentQrs, invoiceMapper);
    }

    private PaymentTransactionRepository.TransactionTarget target(UUID contractId, UUID invoiceId) {
        return new PaymentTransactionRepository.TransactionTarget() {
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

    private RentalContract contract(UUID id, UUID listingId, UUID tenantId, BigDecimal rent) {
        RentalContract c = new RentalContract();
        ReflectionTestUtils.setField(c, "id", id);
        c.setListingId(listingId);
        c.setTenantId(tenantId);
        c.setStartsOn(LocalDate.of(2026, 12, 1));
        c.setMonthlyRent(rent);
        return c;
    }

    private Invoice invoice(UUID id, UUID contractId, String billingMonth, BigDecimal totalAmount, UUID qrId) {
        Invoice inv = new Invoice();
        ReflectionTestUtils.setField(inv, "id", id);
        inv.setContractId(contractId);
        inv.setBillingMonth(billingMonth);
        inv.setTotalAmount(totalAmount);
        inv.setPaymentQrId(qrId);
        inv.setStatus(Invoice.Status.UNPAID);
        return inv;
    }

    private Listing listing(UUID id, UUID ownerId, String title) {
        Listing l = new Listing();
        ReflectionTestUtils.setField(l, "id", id);
        l.setOwnerId(ownerId);
        l.setTitle(title);
        return l;
    }

    private User user(UUID id, String fullName, String phone, UUID paymentQrId) {
        User u = new User();
        ReflectionTestUtils.setField(u, "id", id);
        u.setFullName(fullName);
        u.setPhone(phone);
        u.setPaymentQrId(paymentQrId);
        return u;
    }
}
