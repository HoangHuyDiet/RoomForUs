package com.olhub.roomforus.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.security.JwtService;
import jakarta.persistence.EntityManager;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class AdminFlowTest {
    @Autowired MockMvc http;
    @Autowired JdbcTemplate db;
    @Autowired JwtService jwt;
    @Autowired PasswordEncoder encoder;
    @Autowired ObjectMapper json;
    @Autowired EntityManager em;
    final UUID admin = UUID.randomUUID();
    final UUID owner = UUID.randomUUID();
    final UUID room = UUID.randomUUID();
    final String root = "/api/v1/admin/";
    String token;

    @BeforeEach void setup() {
        String hash = encoder.encode("local-demo-3000");
        for (UUID id : new UUID[]{admin,owner}) {
            db.update("insert into users(id,full_name,email,password_hash,created_at,updated_at) values (?,?,?,?,now(),now())",
                    id,"Demo",id+"@demo.test",hash);
        }
        db.update("update users set role='ADMIN' where id=?",admin);
        db.update("""
            insert into listings(id,owner_id,title,description,province_city,ward_commune,street_address,
                monthly_rent,area_m2,max_occupants,furnished,pets_allowed,status,created_at,updated_at)
            values (?,?,'Phong 198','Studio','Ha Noi','Ha Dong','1',2800000,25,2,true,true,'PUBLISHED',now(),now())
            """,room,owner);
        token="Bearer "+jwt.issueToken(admin,0,true);
    }

    private ResultActions login(UUID id, String path) throws Exception {
        return http.perform(post(path).contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\""+id+"@demo.test\",\"password\":\"local-demo-3000\"}"));
    }

    private ResultActions decide(String url, String status, String reason) throws Exception {
        return http.perform(patch(root+url).header("Authorization",token).contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\""+status+"\",\"reason\":\""+reason+"\"}"));
    }

    @Test void onlyDedicatedLoginWithCurrentAdminRoleCanReadAdminData() throws Exception {
        http.perform(get(root+"overview")).andExpect(status().isUnauthorized());
        login(owner,root+"login").andExpect(status().isUnauthorized());
        for (String area : new String[]{"overview","users","listings","reports","verifications","audit"}) {
            http.perform(get(root+area).header("Authorization","Bearer "+jwt.issueToken(admin)))
                    .andExpect(status().isForbidden());
        }
        http.perform(patch(root+"listings/"+room).header("Authorization","Bearer "+jwt.issueToken(owner)))
                .andExpect(status().isForbidden());
        http.perform(get("/api/v1/listing-reports").header("Authorization",token)).andExpect(status().isForbidden());
        var login=login(admin,root+"login").andExpect(status().isOk()).andReturn().getResponse();
        token="Bearer "+json.readTree(login.getContentAsByteArray()).at("/data/accessToken").asText();
        http.perform(get(root+"overview").header("Authorization",token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.days.length()").value(14));
        var response=http.perform(get(root+"users/"+owner).header("Authorization",token))
                .andExpect(status().isOk()).andReturn().getResponse();
        assertThat(response.getContentAsString()).doesNotContain("password","accessToken","session_version");
        db.update("update users set role='USER' where id=?",admin);
        http.perform(get(root+"users").header("Authorization",token)).andExpect(status().isUnauthorized());
    }

    @Test void removalRequiresReasonAndClosesPublicListingExactlyOnce() throws Exception {
        String path="listings/"+room;
        decide(path,"CLOSED","  ").andExpect(status().isBadRequest());
        http.perform(get(root+"listings?q=Phong&status=PUBLISHED").header("Authorization",token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.items[0].title").value("Phong 198"));
        decide(path,"CLOSED","Wrong address").andExpect(status().isOk());
        em.flush();
        decide(path,"CLOSED","Again").andExpect(status().isConflict());
        http.perform(get("/api/v1/"+path)).andExpect(status().isNotFound());
        http.perform(get(root+path).header("Authorization",token))
                .andExpect(jsonPath("$.data.history[0].status").value("CLOSED"))
                .andExpect(jsonPath("$.data.audit.length()").value(1))
                .andExpect(jsonPath("$.data.audit[0].actor_id").value(admin.toString()))
                .andExpect(jsonPath("$.data.audit[0].reason").value("Wrong address"));
        http.perform(get(root+"audit?status=REMOVE_LISTING&from=2020-01-01&to=2100-01-01")
                .header("Authorization",token)).andExpect(jsonPath("$.data.items[0].resource_id").value(room.toString()));
    }

    @Test void lockingBlocksExistingSessionsAndNewLogins() throws Exception {
        String userToken="Bearer "+jwt.issueToken(owner);
        decide("users/"+admin,"LOCKED","self").andExpect(status().isForbidden());
        decide("users/"+owner,"LOCKED","Abuse").andExpect(status().isOk());
        http.perform(get("/api/v1/auth/me").header("Authorization",userToken)).andExpect(status().isUnauthorized());
        login(owner,"/api/v1/auth/login").andExpect(status().isUnauthorized());
        decide("users/"+owner,"ACTIVE","Appeal").andExpect(status().isOk());
        em.clear();
        http.perform(get("/api/v1/auth/me").header("Authorization",userToken)).andExpect(status().isUnauthorized());
        login(owner,"/api/v1/auth/login").andExpect(status().isOk());
    }

    @Test void verificationRejectsSelfApprovalAndRecordsDecision() throws Exception {
        db.update("update users set verification_status='PENDING',verification_note='Lease' where id=?",owner);
        decide("verifications/"+admin,"VERIFIED","Self").andExpect(status().isForbidden());
        decide("verifications/"+owner,"REJECTED","").andExpect(status().isBadRequest());
        decide("verifications/"+owner,"REJECTED","Incomplete details").andExpect(status().isOk());
        em.flush();
        http.perform(get(root+"verifications/"+owner).header("Authorization",token))
                .andExpect(jsonPath("$.data.status").value("REJECTED"))
                .andExpect(jsonPath("$.data.audit[0].reason").value("Incomplete details"));
    }
}
