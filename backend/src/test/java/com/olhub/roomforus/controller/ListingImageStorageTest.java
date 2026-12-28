package com.olhub.roomforus.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.advice.GlobalExceptionHandler;
import com.olhub.roomforus.config.RustFsConfiguration;
import com.olhub.roomforus.security.JwtService;
import com.olhub.roomforus.security.SecurityConfig;
import com.olhub.roomforus.service.message.impl.MessageServiceImpl;
import com.olhub.roomforus.service.storage.impl.RustFsListingImageService;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import software.amazon.awssdk.services.s3.S3Client;

@WebMvcTest(ListingImageController.class)
@ContextConfiguration(classes = ListingImageController.class)
@Import({RustFsConfiguration.class, RustFsListingImageService.class, SecurityConfig.class,
        JwtService.class, MessageServiceImpl.class, GlobalExceptionHandler.class})
@TestPropertySource(properties = {
        "app.storage.enabled=true",
        "app.jwt.secret=roomforus-storage-test-secret-only",
})
@EnabledIfEnvironmentVariable(named = "RUSTFS_SMOKE_TEST", matches = "true")
class ListingImageStorageTest {
    private static final String ENDPOINT = "/api/v1/listing-images";
    private static final String BUCKET = "roomforus-test-" + UUID.randomUUID();

    @DynamicPropertySource
    static void storage(DynamicPropertyRegistry registry) {
        registry.add("app.storage.bucket", () -> BUCKET);
    }

    @org.springframework.boot.test.mock.mockito.MockBean
    private com.olhub.roomforus.security.AccountAccess accounts;
    @Autowired private MockMvc http;
    @Autowired private ObjectMapper json;
    @Autowired private JwtService tokens;
    @Autowired private S3Client storage;

    @Test
    void uploadsAndReadsPngFromRustFs() throws Exception {
        org.mockito.Mockito.when(accounts.active(org.mockito.ArgumentMatchers.any())).thenReturn(true);
        storage.createBucket(request -> request.bucket(BUCKET));
        try {
            var bytes = new ByteArrayOutputStream();
            ImageIO.write(new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB), "PNG", bytes);
            var file = new MockMultipartFile("file", "room.png", "image/png", bytes.toByteArray());
            String bearer = "Bearer " + tokens.issueToken(UUID.randomUUID());
            http.perform(multipart(ENDPOINT).file(file)).andExpect(status().isUnauthorized());
            http.perform(multipart(ENDPOINT)
                            .file(new MockMultipartFile("file", "bad.png", "image/png", new byte[] {1, 2, 3}))
                            .header("Authorization", bearer))
                    .andExpect(status().isUnsupportedMediaType());

            String response = http.perform(multipart(ENDPOINT).file(file).header("Authorization", bearer))
                    .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
            String path = URI.create(json.readTree(response).path("data").path("imageUrl").asText()).getPath();
            var stored = storage.listObjectsV2(request -> request.bucket(BUCKET)).contents();
            assertThat(stored).hasSize(1);
            http.perform(get(path)).andExpect(status().isOk())
                    .andExpect(content().contentType("image/png")).andExpect(content().bytes(bytes.toByteArray()));
        } finally {
            for (var object : storage.listObjectsV2(request -> request.bucket(BUCKET)).contents()) {
                storage.deleteObject(request -> request.bucket(BUCKET).key(object.key()));
            }
            storage.deleteBucket(request -> request.bucket(BUCKET));
        }
    }
}
