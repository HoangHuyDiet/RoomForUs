package com.olhub.roomforus.controller;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.CreatePaymentRequest;
import com.olhub.roomforus.dto.request.RejectPaymentRequest;
import com.olhub.roomforus.dto.response.ContractPaymentQrResponse;
import com.olhub.roomforus.dto.response.PaymentTransactionResponse;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.service.message.MessageService;
import com.olhub.roomforus.service.payment.PaymentService;
import com.olhub.roomforus.utils.SecurityUtils;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Slf4j
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class PaymentController {

    private final PaymentService payments;
    private final MessageService messages;

    @GetMapping("/payments/contracts/{contractId}/qr-info")
    public ResponseGeneral<ContractPaymentQrResponse> contractQrInfo(
            @PathVariable UUID contractId, Locale locale) {
        var data = payments.getContractQrInfo(currentUser(), contractId);
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.PAYMENT_LOADED, locale), data);
    }

    @PostMapping("/payments")
    public ResponseEntity<ResponseGeneral<PaymentTransactionResponse>> create(
            @Valid @RequestBody CreatePaymentRequest input,
            Locale locale) {
        var result = payments.create(currentUser(), input);
        HttpStatus status = result.created() ? HttpStatus.CREATED : HttpStatus.OK;
        return ResponseEntity.status(status).body(new ResponseGeneral<>(
                "OK", messages.getMessage(MessageKeyConstant.PAYMENT_CREATED, locale), result.transaction()));
    }

    @PostMapping("/payments/{id}/confirm")
    public ResponseGeneral<PaymentTransactionResponse> confirm(
            @PathVariable UUID id, Locale locale) {
        var data = payments.confirm(currentUser(), id);
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.PAYMENT_CONFIRMED, locale), data);
    }

    @PostMapping("/payments/{id}/reject")
    public ResponseGeneral<PaymentTransactionResponse> reject(
            @PathVariable UUID id,
            @Valid @RequestBody(required = false) RejectPaymentRequest input,
            Locale locale) {
        String note = input != null ? input.note() : null;
        var data = payments.reject(currentUser(), id, note);
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.PAYMENT_REJECTED, locale), data);
    }

    @GetMapping("/me/payments")
    public ResponseGeneral<List<PaymentTransactionResponse>> listMine(Locale locale) {
        var data = payments.listMine(currentUser());
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.PAYMENT_LOADED, locale), data);
    }

    @GetMapping("/payments/contracts/{contractId}")
    public ResponseGeneral<List<PaymentTransactionResponse>> listForContract(
            @PathVariable UUID contractId, Locale locale) {
        var data = payments.listForContract(currentUser(), contractId);
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.PAYMENT_LOADED, locale), data);
    }

    @GetMapping("/payments/{id}")
    public ResponseGeneral<PaymentTransactionResponse> detail(@PathVariable UUID id, Locale locale) {
        var data = payments.getById(currentUser(), id);
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.PAYMENT_LOADED, locale), data);
    }

    private UUID currentUser() {
        return SecurityUtils.getCurrentUserId()
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
    }
}
