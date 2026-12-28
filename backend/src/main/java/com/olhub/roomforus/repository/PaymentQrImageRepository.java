package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.PaymentQrImage;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PaymentQrImageRepository extends JpaRepository<PaymentQrImage, UUID> {
    List<PaymentQrImage> findByOwnerId(UUID ownerId);
}
