package com.olhub.roomforus.dto.request;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.entity.PaymentTransaction;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.UUID;

public record CreatePaymentRequest(
        @NotNull(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}") UUID contractId,
        @NotNull(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}") PaymentTransaction.Type type,
        UUID invoiceId,
        @DecimalMin(value = "1000", message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Digits(integer = 14, fraction = 0, message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        BigDecimal amount,
        @Size(max = 255, message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}") String description,
        @NotBlank(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Size(max = 100, message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}") String idempotencyKey) {

    public CreatePaymentRequest {
        description = description == null || description.isBlank() ? null : description.strip();
        idempotencyKey = idempotencyKey == null ? null : idempotencyKey.strip();
    }
}
