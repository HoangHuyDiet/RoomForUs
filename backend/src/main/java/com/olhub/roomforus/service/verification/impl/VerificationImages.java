package com.olhub.roomforus.service.verification.impl;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.exception.business.BusinessException;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

@Component
final class VerificationImages {
    private static final int NONCE_SIZE = 12;
    private final SecureRandom random = new SecureRandom();
    private final SecretKeySpec key;

    VerificationImages(@Value("${app.verification.document-key:}") String encoded) {
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(encoded.strip());
        } catch (IllegalArgumentException malformed) {
            bytes = new byte[0];
        }
        key = bytes.length == 32 ? new SecretKeySpec(bytes, "AES") : null;
    }

    byte[] encode(MultipartFile file, UUID applicant, UUID id) {
        if (key == null) throw new BusinessException(ErrorCode.VERIFICATION_UNAVAILABLE);
        byte[] nonce = new byte[NONCE_SIZE];
        random.nextBytes(nonce);
        byte[] encrypted = crypt(Cipher.ENCRYPT_MODE, nonce, normalize(file), applicant, id);
        return ByteBuffer.allocate(nonce.length + encrypted.length).put(nonce).put(encrypted).array();
    }

    byte[] decode(byte[] stored, UUID applicant, UUID id) {
        if (stored.length < NONCE_SIZE + 16) throw new BusinessException(ErrorCode.VERIFICATION_UNAVAILABLE);
        byte[] nonce = new byte[NONCE_SIZE];
        byte[] encrypted = new byte[stored.length - NONCE_SIZE];
        ByteBuffer.wrap(stored).get(nonce).get(encrypted);
        return crypt(Cipher.DECRYPT_MODE, nonce, encrypted, applicant, id);
    }

    private byte[] crypt(int mode, byte[] nonce, byte[] data, UUID applicant, UUID id) {
        if (key == null) throw new BusinessException(ErrorCode.VERIFICATION_UNAVAILABLE);
        try {
            var cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(mode, key, new GCMParameterSpec(128, nonce));
            cipher.updateAAD((applicant + "/" + id).getBytes(StandardCharsets.UTF_8));
            return cipher.doFinal(data);
        } catch (GeneralSecurityException failure) {
            throw new BusinessException(ErrorCode.VERIFICATION_UNAVAILABLE);
        }
    }

    // Decode and re-encode pixels. Never retain the upload name, EXIF or embedded preview.
    private byte[] normalize(MultipartFile file) {
        try (var stream = file.getInputStream(); var input = new MemoryCacheImageInputStream(stream)) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) throw new BusinessException(ErrorCode.INVALID_IMAGE);
            var reader = readers.next();
            try {
                String format = reader.getFormatName();
                if (!"jpeg".equalsIgnoreCase(format) && !"png".equalsIgnoreCase(format)) {
                    throw new BusinessException(ErrorCode.INVALID_IMAGE);
                }
                reader.setInput(input, true, true);
                int w = reader.getWidth(0), h = reader.getHeight(0);
                if (w < 1 || h < 1 || w > 4096 || h > 4096 || (long) w * h > 8_000_000) {
                    throw new BusinessException(ErrorCode.INVALID_IMAGE);
                }
                var rgb = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
                var graphics = rgb.createGraphics();
                try {
                    graphics.drawImage(reader.read(0), 0, 0, java.awt.Color.WHITE, null);
                } finally {
                    graphics.dispose();
                }
                var output = new ByteArrayOutputStream();
                ImageIO.write(rgb, "jpeg", output);
                return output.toByteArray();
            } finally {
                reader.dispose();
            }
        } catch (IOException | IllegalArgumentException malformed) {
            throw new BusinessException(ErrorCode.INVALID_IMAGE);
        }
    }
}
