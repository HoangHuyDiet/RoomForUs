package com.olhub.roomforus.controller;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.SimulateVnpayCallbackRequest;
import com.olhub.roomforus.dto.response.PaymentTransactionResponse;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.service.message.MessageService;
import com.olhub.roomforus.service.payment.PaymentService;
import com.olhub.roomforus.utils.SecurityUtils;
import jakarta.validation.Valid;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
@ConditionalOnProperty(prefix = "app.vnpay", name = "simulation-enabled", havingValue = "true")
public class SandboxPaymentController {

    private final PaymentService payments;
    private final MessageService messages;

    @PostMapping("/payments/{id}/vnpay/callback")
    public ResponseGeneral<PaymentTransactionResponse> simulateCallback(
            @PathVariable UUID id,
            @Valid @RequestBody SimulateVnpayCallbackRequest input,
            Locale locale) {
        var data = payments.simulateSandboxCallback(
                currentUser(), id, input.responseCode(), input.transactionNo());
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.PAYMENT_UPDATED, locale), data);
    }

    private UUID currentUser() {
        return SecurityUtils.getCurrentUserId()
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
    }
}
