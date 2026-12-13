package com.olhub.roomforus.controller;

import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.service.message.MessageService;
import com.olhub.roomforus.service.storage.ListingImageService;
import io.swagger.v3.oas.annotations.enums.SecuritySchemeType;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.security.SecurityScheme;
import java.io.IOException;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.util.UriComponentsBuilder;

@RestController
@RequestMapping("/api/v1/listing-images")
@SecurityScheme(name = "roomforusBearer", type = SecuritySchemeType.HTTP, scheme = "bearer", bearerFormat = "JWT")
public class ListingImageController {
    private final Optional<ListingImageService> images;
    private final MessageService messages;
    private final String publicBaseUrl;

    public ListingImageController(Optional<ListingImageService> images, MessageService messages,
            @Value("${app.storage.public-base-url}") String publicBaseUrl) {
        this.images = images;
        this.messages = messages;
        this.publicBaseUrl = publicBaseUrl;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @SecurityRequirement(name = "roomforusBearer")
    public ResponseGeneral<UploadedImage> upload(@RequestPart("file") MultipartFile file, Locale locale)
            throws IOException {
        UUID id = storage().upload(file);
        String url = UriComponentsBuilder.fromUriString(publicBaseUrl)
                .pathSegment("api", "v1", "listing-images", id.toString()).build().toUriString();
        return new ResponseGeneral<>("OK", messages.getMessage("listing.image-uploaded", locale),
                new UploadedImage(url));
    }

    @GetMapping("/{id}")
    public ResponseEntity<byte[]> read(@PathVariable UUID id) {
        var image = storage().read(id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(image.contentType()))
                .cacheControl(CacheControl.maxAge(1, TimeUnit.HOURS).cachePublic())
                .body(image.bytes());
    }

    private ListingImageService storage() {
        return images.orElseThrow(() -> new BusinessException(ErrorCode.STORAGE_UNAVAILABLE));
    }

    public record UploadedImage(String imageUrl) {}
}
