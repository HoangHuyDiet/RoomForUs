package com.olhub.roomforus.service.payment;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.exception.business.BusinessException;
import java.math.BigDecimal;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.Map;
import java.util.TreeMap;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class VnpaySigner {

    private static final ZoneId VIETNAM_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter VNPAY_TIME = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");

    private final String payUrl;
    private final String tmnCode;
    private final String hashSecret;
    private final String returnUrl;

    public VnpaySigner(
            @Value("${app.vnpay.pay-url:https://sandbox.vnpayment.vn/paymentv2/vpcpay.html}") String payUrl,
            @Value("${app.vnpay.tmn-code:ROOMFORUS}") String tmnCode,
            @Value("${app.vnpay.hash-secret:}") String hashSecret,
            @Value("${app.vnpay.return-url:http://127.0.0.1:8080/api/v1/payments/vnpay/return}") String returnUrl) {
        this.payUrl = payUrl;
        this.tmnCode = tmnCode;
        this.hashSecret = hashSecret;
        this.returnUrl = returnUrl;
    }

    public String buildPaymentUrl(
            String providerRef, BigDecimal amountVnd, String orderInfo, String clientIp, Instant now) {
        Map<String, String> params = new TreeMap<>();
        params.put("vnp_Version", "2.1.0");
        params.put("vnp_Command", "pay");
        params.put("vnp_TmnCode", tmnCode);
        params.put("vnp_Amount", amountVnd.multiply(BigDecimal.valueOf(100)).toPlainString());
        params.put("vnp_CurrCode", "VND");
        params.put("vnp_TxnRef", providerRef);
        params.put("vnp_OrderInfo", orderInfo);
        params.put("vnp_OrderType", "other");
        params.put("vnp_Locale", "vn");
        params.put("vnp_ReturnUrl", returnUrl);
        params.put("vnp_IpAddr", (clientIp == null || clientIp.isBlank()) ? "127.0.0.1" : clientIp);
        params.put("vnp_CreateDate", VNPAY_TIME.format(now.atZone(VIETNAM_ZONE)));
        params.put("vnp_ExpireDate", VNPAY_TIME.format(now.plusSeconds(15 * 60L).atZone(VIETNAM_ZONE)));

        String canonical = buildCanonicalQuery(params);
        String secureHash = hmacSha512(canonical);
        return payUrl + "?" + canonical + "&vnp_SecureHash=" + secureHash;
    }

    public Map<String, String> buildSignedCallbackParams(
            String providerRef, BigDecimal amountVnd, String responseCode, String transactionNo) {
        Map<String, String> params = new TreeMap<>();
        params.put("vnp_TmnCode", tmnCode);
        params.put("vnp_TxnRef", providerRef);
        params.put("vnp_Amount", amountVnd.multiply(BigDecimal.valueOf(100)).toPlainString());
        params.put("vnp_ResponseCode", responseCode);
        params.put("vnp_TransactionStatus", "00".equals(responseCode) ? "00" : "02");
        params.put("vnp_TransactionNo", transactionNo);
        params.put("vnp_SecureHash", signParams(params));
        return params;
    }

    public String signParams(Map<String, String> inputParams) {
        Map<String, String> sorted = new TreeMap<>();
        for (Map.Entry<String, String> entry : inputParams.entrySet()) {
            String key = entry.getKey();
            String value = entry.getValue();
            if (key == null || value == null || value.isEmpty()) continue;
            if ("vnp_SecureHash".equals(key) || "vnp_SecureHashType".equals(key)) continue;
            sorted.put(key, value);
        }
        return hmacSha512(buildCanonicalQuery(sorted));
    }

    public boolean isConfigured() {
        return hashSecret != null && !hashSecret.isBlank();
    }

    public boolean verifySignature(Map<String, String> params) {
        String providedHash = params.get("vnp_SecureHash");
        if (!isConfigured() || providedHash == null || providedHash.isBlank()) {
            return false;
        }
        String expected = signParams(params);
        return MessageDigest.isEqual(
                expected.toLowerCase().getBytes(StandardCharsets.UTF_8),
                providedHash.strip().toLowerCase().getBytes(StandardCharsets.UTF_8));
    }

    private String buildCanonicalQuery(Map<String, String> sortedParams) {
        StringBuilder builder = new StringBuilder();
        boolean first = true;
        for (Map.Entry<String, String> entry : sortedParams.entrySet()) {
            if (!first) builder.append('&');
            first = false;
            builder.append(URLEncoder.encode(entry.getKey(), StandardCharsets.US_ASCII));
            builder.append('=');
            builder.append(URLEncoder.encode(entry.getValue(), StandardCharsets.UTF_8));
        }
        return builder.toString();
    }

    private String hmacSha512(String data) {
        if (!isConfigured()) {
            throw new BusinessException(ErrorCode.PAYMENT_UNAVAILABLE);
        }
        try {
            Mac hmac = Mac.getInstance("HmacSHA512");
            SecretKeySpec secretKey = new SecretKeySpec(hashSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA512");
            hmac.init(secretKey);
            byte[] bytes = hmac.doFinal(data.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(bytes);
        } catch (NoSuchAlgorithmException | InvalidKeyException exception) {
            throw new IllegalStateException("Unable to compute VNPay HMAC-SHA512", exception);
        }
    }
}
