package com.olhub.roomforus.service.payment;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.entity.PaymentQrImage;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.PaymentQrImageRepository;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Base64;
import java.util.Locale;
import java.util.UUID;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.util.UriComponentsBuilder;

@Slf4j
@Service
public class PaymentQrService {

    public static final long MAX_BYTES = 2L * 1024 * 1024;
    private static final long MAX_PIXELS = 16_000_000L;

    public record QrBinary(byte[] bytes, String contentType) {}

    private final PaymentQrImageRepository qrImages;
    private final String publicBaseUrl;

    public PaymentQrService(
            PaymentQrImageRepository qrImages,
            @Value("${app.storage.public-base-url:http://127.0.0.1:8080}") String publicBaseUrl) {
        this.qrImages = qrImages;
        this.publicBaseUrl = publicBaseUrl;
    }

    @Transactional
    public UUID saveFromBase64(UUID ownerId, String rawBase64) {
        if (rawBase64 == null || rawBase64.isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_IMAGE);
        }
        String payload = rawBase64.strip();
        int comma = payload.indexOf(',');
        if (payload.startsWith("data:") && comma >= 0) {
            payload = payload.substring(comma + 1);
        }
        // Quick size guard before decoding (~4/3 expansion)
        if (payload.length() > (MAX_BYTES * 4) / 3 + 16) {
            throw new BusinessException(ErrorCode.IMAGE_TOO_LARGE);
        }
        byte[] bytes;
        try {
            bytes = Base64.getMimeDecoder().decode(payload);
        } catch (IllegalArgumentException invalid) {
            throw new BusinessException(ErrorCode.INVALID_IMAGE);
        }
        return saveBytes(ownerId, bytes);
    }

    @Transactional
    public UUID saveFromMultipart(UUID ownerId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BusinessException(ErrorCode.INVALID_IMAGE);
        }
        if (file.getSize() > MAX_BYTES) {
            throw new BusinessException(ErrorCode.IMAGE_TOO_LARGE);
        }
        try {
            return saveBytes(ownerId, file.getBytes());
        } catch (IOException exception) {
            throw new BusinessException(ErrorCode.INVALID_IMAGE);
        }
    }

    @Transactional(readOnly = true)
    public QrBinary read(UUID qrId) {
        PaymentQrImage qr = qrImages.findById(qrId)
                .orElseThrow(() -> new BusinessException(ErrorCode.IMAGE_NOT_FOUND));
        return new QrBinary(qr.getImageBytes(), qr.getContentType());
    }

    public String publicUrl(UUID qrId) {
        if (qrId == null) {
            return null;
        }
        return UriComponentsBuilder.fromUriString(publicBaseUrl)
                .pathSegment("api", "v1", "payment-qrs", qrId.toString())
                .build()
                .toUriString();
    }

    private UUID saveBytes(UUID ownerId, byte[] bytes) {
        if (bytes.length == 0) {
            throw new BusinessException(ErrorCode.INVALID_IMAGE);
        }
        if (bytes.length > MAX_BYTES) {
            throw new BusinessException(ErrorCode.IMAGE_TOO_LARGE);
        }
        String contentType = detectImageType(bytes);
        PaymentQrImage entity = new PaymentQrImage();
        entity.setOwnerId(ownerId);
        entity.setContentType(contentType);
        entity.setImageBytes(bytes);
        PaymentQrImage saved = qrImages.saveAndFlush(entity);
        log.info("(saveQr) owner: {}, qrId: {}, type: {}, bytes: {}", ownerId, saved.getId(), contentType, bytes.length);
        return saved.getId();
    }

    private String detectImageType(byte[] bytes) {
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
            var readers = ImageIO.getImageReaders(input);
            if (readers.hasNext()) {
                var reader = readers.next();
                try {
                    reader.setInput(input, true, true);
                    String format = reader.getFormatName().toLowerCase(Locale.ROOT);
                    int width = reader.getWidth(0);
                    int height = reader.getHeight(0);
                    if (("png".equals(format) || "jpeg".equals(format))
                            && width > 0 && height > 0
                            && (long) width * height <= MAX_PIXELS) {
                        return "image/" + format;
                    }
                } finally {
                    reader.dispose();
                }
            }
        } catch (IOException ignored) {
            throw new BusinessException(ErrorCode.INVALID_IMAGE);
        }
        throw new BusinessException(ErrorCode.INVALID_IMAGE);
    }
}
