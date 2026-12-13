package com.olhub.roomforus.service.storage.impl;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.service.storage.ListingImageService;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Locale;
import java.util.UUID;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.S3Exception;

@Slf4j
@Service
@ConditionalOnProperty(name = "app.storage.enabled", havingValue = "true")
public class RustFsListingImageService implements ListingImageService {
    private static final long MAX_BYTES = 5 * 1024 * 1024;
    private final S3Client storage;
    private final String bucket;

    public RustFsListingImageService(S3Client storage, @Value("${app.storage.bucket}") String bucket) {
        this.storage = storage;
        this.bucket = bucket;
    }

    @Override
    public UUID upload(MultipartFile file) throws IOException {
        log.info("(upload) size: {}", file.getSize());
        if (file.isEmpty()) throw new BusinessException(ErrorCode.INVALID_IMAGE);
        if (file.getSize() > MAX_BYTES) throw new BusinessException(ErrorCode.IMAGE_TOO_LARGE);
        byte[] bytes = file.getBytes();
        String contentType = imageType(bytes);
        UUID id = UUID.randomUUID();
        try {
            storage.putObject(request -> request.bucket(bucket).key(key(id)).contentType(contentType),
                    RequestBody.fromBytes(bytes));
            return id;
        } catch (SdkException failure) {
            log.warn("RustFS upload failed: {}", failure.getClass().getSimpleName());
            throw new BusinessException(ErrorCode.STORAGE_UNAVAILABLE);
        }
    }

    @Override
    public Image read(UUID id) {
        log.info("(read) image: {}", id);
        try {
            var object = storage.getObjectAsBytes(request -> request.bucket(bucket).key(key(id)));
            return new Image(object.asByteArray(), object.response().contentType());
        } catch (S3Exception failure) {
            if (failure.statusCode() == 404) throw new BusinessException(ErrorCode.IMAGE_NOT_FOUND);
            throw new BusinessException(ErrorCode.STORAGE_UNAVAILABLE);
        } catch (SdkException failure) {
            throw new BusinessException(ErrorCode.STORAGE_UNAVAILABLE);
        }
    }

    private String key(UUID id) {
        return "listing-photos/" + id;
    }

    private String imageType(byte[] bytes) {
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
            var readers = ImageIO.getImageReaders(input);
            if (readers.hasNext()) {
                var reader = readers.next();
                try {
                    reader.setInput(input, true, true);
                    String format = reader.getFormatName().toLowerCase(Locale.ROOT);
                    if (("png".equals(format) || "jpeg".equals(format))
                            && reader.getWidth(0) > 0 && reader.getHeight(0) > 0
                            && (long) reader.getWidth(0) * reader.getHeight(0) <= 32_000_000) {
                        return "image/" + format;
                    }
                } finally {
                    reader.dispose();
                }
            }
        } catch (IOException invalidImage) {
            throw new BusinessException(ErrorCode.INVALID_IMAGE);
        }
        throw new BusinessException(ErrorCode.INVALID_IMAGE);
    }
}
