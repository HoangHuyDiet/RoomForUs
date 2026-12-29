package com.olhub.roomforus.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.security.JwtService;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@SpringBootTest
@AutoConfigureMockMvc
class FeedbackFlowTest {
    @Autowired MockMvc http;
    @Autowired JdbcTemplate db;
    @Autowired ObjectMapper json;
    @Autowired JwtService jwt;

    private static final UUID MODERATOR = UUID.randomUUID();
    private final UUID owner = UUID.randomUUID();
    private final UUID tenant = UUID.randomUUID();
    private final UUID other = UUID.randomUUID();
    private final UUID listing = UUID.randomUUID();
    private final UUID contract = UUID.randomUUID();
    private final String room = "/api/v1/listings/" + listing;
    private final String rental = "/api/v1/rental-contracts/" + contract;
    private final String queue = "/api/v1/admin/reports";
    private final String rating = """
            {"roomRating":4,"ownerRating":5,"comment":"Good"}
            """;

    @BeforeEach
    void seed() {
        for (var id : new UUID[]{owner, tenant, other, MODERATOR}) {
            db.update("insert into users(id,full_name,email,password_hash,created_at,updated_at) values (?,'Test',?,'unused',now(),now())",
                    id, id + "@example.test");
        }
        db.update("UPDATE users SET role='ADMIN' WHERE id=?", MODERATOR);
        db.update("""
                insert into listings(id, owner_id, title, description, province_city, ward_commune, street_address,
                monthly_rent, area_m2, max_occupants, furnished, pets_allowed, status, created_at, updated_at)
                values (?,?,'Test room','Test','HN','HD','A',2500000,20,2,true,false,'PUBLISHED',now(),now())
                """, listing, owner);
        db.update("""
                insert into rental_contracts(id, listing_id, tenant_id, starts_on, monthly_rent, created_at, updated_at)
                values (?,?,?,current_date-1,2500000,now(),now())
                """, contract, listing, tenant);
    }

    @AfterEach
    void cleanup() {
        db.update("delete from admin_audit where actor_id=?", MODERATOR);
        db.update("delete from rental_reviews where contract_id=?", contract);
        db.update("delete from rental_incidents where contract_id=?", contract);
        db.update("delete from listing_reports where listing_id=?", listing);
        db.update("delete from rental_contracts where id=?", contract);
        db.update("delete from listings where id=?", listing);
        db.update("delete from users where id in (?,?,?,?)", owner, tenant, other, MODERATOR);
    }

    @Test
    void onlyRealTenantCanReviewAndOnlyPublishedReviewsArePublic() throws Exception {
        String path = rental + "/reviews";
        http.perform(get("/api/v1/me/rental-contracts")).andExpect(status().isUnauthorized());
        call(get("/api/v1/me/rental-contracts"), other, "").andExpect(jsonPath("$.data").isEmpty());
        call(post(path), other, rating).andExpect(status().isNotFound());
        call(post(path), tenant, rating.replace("4","6")).andExpect(status().isBadRequest());
        db.update("update rental_contracts set starts_on=current_date+3 where id=?", contract);
        call(post(path), tenant, rating).andExpect(status().isNotFound());
        db.update("update rental_contracts set starts_on=current_date-2, ended_at=now() where id=?", contract);
        call(post(path), tenant, rating).andExpect(status().isCreated());
        call(get("/api/v1/me/rental-contracts"), tenant, "").andExpect(jsonPath("$.data[0].reviewed").value(true))
                .andExpect(jsonPath("$.data[0].active").value(false));
        http.perform(get(room + "/reviews")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].ownerRating").value(5))
                .andExpect(jsonPath("$.data[0].tenantId").doesNotExist());
        db.update("update listings set status='CLOSED' where id=?", listing);
        http.perform(get(room + "/reviews")).andExpect(status().isNotFound());
    }

    @Test
    void decimalRatingsDoNotConsumeTheTenantsReview() throws Exception {
        String path = rental + "/reviews";
        call(post(path), tenant, rating.replace(":4,", ":5.9,")).andExpect(status().isBadRequest());
        call(post(path), tenant, rating.replace(":5,", ":4.5,")).andExpect(status().isBadRequest());
        assertThat(db.queryForObject("select count(*) from rental_reviews where contract_id=?", Integer.class, contract))
                .isZero();
        call(post(path), tenant, rating).andExpect(status().isCreated());
    }

    @Test
    void concurrentReviewsHaveOneWinner() throws Exception {
        var gate = new CyclicBarrier(2);
        Callable<Integer> submit = () -> {
            gate.await(10, TimeUnit.SECONDS);
            return call(post(rental + "/reviews"), tenant, rating).andReturn().getResponse().getStatus();
        };
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(submit);
            var second = pool.submit(submit);
            assertThat(java.util.List.of(first.get(), second.get())).containsExactlyInAnyOrder(201,409);
        }
        assertThat(db.queryForObject("select count(*) from rental_reviews where contract_id=?", Integer.class, contract))
                .isEqualTo(1);
    }

    @Test
    void incidentIsPrivateAndOwnerMustAdvanceOneStepAtATime() throws Exception {
        String path = rental + "/incidents";
        String leak = "{\"description\":\"Leak\"}";
        call(get(path), other, "").andExpect(status().isNotFound());
        call(post(path), owner, leak).andExpect(status().isNotFound());
        var id = createdId(call(post(path), tenant, leak).andExpect(jsonPath("$.data.status").value("NEW")));
        var update = path + "/" + id;
        String start = "{\"status\":\"IN_PROGRESS\"}";
        String done = "{\"status\":\"RESOLVED\"}";
        call(patch(update), tenant, start).andExpect(status().isNotFound());
        call(patch(update), other, start).andExpect(status().isNotFound());
        call(patch(update), owner, done).andExpect(status().isConflict());
        call(patch(update), owner, start).andExpect(status().isOk());
        call(patch(update), owner, start).andExpect(status().isConflict());
        call(patch(update), owner, done).andExpect(status().isOk());
        call(get(path), tenant, "").andExpect(jsonPath("$.data[0].status").value("RESOLVED"));
        db.update("update rental_contracts set ended_at=now() where id=?", contract);
        call(post(path), tenant, leak).andExpect(status().isConflict());
    }

    @Test
    void retriesReuseOnlyTheSamePendingReport() throws Exception {
        String path = room + "/reports";
        String body = "{\"reason\":\"SCAM\",\"description\":\"Deposit\"}";
        String id = createdId(call(post(path), tenant, body));
        assertThat(createdId(call(post(path), tenant, body))).isEqualTo(id);
        assertThat(db.queryForObject("select count(*) from listing_reports where listing_id=?", Integer.class, listing))
                .isOne();
        assertThat(createdId(call(post(path), other, body))).isNotEqualTo(id);
        assertThat(createdId(call(post(path), tenant, body.replace("Deposit", "New details")))).isNotEqualTo(id);
        call(patch(queue + "/" + id), MODERATOR, "{\"status\":\"RESOLVED\",\"reason\":\"Checked report\"}").andExpect(status().isOk());
        assertThat(createdId(call(post(path), tenant, body))).isNotEqualTo(id);
    }

    @Test
    void onlyReviewerCanReadAndDecideReports() throws Exception {
        String path = room + "/reports";
        String body = "{\"reason\":\"SCAM\",\"description\":\"Deposit\"}";
        http.perform(post(path).contentType("application/json").content(body)).andExpect(status().isUnauthorized());
        call(post(path), tenant, body.replace("SCAM","INVALID")).andExpect(status().isBadRequest());
        String id = createdId(call(post(path), tenant, body));
        call(get(queue+"?status=PENDING"), owner, "").andExpect(status().isForbidden());
        call(get(queue+"?status=PENDING"), tenant, "").andExpect(status().isForbidden());
        call(get(queue+"?status=PENDING"), MODERATOR, "").andExpect(jsonPath("$.data.items[*].id", org.hamcrest.Matchers.hasItem(id)));
        String done = "{\"status\":\"RESOLVED\",\"reason\":\"Checked report\"}";
        call(patch(queue + "/" + id), owner, done).andExpect(status().isForbidden());
        call(patch(queue + "/" + id), MODERATOR, done).andExpect(status().isOk());
        call(patch(queue + "/" + id), MODERATOR, done).andExpect(status().isConflict());
        call(get(queue+"?status=PENDING"), MODERATOR, "").andExpect(jsonPath("$.data.items[*].id", org.hamcrest.Matchers.not(org.hamcrest.Matchers.hasItem(id))));
        db.update("update listings set status='DRAFT' where id=?", listing);
        call(post(path), tenant, body).andExpect(status().isNotFound());
    }

    private String createdId(ResultActions result) throws Exception {
        var response = result.andExpect(status().isCreated()).andReturn().getResponse();
        return json.readTree(response.getContentAsByteArray()).path("data").path("id").asText();
    }

    private ResultActions call(MockHttpServletRequestBuilder request, UUID actor, String body) throws Exception {
        return http.perform(request.header("Authorization", "Bearer " + jwt.issueToken(actor, 0, actor.equals(MODERATOR)))
                .contentType("application/json").content(body));
    }
}
