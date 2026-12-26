package com.olhub.roomforus.service.invoice;

import com.olhub.roomforus.dto.request.CreateInvoiceRequest;
import com.olhub.roomforus.dto.response.InvoiceResponse;
import java.util.List;
import java.util.UUID;

public interface InvoiceService {
    InvoiceResponse create(UUID ownerId, UUID contractId, CreateInvoiceRequest input);

    List<InvoiceResponse> listForContract(UUID actorId, UUID contractId);

    List<InvoiceResponse> listMine(UUID tenantId);

    InvoiceResponse getById(UUID actorId, UUID invoiceId);
}
