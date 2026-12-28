package com.olhub.roomforus.service.payment;

import com.olhub.roomforus.dto.request.CreatePaymentRequest;
import com.olhub.roomforus.dto.response.ContractPaymentQrResponse;
import com.olhub.roomforus.dto.response.InvoiceResponse;
import com.olhub.roomforus.dto.response.PaymentTransactionResponse;
import java.util.List;
import java.util.UUID;

public interface PaymentService {

    record CreateResult(PaymentTransactionResponse transaction, boolean created) {}

    ContractPaymentQrResponse getContractQrInfo(UUID actorId, UUID contractId);

    CreateResult create(UUID payerId, CreatePaymentRequest input);

    PaymentTransactionResponse confirm(UUID ownerId, UUID transactionId);

    PaymentTransactionResponse reject(UUID ownerId, UUID transactionId, String note);

    InvoiceResponse confirmInvoice(UUID ownerId, UUID invoiceId);

    InvoiceResponse rejectInvoice(UUID ownerId, UUID invoiceId, String note);

    List<PaymentTransactionResponse> listMine(UUID userId);

    List<PaymentTransactionResponse> listForContract(UUID actorId, UUID contractId);

    PaymentTransactionResponse getById(UUID actorId, UUID transactionId);
}
