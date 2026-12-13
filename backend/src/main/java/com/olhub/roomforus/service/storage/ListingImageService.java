package com.olhub.roomforus.service.storage;

import java.io.IOException;
import java.util.UUID;
import org.springframework.web.multipart.MultipartFile;

public interface ListingImageService {
    UUID upload(MultipartFile file) throws IOException;
    Image read(UUID id);

    record Image(byte[] bytes, String contentType) {}
}
