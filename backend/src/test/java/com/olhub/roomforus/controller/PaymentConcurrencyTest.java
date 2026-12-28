package com.olhub.roomforus.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.PaymentTransaction;
import com.olhub.roomforus.entity.RentalContract;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.repository.InvoiceRepository;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.PaymentQrImageRepository;
import com.olhub.roomforus.repository.PaymentTransactionRepository;
import com.olhub.roomforus.repository.RentalContractRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.security.JwtService;
import com.olhub.roomforus.service.payment.PaymentQrService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(properties = "app.storage.enabled=false")
@AutoConfigureMockMvc
class PaymentConcurrencyTest {

    private static final String SAMPLE_QR_BASE64 =
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

    @Autowired private MockMvc http;
    @Autowired private UserRepository users;
    @Autowired private ListingRepository listings;
    @Autowired private RentalContractRepository contracts;
    @Autowired private InvoiceRepository invoices;
    @Autowired private PaymentTransactionRepository payments;
    @Autowired private PaymentQrImageRepository qrImages;
    @Autowired private PaymentQrService paymentQrs;
    @Autowired private JwtService jwt;

    @Test
    void concurrentDepositCreatesAndConfirmationsRecordOnlyOneSucceededDepositPerContract() throws Exception {
        UUID ownerId = null;
        UUID tenantId = null;
        UUID listingId = null;
        UUID contractId = null;
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            ownerId = createUser("Concurrent QR Owner");
            UUID qrId = paymentQrs.saveFromBase64(ownerId, SAMPLE_QR_BASE64);
            User owner = users.findById(ownerId).orElseThrow();
            owner.setPaymentQrId(qrId);
            users.saveAndFlush(owner);

            tenantId = createUser("Concurrent QR Tenant");
            listingId = createListing(ownerId).getId();
            contractId = createContract(listingId, tenantId, BigDecimal.valueOf(3_000_000)).getId();
            String tenantToken = "Bearer " + jwt.issueToken(tenantId);
            String ownerToken = "Bearer " + jwt.issueToken(ownerId);

            // 1. Two concurrent DEPOSIT creations with DIFFERENT idempotencyKeys -> strictly 1 gets 201, 1 gets 409
            CountDownLatch createReady = new CountDownLatch(2);
            CountDownLatch createStart = new CountDownLatch(1);
            UUID finalContractId = contractId;
            Callable<Integer> create1 = () -> {
                createReady.countDown();
                assertThat(createStart.await(5, TimeUnit.SECONDS)).isTrue();
                return http.perform(post("/api/v1/payments")
                                .header("Authorization", tenantToken)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {
                                          "contractId": "%s",
                                          "type": "DEPOSIT",
                                          "amount": 3000000,
                                          "idempotencyKey": "concurrent-qr-dep-a"
                                        }
                                        """.formatted(finalContractId)))
                        .andReturn().getResponse().getStatus();
            };
            Callable<Integer> create2 = () -> {
                createReady.countDown();
                assertThat(createStart.await(5, TimeUnit.SECONDS)).isTrue();
                return http.perform(post("/api/v1/payments")
                                .header("Authorization", tenantToken)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {
                                          "contractId": "%s",
                                          "type": "DEPOSIT",
                                          "amount": 3000000,
                                          "idempotencyKey": "concurrent-qr-dep-b"
                                        }
                                        """.formatted(finalContractId)))
                        .andReturn().getResponse().getStatus();
            };

            List<Future<Integer>> createFutures = List.of(pool.submit(create1), pool.submit(create2));
            assertThat(createReady.await(5, TimeUnit.SECONDS)).isTrue();
            createStart.countDown();

            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> future : createFutures) {
                statuses.add(future.get(15, TimeUnit.SECONDS));
            }
            assertThat(statuses).containsExactlyInAnyOrder(201, 409);

            List<PaymentTransaction> contractTxs = payments.findByContractIdOrderByCreatedAtDescIdDesc(contractId);
            assertThat(contractTxs).hasSize(1);
            PaymentTransaction pendingDeposit = contractTxs.getFirst();
            assertThat(pendingDeposit.getStatus()).isEqualTo(PaymentTransaction.Status.PENDING_CONFIRMATION);

            // 2. Two concurrent Owner confirm calls -> both return 200 idempotently, strictly 1 SUCCEEDED deposit
            CountDownLatch confirmReady = new CountDownLatch(2);
            CountDownLatch confirmStart = new CountDownLatch(1);
            Callable<Integer> confirmTask = () -> {
                confirmReady.countDown();
                assertThat(confirmStart.await(5, TimeUnit.SECONDS)).isTrue();
                return http.perform(post("/api/v1/payments/" + pendingDeposit.getId() + "/confirm")
                                .header("Authorization", ownerToken))
                        .andReturn().getResponse().getStatus();
            };

            List<Future<Integer>> confirmFutures = List.of(pool.submit(confirmTask), pool.submit(confirmTask));
            assertThat(confirmReady.await(5, TimeUnit.SECONDS)).isTrue();
            confirmStart.countDown();

            for (Future<Integer> future : confirmFutures) {
                assertThat(future.get(15, TimeUnit.SECONDS)).isEqualTo(200);
            }
            assertThat(payments.countByContractIdAndTypeAndStatus(
                    contractId, PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.SUCCEEDED)).isEqualTo(1);
        } finally {
            pool.shutdownNow();
            if (contractId != null) {
                payments.deleteAll(payments.findByContractIdOrderByCreatedAtDescIdDesc(contractId));
                invoices.deleteAll(invoices.findByContractIdOrderByBillingMonthDescCreatedAtDesc(contractId));
                contracts.deleteById(contractId);
            }
            if (listingId != null) listings.deleteById(listingId);
            if (ownerId != null) {
                users.findById(ownerId).ifPresent(u -> {
                    u.setPaymentQrId(null);
                    users.saveAndFlush(u);
                });
                qrImages.deleteAll(qrImages.findByOwnerId(ownerId));
            }
            if (tenantId != null) users.deleteById(tenantId);
            if (ownerId != null) users.deleteById(ownerId);
        }
    }

    private Listing createListing(UUID ownerId) {
        Listing l = new Listing();
        l.setOwnerId(ownerId);
        l.setTitle("Concurrent QR Studio");
        l.setDescription("Mô tả");
        l.setProvinceCity("TP. Hồ Chí Minh");
        l.setWardCommune("Linh Trung");
        l.setStreetAddress("12 Đường 8");
        l.setMonthlyRent(BigDecimal.valueOf(3_000_000));
        l.setAreaM2(BigDecimal.valueOf(25));
        l.setMaxOccupants(2);
        l.setFurnished(true);
        l.setPetsAllowed(false);
        l.setStatus(Listing.Status.PUBLISHED);
        return listings.saveAndFlush(l);
    }

    private RentalContract createContract(UUID listingId, UUID tenantId, BigDecimal rent) {
        RentalContract c = new RentalContract();
        c.setListingId(listingId);
        c.setTenantId(tenantId);
        c.setStartsOn(LocalDate.of(2026, 12, 1));
        c.setMonthlyRent(rent);
        return contracts.saveAndFlush(c);
    }

    private UUID createUser(String fullName) {
        User u = new User();
        u.setFullName(fullName);
        u.setEmail("conc-qr-" + UUID.randomUUID() + "@pay.test");
        u.setPasswordHash("unused");
        return users.saveAndFlush(u).getId();
    }
}
