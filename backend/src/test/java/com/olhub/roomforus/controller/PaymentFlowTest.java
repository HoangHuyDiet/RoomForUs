package com.olhub.roomforus.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.RentalContract;
import com.olhub.roomforus.entity.User;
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

@SpringBootTest(properties = "app.storage.enabled=false")
@AutoConfigureMockMvc
@Transactional
class PaymentFlowTest {

    @Autowired private MockMvc http;
    @Autowired private ObjectMapper json;
    @Autowired private UserRepository users;
    @Autowired private ListingRepository listings;
    @Autowired private RentalContractRepository contracts;
    @Autowired private PaymentTransactionRepository payments;
    @Autowired private VnpaySigner vnpay;
    @Autowired private JwtService jwt;

    @Test
    void handlesPendingSucceededFailedAndDuplicateCreateOrCallbackIdempotently() throws Exception {
        UUID ownerId = userId("Chủ phòng");
        UUID tenantId = userId("Người thuê");
        UUID outsiderId = userId("Người ngoài");
        Listing listing = createListing(ownerId);
        RentalContract contract = createContract(listing.getId(), tenantId, BigDecimal.valueOf(3_000_000));

        // 1. Create DEPOSIT transaction -> 201 PENDING with signed VNPay Sandbox URL
        String createBody = """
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
                        .content(createBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PENDING"))
                .andExpect(jsonPath("$.data.provider").value("VNPAY_SANDBOX"))
                .andReturn().getResponse().getContentAsString();
        String txId = json.readTree(firstResponse).path("data").path("id").asText();
        String providerRef = json.readTree(firstResponse).path("data").path("providerRef").asText();
        String paymentUrl = json.readTree(firstResponse).path("data").path("paymentUrl").asText();
        assertThat(paymentUrl).contains("sandbox.vnpayment.vn").contains("vnp_SecureHash=");

        // 2. Re-sending exact same request returns 200 with SAME id (only 1 DB record)
        http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(txId));
        assertThat(payments.findByContractIdOrderByCreatedAtDescIdDesc(contract.getId())).hasSize(1);

        // 3. Tampered IPN signature is rejected (RspCode=97)
        http.perform(get("/api/v1/payments/vnpay/ipn")
                        .param("vnp_TxnRef", providerRef)
                        .param("vnp_Amount", "300000000")
                        .param("vnp_ResponseCode", "00")
                        .param("vnp_TransactionStatus", "00")
                        .param("vnp_SecureHash", "invalid-hash"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("97"));

        // 4. Valid signed IPN confirms SUCCEEDED (RspCode=00)
        Map<String, String> signedSuccess = vnpay.buildSignedCallbackParams(
                providerRef, BigDecimal.valueOf(3_000_000), "00", "VNP000111");
        var ipnReq = get("/api/v1/payments/vnpay/ipn");
        for (var entry : signedSuccess.entrySet()) ipnReq.param(entry.getKey(), entry.getValue());
        http.perform(ipnReq)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        // 5. Duplicate IPN returns RspCode=02 and keeps single SUCCEEDED record
        var dupIpnReq = get("/api/v1/payments/vnpay/ipn");
        for (var entry : signedSuccess.entrySet()) dupIpnReq.param(entry.getKey(), entry.getValue());
        http.perform(dupIpnReq)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("02"));
        assertThat(payments.findByContractIdOrderByCreatedAtDescIdDesc(contract.getId())).hasSize(1);

        // 6. Second DEPOSIT on same contract after SUCCEEDED is blocked (409)
        http.perform(post("/api/v1/payments")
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
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PAYMENT_ALREADY_COMPLETED"));

        // 7. Create INVOICE payment and simulate FAILED callback (responseCode=24)
        String invResp = http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "INVOICE",
                                  "amount": 3500000,
                                  "idempotencyKey": "invoice-key-1"
                                }
                                """.formatted(contract.getId())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PENDING"))
                .andReturn().getResponse().getContentAsString();
        String invTxId = json.readTree(invResp).path("data").path("id").asText();

        http.perform(post("/api/v1/payments/" + invTxId + "/vnpay/callback")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"responseCode\":\"24\",\"transactionNo\":\"VNP_FAIL\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("FAILED"))
                .andExpect(jsonPath("$.data.vnpResponseCode").value("24"));

        // 8. Owner & tenant can view; outsider gets 403
        http.perform(get("/api/v1/me/payments").header("Authorization", bearer(ownerId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2));

        http.perform(get("/api/v1/payments/" + txId).header("Authorization", bearer(outsiderId)))
                .andExpect(status().isForbidden());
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
