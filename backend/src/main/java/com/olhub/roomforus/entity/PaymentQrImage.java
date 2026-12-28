package com.olhub.roomforus.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "payment_qr_images")
public class PaymentQrImage extends AuditEntity {

    @Column(nullable = false)
    private UUID ownerId;

    @Column(nullable = false, length = 32)
    private String contentType;

    @Column(nullable = false)
    private byte[] imageBytes;
}
