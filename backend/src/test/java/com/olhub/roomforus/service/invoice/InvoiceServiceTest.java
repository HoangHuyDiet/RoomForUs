package com.olhub.roomforus.service.invoice;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.CreateInvoiceRequest;
import com.olhub.roomforus.entity.Invoice;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.RentalContract;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.InvoiceRepository;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.RentalContractRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.service.invoice.impl.InvoiceServiceImpl;
import com.olhub.roomforus.service.payment.PaymentQrService;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class InvoiceServiceTest {

    @Mock private InvoiceRepository invoices;
    @Mock private RentalContractRepository contracts;
    @Mock private ListingRepository listings;
    @Mock private UserRepository users;
    @Mock private PaymentQrService paymentQrs;

    @Test
    void createsInvoiceWithOwnerQrAndComputesUtilitiesAndTotalOnBackend() {
        UUID ownerId = UUID.randomUUID();
        UUID tenantId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID contractId = UUID.randomUUID();
        UUID qrId = UUID.randomUUID();

        RentalContract contract = contract(contractId, listingId, tenantId, BigDecimal.valueOf(3_000_000), null);
        Listing listing = listing(listingId, ownerId, "Studio gần trường");
        User owner = user(ownerId, "Chủ nhà", qrId);
        User tenant = user(tenantId, "Minh Anh", null);

        when(contracts.lockById(contractId)).thenReturn(Optional.of(contract));
        when(listings.findById(listingId)).thenReturn(Optional.of(listing));
        when(invoices.existsByContractIdAndBillingMonth(contractId, "2026-12")).thenReturn(false);
        when(users.findById(ownerId)).thenReturn(Optional.of(owner));
        when(invoices.saveAndFlush(any(Invoice.class))).thenAnswer(inv -> inv.getArgument(0));
        when(users.findById(tenantId)).thenReturn(Optional.of(tenant));
        when(paymentQrs.publicUrl(qrId)).thenReturn("http://127.0.0.1:8080/api/v1/payment-qrs/" + qrId);

        var input = new CreateInvoiceRequest(
                "2026-12", null, 100, 150, BigDecimal.valueOf(3_500),
                20, 26, BigDecimal.valueOf(15_000), LocalDate.of(2027, 1, 5), "Đóng trước ngày 5");

        var result = service().create(ownerId, contractId, input);

        assertThat(result.roomRent()).isEqualByComparingTo("3000000");
        assertThat(result.electricUsage()).isEqualTo(50);
        assertThat(result.electricAmount()).isEqualByComparingTo("175000");
        assertThat(result.waterUsage()).isEqualTo(6);
        assertThat(result.waterAmount()).isEqualByComparingTo("90000");
        assertThat(result.totalAmount()).isEqualByComparingTo("3265000");
        assertThat(result.status()).isEqualTo("UNPAID");
        assertThat(result.paymentQrUrl()).isEqualTo("http://127.0.0.1:8080/api/v1/payment-qrs/" + qrId);
        assertThat(result.listingTitle()).isEqualTo("Studio gần trường");
        assertThat(result.tenantName()).isEqualTo("Minh Anh");
    }

    @Test
    void rejectsInvoiceCreationWhenOwnerHasNoPaymentQr() {
        UUID ownerId = UUID.randomUUID();
        UUID tenantId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID contractId = UUID.randomUUID();

        RentalContract contract = contract(contractId, listingId, tenantId, BigDecimal.valueOf(2_500_000), null);
        Listing listing = listing(listingId, ownerId, "Phòng chưa có QR");
        User ownerWithoutQr = user(ownerId, "Chủ chưa tải QR", null);

        when(contracts.lockById(contractId)).thenReturn(Optional.of(contract));
        when(listings.findById(listingId)).thenReturn(Optional.of(listing));
        when(invoices.existsByContractIdAndBillingMonth(contractId, "2026-12")).thenReturn(false);
        when(users.findById(ownerId)).thenReturn(Optional.of(ownerWithoutQr));

        var input = new CreateInvoiceRequest(
                "2026-12", null, 10, 20, BigDecimal.valueOf(3_500),
                5, 8, BigDecimal.valueOf(15_000), null, null);

        assertThatThrownBy(() -> service().create(ownerId, contractId, input))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.INVOICE_OWNER_QR_MISSING);
        verify(invoices, never()).saveAndFlush(any());
    }

    @Test
    void rejectsInvalidMeterEndedContractDuplicateMonthAndNonOwner() {
        UUID ownerId = UUID.randomUUID();
        UUID tenantId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID contractId = UUID.randomUUID();

        RentalContract active = contract(contractId, listingId, tenantId, BigDecimal.valueOf(2_500_000), null);
        Listing listing = listing(listingId, ownerId, "Phòng test");

        when(contracts.lockById(contractId)).thenReturn(Optional.of(active));
        when(listings.findById(listingId)).thenReturn(Optional.of(listing));

        var validInput = new CreateInvoiceRequest(
                "2026-12", null, 10, 20, BigDecimal.valueOf(3_500),
                5, 8, BigDecimal.valueOf(15_000), null, null);

        assertThatThrownBy(() -> service().create(tenantId, contractId, validInput))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.FORBIDDEN);

        var badMeter = new CreateInvoiceRequest(
                "2026-12", null, 50, 40, BigDecimal.valueOf(3_500),
                5, 8, BigDecimal.valueOf(15_000), null, null);
        assertThatThrownBy(() -> service().create(ownerId, contractId, badMeter))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.INVOICE_INVALID_METER);

        when(invoices.existsByContractIdAndBillingMonth(contractId, "2026-12")).thenReturn(true);
        assertThatThrownBy(() -> service().create(ownerId, contractId, validInput))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.INVOICE_ALREADY_EXISTS);

        RentalContract ended = contract(contractId, listingId, tenantId, BigDecimal.valueOf(2_500_000), Instant.now());
        when(contracts.lockById(contractId)).thenReturn(Optional.of(ended));
        assertThatThrownBy(() -> service().create(ownerId, contractId, validInput))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.INVALID_STATUS_TRANSITION);
    }

    @Test
    void rejectsBillingMonthBeforeContractStartAndAllowsStartMonthIncludingMidMonthStart() {
        UUID ownerId = UUID.randomUUID();
        UUID tenantId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID contractId = UUID.randomUUID();
        UUID qrId = UUID.randomUUID();

        Listing listing = listing(listingId, ownerId, "Phòng giữa tháng");
        User owner = user(ownerId, "Chủ nhà", qrId);
        User tenant = user(tenantId, "Minh Anh", null);

        RentalContract startOfMonth = contract(
                contractId, listingId, tenantId, LocalDate.of(2026, 12, 1), BigDecimal.valueOf(2_500_000), null);
        when(contracts.lockById(contractId)).thenReturn(Optional.of(startOfMonth));
        when(listings.findById(listingId)).thenReturn(Optional.of(listing));

        var prevMonthInput = new CreateInvoiceRequest(
                "2026-11", null, 10, 20, BigDecimal.valueOf(3_500),
                5, 8, BigDecimal.valueOf(15_000), null, null);
        assertThatThrownBy(() -> service().create(ownerId, contractId, prevMonthInput))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.INVOICE_BILLING_MONTH_BEFORE_START);
        verify(invoices, never()).saveAndFlush(any());

        RentalContract midMonth = contract(
                contractId, listingId, tenantId, LocalDate.of(2026, 12, 15), BigDecimal.valueOf(2_500_000), null);
        when(contracts.lockById(contractId)).thenReturn(Optional.of(midMonth));

        assertThatThrownBy(() -> service().create(ownerId, contractId, prevMonthInput))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.INVOICE_BILLING_MONTH_BEFORE_START);
        verify(invoices, never()).saveAndFlush(any());

        var startMonthInput = new CreateInvoiceRequest(
                "2026-12", null, 10, 20, BigDecimal.valueOf(3_500),
                5, 8, BigDecimal.valueOf(15_000), null, null);
        when(invoices.existsByContractIdAndBillingMonth(contractId, "2026-12")).thenReturn(false);
        when(users.findById(ownerId)).thenReturn(Optional.of(owner));
        when(invoices.saveAndFlush(any(Invoice.class))).thenAnswer(inv -> inv.getArgument(0));
        when(users.findById(tenantId)).thenReturn(Optional.of(tenant));

        var created = service().create(ownerId, contractId, startMonthInput);
        assertThat(created.billingMonth()).isEqualTo("2026-12");
        assertThat(created.totalAmount()).isEqualByComparingTo("2580000");
    }

    @Test
    void blocksOutsiderFromListingContractInvoices() {
        UUID ownerId = UUID.randomUUID();
        UUID tenantId = UUID.randomUUID();
        UUID outsiderId = UUID.randomUUID();
        UUID listingId = UUID.randomUUID();
        UUID contractId = UUID.randomUUID();

        when(contracts.findById(contractId))
                .thenReturn(Optional.of(contract(contractId, listingId, tenantId, BigDecimal.valueOf(2_500_000), null)));
        when(listings.findById(listingId)).thenReturn(Optional.of(listing(listingId, ownerId, "Phòng test")));

        assertThatThrownBy(() -> service().listForContract(outsiderId, contractId))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.FORBIDDEN);
    }

    private InvoiceService service() {
        return new InvoiceServiceImpl(invoices, contracts, listings, users, paymentQrs);
    }

    private RentalContract contract(UUID id, UUID listingId, UUID tenantId, BigDecimal rent, Instant endedAt) {
        return contract(id, listingId, tenantId, LocalDate.of(2026, 12, 1), rent, endedAt);
    }

    private RentalContract contract(
            UUID id, UUID listingId, UUID tenantId, LocalDate startsOn, BigDecimal rent, Instant endedAt) {
        RentalContract c = new RentalContract();
        ReflectionTestUtils.setField(c, "id", id);
        c.setListingId(listingId);
        c.setTenantId(tenantId);
        c.setStartsOn(startsOn);
        c.setMonthlyRent(rent);
        c.setEndedAt(endedAt);
        return c;
    }

    private Listing listing(UUID id, UUID ownerId, String title) {
        Listing l = new Listing();
        ReflectionTestUtils.setField(l, "id", id);
        l.setOwnerId(ownerId);
        l.setTitle(title);
        return l;
    }

    private User user(UUID id, String fullName, UUID paymentQrId) {
        User u = new User();
        ReflectionTestUtils.setField(u, "id", id);
        u.setFullName(fullName);
        u.setPaymentQrId(paymentQrId);
        return u;
    }
}
