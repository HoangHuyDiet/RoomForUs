package com.olhub.roomforus.controller;

import com.olhub.roomforus.service.payment.PaymentQrService;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/payment-qrs")
@RequiredArgsConstructor
public class PaymentQrController {

    private final PaymentQrService qrService;

    @GetMapping("/{id}")
    public ResponseEntity<byte[]> read(@PathVariable UUID id) {
        var qr = qrService.read(id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(qr.contentType()))
                .cacheControl(CacheControl.maxAge(1, TimeUnit.DAYS).cachePublic())
                .body(qr.bytes());
    }
}
