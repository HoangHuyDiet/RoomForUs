package com.olhub.roomforus.controller;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.CreateInvoiceRequest;
import com.olhub.roomforus.dto.request.RejectPaymentRequest;
import com.olhub.roomforus.dto.response.InvoiceResponse;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.service.invoice.InvoiceService;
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
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Slf4j
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class InvoiceController {

    private final InvoiceService invoices;
    private final PaymentService payments;
    private final MessageService messages;

    @PostMapping("/rental-contracts/{contractId}/invoices")
    @ResponseStatus(HttpStatus.CREATED)
    public ResponseGeneral<InvoiceResponse> create(
            @PathVariable UUID contractId,
            @Valid @RequestBody CreateInvoiceRequest input,
            Locale locale) {
        log.info("(create) contract: {}", contractId);
        var data = invoices.create(currentUser(), contractId, input);
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.INVOICE_CREATED, locale), data);
    }

    @GetMapping("/rental-contracts/{contractId}/invoices")
    public ResponseGeneral<List<InvoiceResponse>> listForContract(
            @PathVariable UUID contractId,
            Locale locale) {
        log.info("(listForContract) contract: {}", contractId);
        var data = invoices.listForContract(currentUser(), contractId);
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.INVOICE_LOADED, locale), data);
    }

    @GetMapping("/me/invoices")
    public ResponseGeneral<List<InvoiceResponse>> listMine(Locale locale) {
        log.info("(listMine)");
        var data = invoices.listMine(currentUser());
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.INVOICE_LOADED, locale), data);
    }

    @GetMapping("/invoices/{invoiceId}")
    public ResponseGeneral<InvoiceResponse> detail(@PathVariable UUID invoiceId, Locale locale) {
        log.info("(detail) invoice: {}", invoiceId);
        var data = invoices.getById(currentUser(), invoiceId);
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.INVOICE_LOADED, locale), data);
    }

    @PostMapping("/invoices/{invoiceId}/confirm-payment")
    public ResponseGeneral<InvoiceResponse> confirmPayment(
            @PathVariable UUID invoiceId, Locale locale) {
        log.info("(confirmPayment) invoice: {}", invoiceId);
        var data = payments.confirmInvoice(currentUser(), invoiceId);
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.PAYMENT_CONFIRMED, locale), data);
    }

    @PostMapping("/invoices/{invoiceId}/reject-payment")
    public ResponseGeneral<InvoiceResponse> rejectPayment(
            @PathVariable UUID invoiceId,
            @Valid @RequestBody(required = false) RejectPaymentRequest input,
            Locale locale) {
        log.info("(rejectPayment) invoice: {}", invoiceId);
        String note = input != null ? input.note() : null;
        var data = payments.rejectInvoice(currentUser(), invoiceId, note);
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.PAYMENT_REJECTED, locale), data);
    }

    private UUID currentUser() {
        return SecurityUtils.getCurrentUserId()
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
    }
}
