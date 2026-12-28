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
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(properties = {
        "app.storage.enabled=false",
        "app.vnpay.hash-secret=test-only-payment-secret",
        "app.vnpay.simulation-enabled=true"
})
@AutoConfigureMockMvc
@Transactional
class PaymentFlowTest {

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
    void preventsDuplicatePendingOrSucceededDepositsAndSupportsRetryAfterFailure() throws Exception {
        UUID ownerId = userId("Chủ phòng");
        UUID tenantId = userId("Người thuê");
        UUID outsiderId = userId("Người ngoài");
        Listing listing = createListing(ownerId);
        RentalContract contract = createContract(listing.getId(), tenantId, BigDecimal.valueOf(3_000_000));

        // 1. Create DEPOSIT #1 -> 201 PENDING
        String depositBody1 = """
                {
                  "contractId": "%s",
                  "type": "DEPOSIT",
                  "amount": 3000000,
                  "description": "Dat coc phong",
                  "idempotencyKey": "deposit-key-1"
                }
                """.formatted(contract.getId());

        String firstResponse = http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(depositBody1))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PENDING"))
                .andExpect(jsonPath("$.data.simulationEnabled").value(true))
                .andExpect(jsonPath("$.data.provider").value("VNPAY_SANDBOX"))
                .andReturn().getResponse().getContentAsString();
        String tx1Id = json.readTree(firstResponse).path("data").path("id").asText();
        String paymentUrl = json.readTree(firstResponse).path("data").path("paymentUrl").asText();
        assertThat(paymentUrl).contains("sandbox.vnpayment.vn").contains("vnp_SecureHash=");

        // 2. Re-sending exact same request returns 200 with SAME id (only 1 DB record)
        http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(depositBody1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(tx1Id));

        // 3. Creating a SECOND DEPOSIT with different idempotencyKey while first is PENDING -> 409 PAYMENT_PENDING_EXISTS
        http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "DEPOSIT",
                                  "amount": 3000000,
                                  "idempotencyKey": "deposit-key-while-pending"
                                }
                                """.formatted(contract.getId())))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PAYMENT_PENDING_EXISTS"));

        // 4. Mark DEPOSIT #1 FAILED -> tenant is allowed to create DEPOSIT #2
        http.perform(post("/api/v1/payments/" + tx1Id + "/vnpay/callback")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"responseCode\":\"24\",\"transactionNo\":\"VNP_CANCEL\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("FAILED"));

        String secondResponse = http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "DEPOSIT",
                                  "amount": 3000000,
                                  "idempotencyKey": "deposit-key-2"
                                }
                                """.formatted(contract.getId())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PENDING"))
                .andReturn().getResponse().getContentAsString();
        String tx2Id = json.readTree(secondResponse).path("data").path("id").asText();
        String providerRef2 = json.readTree(secondResponse).path("data").path("providerRef").asText();

        // 5. Tampered IPN signature rejected (RspCode=97)
        http.perform(get("/api/v1/payments/vnpay/ipn")
                        .param("vnp_TxnRef", providerRef2)
                        .param("vnp_Amount", "300000000")
                        .param("vnp_ResponseCode", "00")
                        .param("vnp_TransactionStatus", "00")
                        .param("vnp_SecureHash", "invalid-hash"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("97"));

        // 6. Valid signed IPN confirms SUCCEEDED (RspCode=00), duplicate IPN returns 02
        Map<String, String> signedSuccess = vnpay.buildSignedCallbackParams(
                providerRef2, BigDecimal.valueOf(3_000_000), "00", "VNP000111");
        var ipnReq = get("/api/v1/payments/vnpay/ipn");
        for (var entry : signedSuccess.entrySet()) ipnReq.param(entry.getKey(), entry.getValue());
        http.perform(ipnReq)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        var dupIpnReq = get("/api/v1/payments/vnpay/ipn");
        for (var entry : signedSuccess.entrySet()) dupIpnReq.param(entry.getKey(), entry.getValue());
        http.perform(dupIpnReq)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("02"));

        assertThat(payments.countByContractIdAndTypeAndStatus(
                contract.getId(), PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.SUCCEEDED)).isEqualTo(1);

        // 7. New DEPOSIT after SUCCEEDED is blocked (409 PAYMENT_ALREADY_COMPLETED)
        http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "DEPOSIT",
                                  "amount": 3000000,
                                  "idempotencyKey": "deposit-key-3"
                                }
                                """.formatted(contract.getId())))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PAYMENT_ALREADY_COMPLETED"));

        // Outsider forbidden
        http.perform(get("/api/v1/payments/" + tx2Id).header("Authorization", bearer(outsiderId)))
                .andExpect(status().isForbidden());
    }

    @Test
    void invoicePaymentUsesInvoiceTotalUpdatesInvoiceToPaidWithPaidAtAndPreventsDoublePayment() throws Exception {
        UUID ownerId = userId("Chủ phòng hóa đơn");
        UUID tenantId = userId("Người thuê hóa đơn");
        UUID otherTenantId = userId("Người thuê khác");
        Listing listing = createListing(ownerId);
        Listing otherListing = createListing(ownerId);
        RentalContract contract = createContract(listing.getId(), tenantId, BigDecimal.valueOf(2_500_000));
        RentalContract otherContract = createContract(otherListing.getId(), otherTenantId, BigDecimal.valueOf(2_500_000));

        // Owner creates invoice: 2.500.000 rent + 50*3.500 (175.000) electric + 6*15.000 (90.000) water = 2.765.000
        String invCreateResp = http.perform(post("/api/v1/rental-contracts/" + contract.getId() + "/invoices")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "billingMonth": "2026-12",
                                  "roomRent": 2500000,
                                  "electricStart": 100,
                                  "electricEnd": 150,
                                  "electricUnitPrice": 3500,
                                  "waterStart": 20,
                                  "waterEnd": 26,
                                  "waterUnitPrice": 15000
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.totalAmount").value(2765000))
                .andExpect(jsonPath("$.data.status").value("UNPAID"))
                .andReturn().getResponse().getContentAsString();
        String invoiceId = json.readTree(invCreateResp).path("data").path("id").asText();

        String foreignInvResp = http.perform(post("/api/v1/rental-contracts/" + otherContract.getId() + "/invoices")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "billingMonth": "2026-12",
                                  "roomRent": 2500000,
                                  "electricStart": 0,
                                  "electricEnd": 10,
                                  "electricUnitPrice": 3500,
                                  "waterStart": 0,
                                  "waterEnd": 2,
                                  "waterUnitPrice": 15000
                                }
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String foreignInvoiceId = json.readTree(foreignInvResp).path("data").path("id").asText();

        // 1. INVOICE without invoiceId -> 400
        http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "INVOICE",
                                  "idempotencyKey": "inv-no-id"
                                }
                                """.formatted(contract.getId())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));

        // 2. INVOICE with foreign contract's invoiceId -> 404
        http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "INVOICE",
                                  "invoiceId": "%s",
                                  "idempotencyKey": "inv-foreign"
                                }
                                """.formatted(contract.getId(), foreignInvoiceId)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("INVOICE_NOT_FOUND"));

        // 3. INVOICE with mismatched amount (room rent 2.500.000 instead of 2.765.000) -> 400
        http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "INVOICE",
                                  "invoiceId": "%s",
                                  "amount": 2500000,
                                  "idempotencyKey": "inv-bad-amt"
                                }
                                """.formatted(contract.getId(), invoiceId)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));

        // 4. INVOICE with invoiceId and OMITTED amount uses invoice total 2.765.000 (NOT 2.500.000 room rent!)
        String invPayResp = http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "INVOICE",
                                  "invoiceId": "%s",
                                  "idempotencyKey": "inv-pay-1"
                                }
                                """.formatted(contract.getId(), invoiceId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.amount").value(2765000))
                .andExpect(jsonPath("$.data.invoiceId").value(invoiceId))
                .andExpect(jsonPath("$.data.status").value("PENDING"))
                .andReturn().getResponse().getContentAsString();
        String invTx1Id = json.readTree(invPayResp).path("data").path("id").asText();

        // 5. Second INVOICE payment while PENDING -> 409 PAYMENT_PENDING_EXISTS
        http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "INVOICE",
                                  "invoiceId": "%s",
                                  "idempotencyKey": "inv-pay-dup-pending"
                                }
                                """.formatted(contract.getId(), invoiceId)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PAYMENT_PENDING_EXISTS"));

        // 6. Failed callback keeps invoice UNPAID and allows retry
        http.perform(post("/api/v1/payments/" + invTx1Id + "/vnpay/callback")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"responseCode\":\"24\",\"transactionNo\":\"VNP_FAIL\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("FAILED"));

        http.perform(get("/api/v1/invoices/" + invoiceId).header("Authorization", bearer(tenantId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("UNPAID"))
                .andExpect(jsonPath("$.data.paidAt").doesNotExist());

        // 7. New attempt succeeds -> Invoice atomically transitions to PAID with paidAt
        String invPay2Resp = http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "INVOICE",
                                  "invoiceId": "%s",
                                  "idempotencyKey": "inv-pay-2"
                                }
                                """.formatted(contract.getId(), invoiceId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.amount").value(2765000))
                .andReturn().getResponse().getContentAsString();
        String invTx2Id = json.readTree(invPay2Resp).path("data").path("id").asText();

        http.perform(post("/api/v1/payments/" + invTx2Id + "/vnpay/callback")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"responseCode\":\"00\",\"transactionNo\":\"VNP_OK_INV\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("SUCCEEDED"));

        http.perform(get("/api/v1/invoices/" + invoiceId).header("Authorization", bearer(tenantId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PAID"))
                .andExpect(jsonPath("$.data.paidAt").isNotEmpty());

        var persistedInvoice = invoices.findById(UUID.fromString(invoiceId)).orElseThrow();
        assertThat(persistedInvoice.getStatus().name()).isEqualTo("PAID");
        assertThat(persistedInvoice.getPaidAt()).isNotNull();

        // 8. Paid invoice rejects new payment attempts with 409 PAYMENT_ALREADY_COMPLETED
        http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "INVOICE",
                                  "invoiceId": "%s",
                                  "idempotencyKey": "inv-pay-3"
                                }
                                """.formatted(contract.getId(), invoiceId)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PAYMENT_ALREADY_COMPLETED"));
    }

    private Listing createListing(UUID ownerId) {
        Listing l = new Listing();
        l.setOwnerId(ownerId);
        l.setTitle("Studio VNPay");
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

    private UUID userId(String fullName) {
        User u = new User();
        u.setFullName(fullName);
        u.setEmail(UUID.randomUUID() + "@pay.test");
        u.setPasswordHash("unused");
        return users.saveAndFlush(u).getId();
    }

    private String bearer(UUID userId) {
        return "Bearer " + jwt.issueToken(userId);
    }
}
