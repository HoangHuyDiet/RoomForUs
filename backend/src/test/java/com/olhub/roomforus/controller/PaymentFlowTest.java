package com.olhub.roomforus.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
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
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(properties = "app.storage.enabled=false")
@AutoConfigureMockMvc
@Transactional
class PaymentFlowTest {

    private static final String SAMPLE_QR_BASE64 =
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

    @Autowired private MockMvc http;
    @Autowired private ObjectMapper json;
    @Autowired private UserRepository users;
    @Autowired private ListingRepository listings;
    @Autowired private RentalContractRepository contracts;
    @Autowired private InvoiceRepository invoices;
    @Autowired private PaymentTransactionRepository payments;
    @Autowired private JwtService jwt;

    @Test
    void registersOwnerWithQrServesQrImageAndSupportsUploadAndRemoval() throws Exception {
        String email = UUID.randomUUID() + "@qr.test";
        String regResp = http.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "fullName", "Chủ có QR",
                                "email", email,
                                "password", "valid-pass-123",
                                "paymentQrBase64", SAMPLE_QR_BASE64))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.paymentQrUrl").isNotEmpty())
                .andReturn().getResponse().getContentAsString();
        String qrUrl = json.readTree(regResp).path("data").path("paymentQrUrl").asText();
        String qrPath = qrUrl.substring(qrUrl.indexOf("/api/v1/payment-qrs/"));
        UUID ownerId = UUID.fromString(json.readTree(regResp).path("data").path("id").asText());

        // Public GET serves the exact PNG bytes
        http.perform(get(qrPath))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_PNG));

        // Reject invalid non-image multipart upload
        MockMultipartFile invalidFile = new MockMultipartFile(
                "file", "bad.txt", "text/plain", "not-an-image".getBytes());
        http.perform(multipart("/api/v1/auth/me/payment-qr")
                        .file(invalidFile)
                        .header("Authorization", bearer(ownerId)))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.code").value("INVALID_IMAGE"));

        // Replace QR via multipart upload
        MockMultipartFile validPng = new MockMultipartFile(
                "file", "qr.png", "image/png", Base64.getDecoder().decode(SAMPLE_QR_BASE64));
        String uploadResp = http.perform(multipart("/api/v1/auth/me/payment-qr")
                        .file(validPng)
                        .header("Authorization", bearer(ownerId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paymentQrUrl").isNotEmpty())
                .andReturn().getResponse().getContentAsString();
        String updatedUrl = json.readTree(uploadResp).path("data").path("paymentQrUrl").asText();
        assertThat(updatedUrl).isNotEqualTo(qrUrl);

        // Remove QR from profile
        http.perform(delete("/api/v1/auth/me/payment-qr")
                        .header("Authorization", bearer(ownerId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paymentQrUrl").doesNotExist());
    }

    @Test
    void handlesTwoWayQrInvoiceAndDepositConfirmationRejectionAndResubmission() throws Exception {
        UUID ownerId = registerOwnerWithQr("Chủ phòng QR", "+84912345678");
        UUID tenantId = userId("Người thuê QR");
        UUID outsiderId = userId("Người ngoài");

        Listing listing = createListing(ownerId);
        RentalContract contract = createContract(listing.getId(), tenantId, BigDecimal.valueOf(2_500_000));

        // 1. Contract QR info exposes owner QR & phone to tenant, forbids outsider
        http.perform(get("/api/v1/payments/contracts/" + contract.getId() + "/qr-info")
                        .header("Authorization", bearer(tenantId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.ownerPaymentQrUrl").isNotEmpty())
                .andExpect(jsonPath("$.data.ownerPhone").value("+84912345678"));

        http.perform(get("/api/v1/payments/contracts/" + contract.getId() + "/qr-info")
                        .header("Authorization", bearer(outsiderId)))
                .andExpect(status().isForbidden());

        // 2. Owner creates invoice (2.500.000 + 175.000 + 90.000 = 2.765.000) with snapshotted QR
        String invResp = http.perform(post("/api/v1/rental-contracts/" + contract.getId() + "/invoices")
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
                .andExpect(jsonPath("$.data.paymentQrUrl").isNotEmpty())
                .andReturn().getResponse().getContentAsString();
        String invoiceId = json.readTree(invResp).path("data").path("id").asText();

        // 3. Tenant marks invoice paid -> PENDING_CONFIRMATION (both tx & invoice)
        String invPay1 = http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "INVOICE",
                                  "invoiceId": "%s",
                                  "idempotencyKey": "inv-qr-1"
                                }
                                """.formatted(contract.getId(), invoiceId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.amount").value(2765000))
                .andExpect(jsonPath("$.data.status").value("PENDING_CONFIRMATION"))
                .andExpect(jsonPath("$.data.provider").value("BANK_QR"))
                .andExpect(jsonPath("$.data.paymentQrUrl").isNotEmpty())
                .andReturn().getResponse().getContentAsString();
        String invTx1Id = json.readTree(invPay1).path("data").path("id").asText();

        // Idempotent retry with same key returns 200 with same ID
        http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "INVOICE",
                                  "invoiceId": "%s",
                                  "idempotencyKey": "inv-qr-1"
                                }
                                """.formatted(contract.getId(), invoiceId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(invTx1Id));

        // Different key while PENDING_CONFIRMATION -> 409 PAYMENT_PENDING_EXISTS
        http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "INVOICE",
                                  "invoiceId": "%s",
                                  "idempotencyKey": "inv-qr-dup"
                                }
                                """.formatted(contract.getId(), invoiceId)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PAYMENT_PENDING_EXISTS"));

        // Tenant sees invoice is PENDING_CONFIRMATION; tenant CANNOT self-confirm (403)
        http.perform(get("/api/v1/invoices/" + invoiceId).header("Authorization", bearer(tenantId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PENDING_CONFIRMATION"));

        http.perform(post("/api/v1/invoices/" + invoiceId + "/confirm-payment")
                        .header("Authorization", bearer(tenantId)))
                .andExpect(status().isForbidden());

        // 4. Owner marks NOT_RECEIVED -> both invoice & tx flip to NOT_RECEIVED with feedback
        http.perform(post("/api/v1/invoices/" + invoiceId + "/reject-payment")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"note\":\"Chưa nhận được 2.765.000đ trên VCB\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("NOT_RECEIVED"))
                .andExpect(jsonPath("$.data.paymentFeedback").value("Chưa nhận được 2.765.000đ trên VCB"));

        http.perform(get("/api/v1/payments/" + invTx1Id).header("Authorization", bearer(tenantId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("NOT_RECEIVED"))
                .andExpect(jsonPath("$.data.failureReason").value("Chưa nhận được 2.765.000đ trên VCB"));

        // 5. Tenant resubmits paid confirmation after contacting owner -> PENDING_CONFIRMATION -> Owner confirms PAID
        String invPay2 = http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "INVOICE",
                                  "invoiceId": "%s",
                                  "idempotencyKey": "inv-qr-2"
                                }
                                """.formatted(contract.getId(), invoiceId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PENDING_CONFIRMATION"))
                .andReturn().getResponse().getContentAsString();
        String invTx2Id = json.readTree(invPay2).path("data").path("id").asText();

        http.perform(post("/api/v1/invoices/" + invoiceId + "/confirm-payment")
                        .header("Authorization", bearer(ownerId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PAID"))
                .andExpect(jsonPath("$.data.paidAt").isNotEmpty());

        http.perform(get("/api/v1/payments/" + invTx2Id).header("Authorization", bearer(tenantId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("SUCCEEDED"));

        var persistedInv = invoices.findById(UUID.fromString(invoiceId)).orElseThrow();
        assertThat(persistedInv.getStatus().name()).isEqualTo("PAID");
        assertThat(persistedInv.getPaidAt()).isNotNull();

        // 6. Deposit QR 2-way flow: PENDING_CONFIRMATION -> block dup -> NOT_RECEIVED -> resubmit -> SUCCEEDED -> block new
        String dep1Resp = http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "DEPOSIT",
                                  "amount": 2500000,
                                  "idempotencyKey": "dep-qr-1"
                                }
                                """.formatted(contract.getId())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PENDING_CONFIRMATION"))
                .andReturn().getResponse().getContentAsString();
        String dep1Id = json.readTree(dep1Resp).path("data").path("id").asText();

        http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "DEPOSIT",
                                  "amount": 2500000,
                                  "idempotencyKey": "dep-qr-dup"
                                }
                                """.formatted(contract.getId())))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PAYMENT_PENDING_EXISTS"));

        http.perform(post("/api/v1/payments/" + dep1Id + "/reject")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"note\":\"Kiểm tra lại số tài khoản\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("NOT_RECEIVED"));

        String dep2Resp = http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "DEPOSIT",
                                  "amount": 2500000,
                                  "idempotencyKey": "dep-qr-2"
                                }
                                """.formatted(contract.getId())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PENDING_CONFIRMATION"))
                .andReturn().getResponse().getContentAsString();
        String dep2Id = json.readTree(dep2Resp).path("data").path("id").asText();

        http.perform(post("/api/v1/payments/" + dep2Id + "/confirm")
                        .header("Authorization", bearer(ownerId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("SUCCEEDED"));

        assertThat(payments.countByContractIdAndTypeAndStatus(
                contract.getId(), PaymentTransaction.Type.DEPOSIT, PaymentTransaction.Status.SUCCEEDED)).isEqualTo(1);

        http.perform(post("/api/v1/payments")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "contractId": "%s",
                                  "type": "DEPOSIT",
                                  "amount": 2500000,
                                  "idempotencyKey": "dep-qr-3"
                                }
                                """.formatted(contract.getId())))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PAYMENT_ALREADY_COMPLETED"));
    }

    private UUID registerOwnerWithQr(String fullName, String phone) throws Exception {
        String email = UUID.randomUUID() + "@owner.test";
        String resp = http.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "fullName", fullName,
                                "email", email,
                                "password", "owner-pass-123",
                                "paymentQrBase64", SAMPLE_QR_BASE64))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID ownerId = UUID.fromString(json.readTree(resp).path("data").path("id").asText());
        User owner = users.findById(ownerId).orElseThrow();
        owner.setPhone(phone);
        users.saveAndFlush(owner);
        return ownerId;
    }

    private Listing createListing(UUID ownerId) {
        Listing l = new Listing();
        l.setOwnerId(ownerId);
        l.setTitle("Studio QR");
        l.setDescription("Mô tả");
        l.setProvinceCity("TP. Hồ Chí Minh");
        l.setWardCommune("Linh Trung");
        l.setStreetAddress("12 Đường 8");
        l.setMonthlyRent(BigDecimal.valueOf(2_500_000));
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
