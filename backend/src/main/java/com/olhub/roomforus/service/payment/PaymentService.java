package com.olhub.roomforus.service.payment;

import com.olhub.roomforus.dto.request.CreatePaymentRequest;
import com.olhub.roomforus.dto.response.PaymentTransactionResponse;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public interface PaymentService {

    record CreateResult(PaymentTransactionResponse transaction, boolean created) {}

    record VnpayIpnResult(String rspCode, String message, PaymentTransactionResponse transaction) {}

    CreateResult create(UUID payerId, CreatePaymentRequest input, String clientIp);

    VnpayIpnResult handleVnpayCallback(Map<String, String> vnpParams);

    PaymentTransactionResponse simulateSandboxCallback(
            UUID payerId, UUID transactionId, String responseCode, String transactionNo);

    List<PaymentTransactionResponse> listMine(UUID userId);

    List<PaymentTransactionResponse> listForContract(UUID actorId, UUID contractId);

    PaymentTransactionResponse getById(UUID actorId, UUID transactionId);
}
