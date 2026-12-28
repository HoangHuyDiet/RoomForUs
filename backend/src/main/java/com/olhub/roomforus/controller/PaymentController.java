package com.olhub.roomforus.controller;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.CreatePaymentRequest;
import com.olhub.roomforus.dto.request.SimulateVnpayCallbackRequest;
import com.olhub.roomforus.dto.response.PaymentTransactionResponse;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.service.message.MessageService;
import com.olhub.roomforus.service.payment.PaymentService;
import com.olhub.roomforus.utils.SecurityUtils;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.HtmlUtils;

@Slf4j
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class PaymentController {

    private final PaymentService payments;
    private final MessageService messages;

    @PostMapping("/payments")
    public ResponseEntity<ResponseGeneral<PaymentTransactionResponse>> create(
            @Valid @RequestBody CreatePaymentRequest input,
            HttpServletRequest servletRequest,
            Locale locale) {
        String clientIp = servletRequest.getRemoteAddr();
        var result = payments.create(currentUser(), input, clientIp);
        HttpStatus status = result.created() ? HttpStatus.CREATED : HttpStatus.OK;
        return ResponseEntity.status(status).body(new ResponseGeneral<>(
                "OK", messages.getMessage(MessageKeyConstant.PAYMENT_CREATED, locale), result.transaction()));
    }

    @PostMapping("/payments/{id}/vnpay/callback")
    public ResponseGeneral<PaymentTransactionResponse> simulateCallback(
            @PathVariable UUID id,
            @Valid @RequestBody SimulateVnpayCallbackRequest input,
            Locale locale) {
        var data = payments.simulateSandboxCallback(
                currentUser(), id, input.responseCode(), input.transactionNo());
        return new ResponseGeneral<>("OK", messages.getMessage(MessageKeyConstant.PAYMENT_UPDATED, locale), data);
    }

    @GetMapping("/payments/vnpay/ipn")
    public Map<String, String> vnpayIpn(@RequestParam Map<String, String> params) {
        var result = payments.handleVnpayCallback(params);
        return Map.of("RspCode", result.rspCode(), "Message", result.message());
    }

    @GetMapping(value = "/payments/vnpay/return", produces = MediaType.TEXT_HTML_VALUE)
    public ResponseEntity<String> vnpayReturn(@RequestParam Map<String, String> params) {
        var result = payments.handleVnpayCallback(params);
        var tx = result.transaction();
        boolean succeeded = tx != null && "SUCCEEDED".equals(tx.status());
        String heading = succeeded ? "Thanh toán thành công" : "Thanh toán chưa hoàn tất";
        String detail = tx != null
                ? "Mã giao dịch: " + HtmlUtils.htmlEscape(tx.providerRef())
                        + " · Trạng thái: " + HtmlUtils.htmlEscape(tx.status())
                : HtmlUtils.htmlEscape(result.message());
        String html = """
                <!doctype html>
                <html lang="vi">
                <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
                <title>RoomForUs — VNPay Sandbox</title></head>
                <body style="font-family:sans-serif;padding:24px;background:#F7F9F6;color:#17352D;">
                  <h2>%s</h2>
                  <p>%s</p>
                  <p>Bạn có thể quay lại ứng dụng RoomForUs và bấm <strong>Kiểm tra lại trạng thái</strong>.</p>
                </body>
                </html>
                """.formatted(heading, detail);
        return ResponseEntity.ok(html);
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
