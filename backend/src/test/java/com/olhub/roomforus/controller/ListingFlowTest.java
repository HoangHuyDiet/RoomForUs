package com.olhub.roomforus.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.security.JwtService;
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
class ListingFlowTest {
    @Autowired private MockMvc http;
    @Autowired private ObjectMapper json;
    @Autowired private UserRepository users;
    @Autowired private JwtService jwt;

    @Test
    void disabledImageStorageReturnsUnavailableToAuthenticatedOwner() throws Exception {
        var image = new MockMultipartFile("file", "room.png", "image/png", new byte[] {1});
        http.perform(multipart("/api/v1/listing-images").file(image).header("Authorization", bearer()))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("STORAGE_UNAVAILABLE"));
    }

    @Test
    void ownerCanManageListingAndOtherAccountsAreDenied() throws Exception {
        String owner = bearer();
        String other = bearer();
        String input = """
                {"title":"Phòng sáng","description":"Gần bến xe","provinceCity":"Hà Nội",
                 "wardCommune":"Cầu Giấy","streetAddress":"2 Đường A","monthlyRent":2200000,
                 "areaM2":20.5,"maxOccupants":2,"furnished":true,"petsAllowed":false,
                 "photos":[{"imageUrl":"https://example.test/a.jpg","sortOrder":0}]}
                """;
        String body = http.perform(post("/api/v1/listings").header("Authorization", owner)
                        .contentType(MediaType.APPLICATION_JSON).content(input))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.data.status").value("DRAFT"))
                .andReturn().getResponse().getContentAsString();
        String id = json.readTree(body).path("data").path("id").asText();
        assertThat(id).isNotBlank();
        String path = "/api/v1/listings/" + id;
        http.perform(get(path)).andExpect(status().isNotFound());
        http.perform(get("/api/v1/me/listings").header("Authorization", other))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(0));
        http.perform(put(path).header("Authorization", other).contentType(MediaType.APPLICATION_JSON).content(input))
                .andExpect(status().isForbidden());
        http.perform(put(path).header("Authorization", owner).contentType(MediaType.APPLICATION_JSON)
                        .content(input.replace("a.jpg", "b.jpg")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.photos[0].imageUrl").value("https://example.test/b.jpg"));
        http.perform(patch(path + "/status").header("Authorization", owner)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"PUBLISHED\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("PUBLISHED"));
        http.perform(get(path)).andExpect(status().isOk());
        http.perform(patch(path + "/status").header("Authorization", other)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"CLOSED\"}"))
                .andExpect(status().isForbidden());
        http.perform(patch(path + "/status").header("Authorization", owner)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"CLOSED\"}"))
                .andExpect(status().isOk());
        http.perform(get(path)).andExpect(status().isNotFound());
        http.perform(get("/api/v1/me/listings").header("Authorization", owner))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.items[0].status").value("CLOSED"));
    }

    private String bearer() {
        User user = new User();
        user.setFullName("Test owner");
        user.setEmail(UUID.randomUUID() + "@example.test");
        user.setPasswordHash("unused");
        return "Bearer " + jwt.issueToken(users.saveAndFlush(user).getId());
    }
}
