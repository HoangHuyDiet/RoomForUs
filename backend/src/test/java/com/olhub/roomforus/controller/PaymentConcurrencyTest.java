package com.olhub.roomforus.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.PaymentTransaction;
import com.olhub.roomforus.entity.RentalContract;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.repository.InvoiceRepository;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.PaymentTransactionRepository;
import com.olhub.roomforus.repository.RentalContractRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.security.JwtService;
import com.olhub.roomforus.service.payment.VnpaySigner;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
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
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(properties = {
        "app.storage.enabled=false",
        "app.vnpay.hash-secret=test-only-payment-secret"
})
@AutoConfigureMockMvc
class PaymentConcurrencyTest {

    @Autowired private MockMvc http;
    @Autowired private ObjectMapper json;
    @Autowired private UserRepository users;
    @Autowired private ListingRepository listings;
    @Autowired private RentalContractRepository contracts;
    @Autowired private InvoiceRepository invoices;
    @Autowired private PaymentTransactionRepository payments;
    @Autowired private VnpaySigner vnpay;
    @Autowired private JwtService jwt;

    @Test
    @Transactional
    void onlyVerifiedIpnCanSettleAnInvoiceWhenSimulationIsDisabledByDefault() throws Exception {
        UUID ownerId = createUser("Owner");
        UUID tenantId = createUser("Tenant");
        var contract = createContract(createListing(ownerId).getId(), tenantId, BigDecimal.valueOf(3_000_000));
        String token = "Bearer " + jwt.issueToken(tenantId);
        String invoice = http.perform(post("/api/v1/rental-contracts/{id}/invoices", contract.getId())
                        .header("Authorization", "Bearer " + jwt.issueToken(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"billingMonth":"2026-12","roomRent":3000000,
                                 "electricStart":0,"electricEnd":80,"electricUnitPrice":3500,
                                 "waterStart":0,"waterEnd":6,"waterUnitPrice":15000}
                                """))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String invoiceId = json.readTree(invoice).path("data").path("id").asText();
        String payment = http.perform(post("/api/v1/payments")
                        .header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"contractId":"%s","type":"INVOICE","invoiceId":"%s",
                                 "idempotencyKey":"default-simulation-off"}
                                """.formatted(contract.getId(), invoiceId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.simulationEnabled").value(false))
                .andReturn().getResponse().getContentAsString();
        var tx = json.readTree(payment).path("data");
        String id = tx.path("id").asText();

        http.perform(post("/api/v1/payments/{id}/vnpay/callback", id)
                        .header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"responseCode\":\"00\",\"transactionNo\":\"VNP_OK_INV\"}"))
                .andExpect(status().isNotFound());

        var signed = vnpay.buildSignedCallbackParams(
                tx.path("providerRef").asText(), tx.path("amount").decimalValue(), "00", "TEST_IPN");
        var invalid = get("/api/v1/payments/vnpay/ipn");
        signed.forEach((key, value) -> invalid.param(key, key.equals("vnp_SecureHash") ? "invalid" : value));
        http.perform(invalid).andExpect(jsonPath("$.RspCode").value("97"));
        http.perform(get("/api/v1/payments/{id}", id).header("Authorization", token))
                .andExpect(jsonPath("$.data.status").value("PENDING"));
        http.perform(get("/api/v1/invoices/{id}", invoiceId).header("Authorization", token))
                .andExpect(jsonPath("$.data.status").value("UNPAID"))
                .andExpect(jsonPath("$.data.paidAt").doesNotExist());

        var ipn = get("/api/v1/payments/vnpay/ipn");
        signed.forEach((key, value) -> ipn.param(key, value));
        http.perform(ipn).andExpect(jsonPath("$.RspCode").value("00"));
        http.perform(get("/api/v1/payments/{id}", id).header("Authorization", token))
                .andExpect(jsonPath("$.data.status").value("SUCCEEDED"));
        http.perform(get("/api/v1/invoices/{id}", invoiceId).header("Authorization", token))
                .andExpect(jsonPath("$.data.status").value("PAID"))
                .andExpect(jsonPath("$.data.paidAt").isNotEmpty());
    }

    @Test
    void concurrentDepositCreatesAndCallbacksRecordOnlyOneSucceededDepositPerContract() throws Exception {
        UUID ownerId = null;
        UUID tenantId = null;
        UUID listingId = null;
        UUID contractId = null;
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            ownerId = createUser("Concurrent Owner");
            tenantId = createUser("Concurrent Tenant");
            listingId = createListing(ownerId).getId();
            contractId = createContract(listingId, tenantId, BigDecimal.valueOf(3_000_000)).getId();
            String token = "Bearer " + jwt.issueToken(tenantId);

            // 1. Two concurrent DEPOSIT creations with DIFFERENT idempotencyKeys -> strictly 1 succeeds (201), 1 gets 409
            CountDownLatch createReady = new CountDownLatch(2);
            CountDownLatch createStart = new CountDownLatch(1);
            UUID finalContractId = contractId;
            Callable<Integer> create1 = () -> {
                createReady.countDown();
                assertThat(createStart.await(5, TimeUnit.SECONDS)).isTrue();
                return http.perform(post("/api/v1/payments")
                                .header("Authorization", token)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {
                                          "contractId": "%s",
                                          "type": "DEPOSIT",
                                          "amount": 3000000,
                                          "idempotencyKey": "concurrent-dep-a"
                                        }
                                        """.formatted(finalContractId)))
                        .andReturn().getResponse().getStatus();
            };
            Callable<Integer> create2 = () -> {
                createReady.countDown();
                assertThat(createStart.await(5, TimeUnit.SECONDS)).isTrue();
                return http.perform(post("/api/v1/payments")
                                .header("Authorization", token)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {
                                          "contractId": "%s",
                                          "type": "DEPOSIT",
                                          "amount": 3000000,
                                          "idempotencyKey": "concurrent-dep-b"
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
            assertThat(pendingDeposit.getStatus()).isEqualTo(PaymentTransaction.Status.PENDING);

            // 2. Two concurrent signed IPN callbacks for that deposit -> one 00, one 02, strictly 1 SUCCEEDED row
            Map<String, String> signed = vnpay.buildSignedCallbackParams(
                    pendingDeposit.getProviderRef(), BigDecimal.valueOf(3_000_000), "00", "VNP_CONC_1");
            CountDownLatch cbReady = new CountDownLatch(2);
            CountDownLatch cbStart = new CountDownLatch(1);
            Callable<String> callbackTask = () -> {
                cbReady.countDown();
                assertThat(cbStart.await(5, TimeUnit.SECONDS)).isTrue();
                var req = get("/api/v1/payments/vnpay/ipn");
                for (var entry : signed.entrySet()) {
                    req.param(entry.getKey(), entry.getValue());
                }
                String body = http.perform(req).andExpect(status().isOk())
                        .andReturn().getResponse().getContentAsString();
                return json.readTree(body).path("RspCode").asText();
            };

            List<Future<String>> cbFutures = List.of(pool.submit(callbackTask), pool.submit(callbackTask));
            assertThat(cbReady.await(5, TimeUnit.SECONDS)).isTrue();
            cbStart.countDown();

            List<String> rspCodes = new ArrayList<>();
            for (Future<String> future : cbFutures) {
                rspCodes.add(future.get(15, TimeUnit.SECONDS));
            }
            assertThat(rspCodes).containsExactlyInAnyOrder("00", "02");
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
            if (tenantId != null) users.deleteById(tenantId);
            if (ownerId != null) users.deleteById(ownerId);
        }
    }

    private Listing createListing(UUID ownerId) {
        Listing l = new Listing();
        l.setOwnerId(ownerId);
        l.setTitle("Concurrent Studio");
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
        u.setEmail("conc-pay-" + UUID.randomUUID() + "@pay.test");
        u.setPasswordHash("unused");
        return users.saveAndFlush(u).getId();
    }
}
