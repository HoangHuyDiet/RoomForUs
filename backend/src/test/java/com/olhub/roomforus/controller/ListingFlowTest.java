package com.olhub.roomforus.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.security.JwtService;
import java.util.UUID;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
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
    @Autowired private JdbcTemplate jdbc;

    @Test
    void dashboardCountsOnlyOwnersListingsWithNoPagination() throws Exception {
        String owner = bearer();
        String other = bearer();
        String area = "Dashboard";
        createListing(owner, "Bản nháp", area, 2_000_000, 2, false, List.of());
        createAndPublish(owner, "Tin công khai", area, 2_000_000, 2, false, List.of());
        createListing(other, "Tin tài khoản khác", area, 2_000_000, 2, false, List.of());
        http.perform(get("/api/v1/me/owner-dashboard")).andExpect(status().isUnauthorized());
        http.perform(get("/api/v1/me/owner-dashboard").header("Authorization", owner))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.drafts").value(1))
                .andExpect(jsonPath("$.data.published").value(1))
                .andExpect(jsonPath("$.data.closed").value(0));
    }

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

    @Test
    void publicSearchFiltersPublishedListingsAndReturnsOrderedPhotos() throws Exception {
        String owner = bearer();
        String marker = "Thử Đức " + UUID.randomUUID().toString().substring(0, 8);
        String matching = createAndPublish(owner, "Studio công khai", marker, 3_200_000, 2, false,
                List.of("https://example.test/first.jpg", "https://example.test/second.jpg"));
        createAndPublish(owner, "Phòng cho nuôi thú cưng", "Quận 3", 2_800_000, 2, true,
                List.of("https://example.test/pet.jpg"));
        String draft = createListing(owner, "Tin nháp không công khai", marker, 3_500_000, 2, false,
                List.of("https://example.test/draft.jpg"));

        http.perform(get("/api/v1/listings"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2));

        http.perform(get("/api/v1/listings")
                        .param("area", marker)
                        .param("minPrice", "3000000")
                        .param("maxPrice", "4000000")
                        .param("occupants", "2")
                        .param("petsAllowed", "false"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].id").value(matching))
                .andExpect(jsonPath("$.data[0].photos[0].sortOrder").value(0))
                .andExpect(jsonPath("$.data[0].photos[0].imageUrl").value("https://example.test/first.jpg"))
                .andExpect(jsonPath("$.data[0].photos[1].sortOrder").value(1));

        http.perform(get("/api/v1/listings/{id}", matching))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("Studio công khai"))
                .andExpect(jsonPath("$.data.photos.length()").value(2));
        http.perform(get("/api/v1/listings/{id}", draft))
                .andExpect(status().isNotFound());
    }

    @Test
    void creatingDraftFromClosedListingKeepsSourceAndPhotosIndependent() throws Exception {
        String owner = bearer();
        String other = bearer();
        String area = "Copy " + UUID.randomUUID();
        String firstPhoto = "https://example.test/first.jpg";
        String secondPhoto = "https://example.test/second.jpg";
        String source = createAndPublish(owner, "Tin nguồn", area, 2_200_000, 2, true,
                List.of(firstPhoto, secondPhoto));
        http.perform(patch("/api/v1/listings/{id}/status", source).header("Authorization", owner)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"CLOSED\"}"))
                .andExpect(status().isOk());

        String copy = createListing(owner, "Tin bản sao", area, 2_400_000, 2, true, List.of(secondPhoto));
        assertThat(copy).isNotEqualTo(source);
        http.perform(get("/api/v1/me/listings").header("Authorization", owner))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(2))
                .andExpect(jsonPath("$.data.items[0].id").value(copy))
                .andExpect(jsonPath("$.data.items[0].status").value("DRAFT"))
                .andExpect(jsonPath("$.data.items[0].monthlyRent").value(2_400_000))
                .andExpect(jsonPath("$.data.items[0].photos.length()").value(1))
                .andExpect(jsonPath("$.data.items[0].photos[0].imageUrl").value(secondPhoto))
                .andExpect(jsonPath("$.data.items[1].id").value(source))
                .andExpect(jsonPath("$.data.items[1].status").value("CLOSED"))
                .andExpect(jsonPath("$.data.items[1].monthlyRent").value(2_200_000))
                .andExpect(jsonPath("$.data.items[1].photos.length()").value(2))
                .andExpect(jsonPath("$.data.items[1].photos[0].imageUrl").value(firstPhoto))
                .andExpect(jsonPath("$.data.items[1].photos[1].imageUrl").value(secondPhoto));
        http.perform(get("/api/v1/me/listings").header("Authorization", other))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items").isEmpty());
        http.perform(get("/api/v1/listings").param("area", area))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").isEmpty());
        http.perform(get("/api/v1/listings/{id}", copy)).andExpect(status().isNotFound());

        http.perform(patch("/api/v1/listings/{id}/status", copy).header("Authorization", owner)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"PUBLISHED\"}"))
                .andExpect(status().isOk());
        http.perform(get("/api/v1/listings").param("area", area))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].id").value(copy))
                .andExpect(jsonPath("$.data[0].photos[0].imageUrl").value(secondPhoto));
    }

    @Test
    void publishesRoommateSpotsAndRejectsCountsOverCapacity() throws Exception {
        String owner = bearer();
        String input = """
                {"title":"Tìm người ở ghép","description":"Gần trường","provinceCity":"Hà Nội",
                 "wardCommune":"Cầu Giấy","streetAddress":"2 Đường A","monthlyRent":2200000,
                 "areaM2":20.5,"maxOccupants":4,"furnished":true,"petsAllowed":false,
                 "roommateWanted":true,"availableSpots":1,"photos":[]}
                """;
        http.perform(post("/api/v1/listings").header("Authorization", owner)
                        .contentType(MediaType.APPLICATION_JSON).content(input.replace("\"availableSpots\":1", "\"availableSpots\":5")))
                .andExpect(status().isBadRequest());
        var created = http.perform(post("/api/v1/listings").header("Authorization", owner)
                        .contentType(MediaType.APPLICATION_JSON).content(input))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String id = json.readTree(created).path("data").path("id").asText();
        http.perform(patch("/api/v1/listings/{id}/status", id).header("Authorization", owner)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"PUBLISHED\"}"))
                .andExpect(status().isOk());
        http.perform(get("/api/v1/listings/{id}", id)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.roommateWanted").value(true))
                .andExpect(jsonPath("$.data.availableSpots").value(1));
    }

    @Test
    void keywordAndRoommateFiltersRespectPublishedStatusAndRemainingSlots() throws Exception {
        String owner = bearer();
        String area = "Linh Trung " + UUID.randomUUID();
        String path = "/api/v1/listings";
        String input = json.writeValueAsString(Map.ofEntries(
                Map.entry("title", "Studio ban công 100%"),
                Map.entry("description", "Tin ở ghép"),
                Map.entry("provinceCity", "TP. Hồ Chí Minh"),
                Map.entry("wardCommune", area),
                Map.entry("streetAddress", "24 Trần Phú"),
                Map.entry("monthlyRent", 2_800_000),
                Map.entry("areaM2", 28),
                Map.entry("maxOccupants", 4),
                Map.entry("roommateWanted", true),
                Map.entry("availableSpots", 1),
                Map.entry("furnished", true), Map.entry("petsAllowed", true), Map.entry("photos", List.of())));
        String id = json.readTree(http.perform(post(path).header("Authorization", owner)
                        .contentType(MediaType.APPLICATION_JSON).content(input))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString())
                .path("data").path("id").asText();
        String regular = createAndPublish(owner, "Studio thường", area, 2_800_000, 4, true, List.of());
        http.perform(get(path).param("area", area).param("roommateOnly", "true"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data").isEmpty());
        http.perform(get(path + "/" + regular)).andExpect(jsonPath("$.data.roommateWanted").value(false))
                .andExpect(jsonPath("$.data.availableSpots").doesNotExist());
        String detail = path + "/" + id;
        http.perform(patch(detail + "/status").header("Authorization", owner)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"PUBLISHED\"}"))
                .andExpect(status().isOk());
        http.perform(get(detail)).andExpect(jsonPath("$.data.availableSpots").value(1));
        for (String q : List.of("  STUDIO  ", "Trần Phú", "Linh Trung", "Hồ Chí Minh", "100%")) {
            http.perform(get(path).param("q", q).param("area", area).param("occupants", "1")
                            .param("maxPrice", "3000000").param("petsAllowed", "true").param("roommateOnly", "true"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(1))
                    .andExpect(jsonPath("$.data[0].id").value(id))
                    .andExpect(jsonPath("$.data[0].roommateWanted").value(true))
                    .andExpect(jsonPath("$.data[0].availableSpots").value(1));
        }
        http.perform(get(path).param("area", area).param("roommateOnly", "true").param("occupants", "2"))
                .andExpect(jsonPath("$.data").isEmpty());
        http.perform(get(path).param("area", area).param("q", "%"))
                .andExpect(jsonPath("$.data.length()").value(1));
        http.perform(get(path).param("area", area).param("q", "Studio").param("maxPrice", "2700000"))
                .andExpect(jsonPath("$.data").isEmpty());
        http.perform(get(path).param("area", area).param("q", "Studio").param("petsAllowed", "false"))
                .andExpect(jsonPath("$.data").isEmpty());
        http.perform(get(path).param("area", area).param("q", "Không khớp"))
                .andExpect(jsonPath("$.data").isEmpty());
    }

    @Test
    void readsExistingSpotsWithoutRepostingTheListing() throws Exception {
        var user = new User();
        user.setFullName("Owner");
        user.setEmail(UUID.randomUUID() + "@example.test");
        user.setPasswordHash("unused");
        UUID owner = users.saveAndFlush(user).getId();
        String title = "Existing " + UUID.randomUUID();
        // Rows using only the columns already present after #21.
        jdbc.update("""
                insert into listings(id,owner_id,title,description,province_city,ward_commune,street_address,
                    monthly_rent,area_m2,max_occupants,available_spots,furnished,pets_allowed,status,created_at,updated_at)
                values (?, ?, ?, 'Room', 'HN', 'HD', '1A', 2800000, 25, 4, 1, true, true, 'PUBLISHED', now(), now()),
                       (?, ?, ?, 'Room', 'HN', 'HD', '1B', 2800000, 25, 4, null, true, true, 'PUBLISHED', now(), now())
                """, UUID.randomUUID(), owner, title, UUID.randomUUID(), owner, title);
        String path = "/api/v1/listings";
        http.perform(get(path).param("q", title).param("roommateOnly", "true"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].availableSpots").value(1))
                .andExpect(jsonPath("$.data[0].roommateWanted").value(true));
        http.perform(get(path).param("q", title).param("roommateOnly", "true").param("occupants", "2"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data").isEmpty());
        http.perform(get(path).param("q", title).param("occupants", "2"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(2));
    }

    @Test
    void ownerCanPinKeepAndRemovePublishedLocation() throws Exception {
        String owner = bearer();
        String area = "Map " + UUID.randomUUID();
        String path = "/api/v1/listings";
        var input = json.createObjectNode().put("title", "Studio").put("description", "Gần hồ")
                .put("provinceCity", "Hà Nội").put("wardCommune", area).put("streetAddress", "Số 1")
                .put("areaM2", 28).put("monthlyRent", 2500000).put("maxOccupants", 4)
                .put("roommateWanted", true).put("availableSpots", 2)
                .put("petsAllowed", true).put("furnished", true);
        input.putArray("photos");
        for (var invalid : List.of(input.deepCopy().put("latitude", 21),
                input.deepCopy().put("longitude", 105),
                input.deepCopy().put("latitude", -91).put("longitude", 0),
                input.deepCopy().put("latitude", 0).put("longitude", 181),
                input.deepCopy().put("latitude", 0).put("longitude", 0).put("clearLocation", true))) {
            http.perform(post(path).header("Authorization", owner).contentType(MediaType.APPLICATION_JSON)
                    .content(invalid.toString())).andExpect(status().isBadRequest());
        }
        var pinned = input.deepCopy().put("latitude", 20.978).put("longitude", 105.789);
        var result = http.perform(post(path).header("Authorization", owner).contentType(MediaType.APPLICATION_JSON)
                .content(pinned.toString())).andExpect(status().isCreated()).andReturn();
        String url = path + "/" + json.readTree(result.getResponse().getContentAsString()).at("/data/id").asText();
        http.perform(get(url)).andExpect(status().isNotFound());
        http.perform(patch(url + "/status").header("Authorization", owner)
                .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"PUBLISHED\"}"))
                .andExpect(status().isOk());
        http.perform(put(url).header("Authorization", owner).contentType(MediaType.APPLICATION_JSON)
                .content(input.toString())).andExpect(status().isOk());
        http.perform(get(path).param("area", area)).andExpect(jsonPath("$.data[0].latitude").value(20.978))
                .andExpect(jsonPath("$.data[0].longitude").value(105.789));
        http.perform(get(url)).andExpect(jsonPath("$.data.latitude").value(20.978));
        input.put("clearLocation", true);
        http.perform(put(url).header("Authorization", bearer()).contentType(MediaType.APPLICATION_JSON)
                .content(input.toString())).andExpect(status().isForbidden());
        http.perform(put(url).header("Authorization", owner).contentType(MediaType.APPLICATION_JSON)
                .content(input.toString())).andExpect(status().isOk());
        http.perform(get(path).param("area", area)).andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].latitude").doesNotExist())
                .andExpect(jsonPath("$.data[0].longitude").doesNotExist())
                .andExpect(jsonPath("$.data[0].availableSpots").value(2));
    }

    private String createAndPublish(
            String owner, String title, String ward, int rent, int occupants, boolean pets, List<String> imageUrls)
            throws Exception {
        String id = createListing(owner, title, ward, rent, occupants, pets, imageUrls);
        http.perform(patch("/api/v1/listings/{id}/status", id).header("Authorization", owner)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"PUBLISHED\"}"))
                .andExpect(status().isOk());
        return id;
    }

    private String createListing(
            String owner, String title, String ward, int rent, int occupants, boolean pets, List<String> imageUrls)
            throws Exception {
        var photos = imageUrls.stream().map(url -> Map.of("imageUrl", url)).toList();
        String input = json.writeValueAsString(Map.ofEntries(
                Map.entry("title", title),
                Map.entry("description", "Phòng kiểm thử tìm kiếm công khai"),
                Map.entry("provinceCity", "TP. Hồ Chí Minh"),
                Map.entry("wardCommune", ward),
                Map.entry("streetAddress", "12 đường kiểm thử"),
                Map.entry("monthlyRent", rent),
                Map.entry("areaM2", 24.0),
                Map.entry("maxOccupants", occupants),
                Map.entry("furnished", true),
                Map.entry("petsAllowed", pets),
                Map.entry("photos", photos.stream().map(photo -> Map.of(
                        "imageUrl", photo.get("imageUrl"), "sortOrder", photos.indexOf(photo))).toList())));
        var result = http.perform(post("/api/v1/listings").header("Authorization", owner)
                        .contentType(MediaType.APPLICATION_JSON).content(input))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return json.readTree(result).path("data").path("id").asText();
    }

    @Test
    void ownerManagesOneActiveRentalContractAndKeepsItsHistory() throws Exception {
        String owner = bearer();
        String other = bearer();
        String listing = createListing(owner, "Phòng thuê", "Hà Nội", 2_000_000, 2, false, List.of());
        User tenant = new User();
        tenant.setFullName("Test tenant");
        tenant.setEmail(UUID.randomUUID() + "@example.test");
        tenant.setPasswordHash("unused");
        users.saveAndFlush(tenant);
        String path = "/api/v1/me/listings/" + listing + "/rental-contracts";
        String body = json.writeValueAsString(Map.of("tenantEmail", tenant.getEmail(),
                "startsOn", java.time.LocalDate.now().minusDays(1), "monthlyRent", 2_000_000));
        http.perform(get(path).header("Authorization", other)).andExpect(status().isNotFound());
        var response = http.perform(post(path).header("Authorization", owner)
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("ACTIVE"))
                .andExpect(jsonPath("$.data.tenantEmail").value(tenant.getEmail()))
                .andReturn().getResponse().getContentAsString();
        http.perform(post(path).header("Authorization", owner).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isConflict());
        String ending = path + "/" + json.readTree(response).path("data").path("id").asText() + "/end";
        http.perform(patch(ending).header("Authorization", other)).andExpect(status().isNotFound());
        http.perform(patch(ending).header("Authorization", owner))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("ENDED"));
        http.perform(get(path).header("Authorization", owner))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data[0].status").value("ENDED"));
        http.perform(post(path).header("Authorization", owner).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated());
    }

    private String bearer() {
        User user = new User();
        user.setFullName("Test owner");
        user.setEmail(UUID.randomUUID() + "@example.test");
        user.setPasswordHash("unused");
        return "Bearer " + jwt.issueToken(users.saveAndFlush(user).getId());
    }
}
