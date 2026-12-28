package com.olhub.roomforus.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.RentalContract;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.RentalContractRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.security.JwtService;
import com.olhub.roomforus.service.payment.PaymentQrService;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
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
class InvoiceFlowTest {

    // Valid 1x1 PNG pixel encoded as base64
    private static final String SAMPLE_QR_BASE64 =
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

    @Autowired private MockMvc http;
    @Autowired private ObjectMapper json;
    @Autowired private UserRepository users;
    @Autowired private ListingRepository listings;
    @Autowired private RentalContractRepository contracts;
    @Autowired private PaymentQrService paymentQrs;
    @Autowired private JwtService jwt;

    @Test
    void ownerCreatesInvoiceWithQrAndOnlyOwnerAndTenantCanViewIt() throws Exception {
        UUID ownerId = ownerWithQr("Chủ phòng");
        UUID tenantId = userId("Người thuê A");
        UUID outsiderId = userId("Người ngoài");
        Listing listing = listing(ownerId, "Phòng ban công sáng");
        RentalContract contract = contract(listing.getId(), tenantId, BigDecimal.valueOf(3_200_000), null);

        String payload = """
                {
                  "billingMonth": "2026-12",
                  "electricStart": 120,
                  "electricEnd": 170,
                  "electricUnitPrice": 3500,
                  "waterStart": 15,
                  "waterEnd": 20,
                  "waterUnitPrice": 18000,
                  "dueDate": "2027-01-05",
                  "note": "Tiền phòng tháng 12"
                }
                """;

        http.perform(post("/api/v1/rental-contracts/" + contract.getId() + "/invoices")
                        .header("Authorization", bearer(tenantId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isForbidden());

        String body = http.perform(post("/api/v1/rental-contracts/" + contract.getId() + "/invoices")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.billingMonth").value("2026-12"))
                .andExpect(jsonPath("$.data.roomRent").value(3200000))
                .andExpect(jsonPath("$.data.electricUsage").value(50))
                .andExpect(jsonPath("$.data.electricAmount").value(175000))
                .andExpect(jsonPath("$.data.waterUsage").value(5))
                .andExpect(jsonPath("$.data.waterAmount").value(90000))
                .andExpect(jsonPath("$.data.totalAmount").value(3465000))
                .andExpect(jsonPath("$.data.status").value("UNPAID"))
                .andExpect(jsonPath("$.data.paymentQrUrl").isNotEmpty())
                .andReturn().getResponse().getContentAsString();
        String invoiceId = json.readTree(body).path("data").path("id").asText();

        http.perform(post("/api/v1/rental-contracts/" + contract.getId() + "/invoices")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVOICE_ALREADY_EXISTS"));

        for (UUID allowed : new UUID[] {ownerId, tenantId}) {
            http.perform(get("/api/v1/rental-contracts/" + contract.getId() + "/invoices")
                            .header("Authorization", bearer(allowed)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.length()").value(1))
                    .andExpect(jsonPath("$.data[0].id").value(invoiceId));

            http.perform(get("/api/v1/invoices/" + invoiceId)
                            .header("Authorization", bearer(allowed)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.totalAmount").value(3465000));
        }

        http.perform(get("/api/v1/me/invoices").header("Authorization", bearer(tenantId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].listingTitle").value("Phòng ban công sáng"));

        http.perform(get("/api/v1/me/invoices").header("Authorization", bearer(outsiderId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").isEmpty());

        http.perform(get("/api/v1/rental-contracts/" + contract.getId() + "/invoices")
                        .header("Authorization", bearer(outsiderId)))
                .andExpect(status().isForbidden());

        http.perform(get("/api/v1/invoices/" + invoiceId)
                        .header("Authorization", bearer(outsiderId)))
                .andExpect(status().isForbidden());
    }

    @Test
    void rejectsOwnerWithoutQrInvalidMeterReadingsAndEndedContract() throws Exception {
        UUID ownerNoQr = userId("Chủ chưa có QR");
        UUID ownerId = ownerWithQr("Chủ phòng");
        UUID tenantId = userId("Người thuê");

        Listing noQrListing = listing(ownerNoQr, "Phòng chưa có QR");
        RentalContract noQrContract = contract(noQrListing.getId(), tenantId, BigDecimal.valueOf(2_500_000), null);
        http.perform(post("/api/v1/rental-contracts/" + noQrContract.getId() + "/invoices")
                        .header("Authorization", bearer(ownerNoQr))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "billingMonth": "2026-12",
                                  "electricStart": 100,
                                  "electricEnd": 120,
                                  "electricUnitPrice": 3500,
                                  "waterStart": 10,
                                  "waterEnd": 12,
                                  "waterUnitPrice": 15000
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVOICE_OWNER_QR_MISSING"));

        Listing listing = listing(ownerId, "Phòng kiểm tra");
        RentalContract active = contract(listing.getId(), tenantId, BigDecimal.valueOf(2_500_000), null);

        http.perform(post("/api/v1/rental-contracts/" + active.getId() + "/invoices")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "billingMonth": "2026-12",
                                  "electricStart": 200,
                                  "electricEnd": 150,
                                  "electricUnitPrice": 3500,
                                  "waterStart": 10,
                                  "waterEnd": 12,
                                  "waterUnitPrice": 15000
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVOICE_INVALID_METER"));

        RentalContract ended = contract(listing.getId(), tenantId, BigDecimal.valueOf(2_500_000), Instant.now());
        http.perform(post("/api/v1/rental-contracts/" + ended.getId() + "/invoices")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "billingMonth": "2026-12",
                                  "electricStart": 100,
                                  "electricEnd": 120,
                                  "electricUnitPrice": 3500,
                                  "waterStart": 10,
                                  "waterEnd": 12,
                                  "waterUnitPrice": 15000
                                }
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVALID_STATUS_TRANSITION"));
    }

    @Test
    void rejectsBillingMonthBeforeContractStartAndAllowsStartMonthForFirstDayAndMidMonthContracts() throws Exception {
        UUID ownerId = ownerWithQr("Chủ phòng kỳ");
        UUID tenantFirstId = userId("Người thuê đầu tháng");
        UUID tenantMidId = userId("Người thuê giữa tháng");
        String tenantFirstEmail = users.findById(tenantFirstId).orElseThrow().getEmail();
        String tenantMidEmail = users.findById(tenantMidId).orElseThrow().getEmail();

        Listing firstListing = listing(ownerId, "Phòng đầu tháng");
        Listing midListing = listing(ownerId, "Phòng giữa tháng");

        String firstContractResp = http.perform(post("/api/v1/me/listings/" + firstListing.getId() + "/rental-contracts")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "tenantEmail": "%s",
                                  "startsOn": "2026-12-01",
                                  "monthlyRent": 2500000
                                }
                                """.formatted(tenantFirstEmail)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String firstContractId = json.readTree(firstContractResp).path("data").path("id").asText();

        String midContractResp = http.perform(post("/api/v1/me/listings/" + midListing.getId() + "/rental-contracts")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "tenantEmail": "%s",
                                  "startsOn": "2026-12-15",
                                  "monthlyRent": 2800000
                                }
                                """.formatted(tenantMidEmail)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String midContractId = json.readTree(midContractResp).path("data").path("id").asText();

        String novPayload = """
                {
                  "billingMonth": "2026-11",
                  "electricStart": 100,
                  "electricEnd": 120,
                  "electricUnitPrice": 3500,
                  "waterStart": 10,
                  "waterEnd": 12,
                  "waterUnitPrice": 15000
                }
                """;
        String decPayload = """
                {
                  "billingMonth": "2026-12",
                  "electricStart": 100,
                  "electricEnd": 120,
                  "electricUnitPrice": 3500,
                  "waterStart": 10,
                  "waterEnd": 12,
                  "waterUnitPrice": 15000
                }
                """;

        http.perform(post("/api/v1/rental-contracts/" + firstContractId + "/invoices")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(novPayload))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVOICE_BILLING_MONTH_BEFORE_START"));

        http.perform(get("/api/v1/me/invoices").header("Authorization", bearer(tenantFirstId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").isEmpty());

        http.perform(post("/api/v1/rental-contracts/" + midContractId + "/invoices")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(novPayload))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVOICE_BILLING_MONTH_BEFORE_START"));

        http.perform(get("/api/v1/me/invoices").header("Authorization", bearer(tenantMidId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").isEmpty());

        http.perform(post("/api/v1/rental-contracts/" + firstContractId + "/invoices")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(decPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.billingMonth").value("2026-12"));

        http.perform(post("/api/v1/rental-contracts/" + midContractId + "/invoices")
                        .header("Authorization", bearer(ownerId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(decPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.billingMonth").value("2026-12"));

        http.perform(get("/api/v1/me/invoices").header("Authorization", bearer(tenantMidId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].billingMonth").value("2026-12"));
    }

    private Listing listing(UUID ownerId, String title) {
        Listing listing = new Listing();
        listing.setOwnerId(ownerId);
        listing.setTitle(title);
        listing.setDescription("Mô tả");
        listing.setProvinceCity("TP. Hồ Chí Minh");
        listing.setWardCommune("Phường Linh Trung");
        listing.setStreetAddress("12 đường số 8");
        listing.setMonthlyRent(BigDecimal.valueOf(3_200_000));
        listing.setAreaM2(BigDecimal.valueOf(24));
        listing.setMaxOccupants(2);
        listing.setFurnished(true);
        listing.setPetsAllowed(false);
        listing.setStatus(Listing.Status.PUBLISHED);
        return listings.saveAndFlush(listing);
    }

    private RentalContract contract(UUID listingId, UUID tenantId, BigDecimal rent, Instant endedAt) {
        RentalContract contract = new RentalContract();
        contract.setListingId(listingId);
        contract.setTenantId(tenantId);
        contract.setStartsOn(LocalDate.of(2026, 12, 1));
        contract.setMonthlyRent(rent);
        contract.setEndedAt(endedAt);
        return contracts.saveAndFlush(contract);
    }

    private UUID ownerWithQr(String fullName) {
        UUID id = userId(fullName);
        UUID qrId = paymentQrs.saveFromBase64(id, SAMPLE_QR_BASE64);
        User owner = users.findById(id).orElseThrow();
        owner.setPaymentQrId(qrId);
        users.saveAndFlush(owner);
        return id;
    }

    private UUID userId(String fullName) {
        User user = new User();
        user.setFullName(fullName);
        user.setEmail(UUID.randomUUID() + "@example.test");
        user.setPasswordHash("unused");
        return users.saveAndFlush(user).getId();
    }

    private String bearer(UUID userId) {
        return "Bearer " + jwt.issueToken(userId);
    }
}
