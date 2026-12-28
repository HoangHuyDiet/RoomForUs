package com.olhub.roomforus.service.invoice.impl;

import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.CreateInvoiceRequest;
import com.olhub.roomforus.dto.response.InvoiceResponse;
import com.olhub.roomforus.entity.Invoice;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.RentalContract;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.InvoiceRepository;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.RentalContractRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.service.invoice.InvoiceService;
import com.olhub.roomforus.service.payment.PaymentQrService;
import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.hibernate.exception.ConstraintViolationException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class InvoiceServiceImpl implements InvoiceService {

    private final InvoiceRepository invoices;
    private final RentalContractRepository contracts;
    private final ListingRepository listings;
    private final UserRepository users;
    private final PaymentQrService paymentQrs;

    @Override
    @Transactional
    public InvoiceResponse create(UUID ownerId, UUID contractId, CreateInvoiceRequest input) {
        log.info("(create) owner: {}, contract: {}, month: {}", ownerId, contractId, input.billingMonth());

        RentalContract contract = contracts.lockById(contractId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));
        Listing listing = listings.findById(contract.getListingId())
                .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));

        if (!listing.getOwnerId().equals(ownerId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.INVOICE_FORBIDDEN);
        }
        if (contract.getEndedAt() != null) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION, MessageKeyConstant.INVOICE_CONTRACT_ENDED);
        }
        if (contract.getStartsOn() != null
                && YearMonth.parse(input.billingMonth()).isBefore(YearMonth.from(contract.getStartsOn()))) {
            throw new BusinessException(ErrorCode.INVOICE_BILLING_MONTH_BEFORE_START);
        }
        if (input.electricEnd() < input.electricStart() || input.waterEnd() < input.waterStart()) {
            throw new BusinessException(ErrorCode.INVOICE_INVALID_METER);
        }
        if (invoices.existsByContractIdAndBillingMonth(contractId, input.billingMonth())) {
            throw new BusinessException(ErrorCode.INVOICE_ALREADY_EXISTS);
        }

        User owner = users.findById(ownerId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));
        if (owner.getPaymentQrId() == null) {
            throw new BusinessException(ErrorCode.INVOICE_OWNER_QR_MISSING);
        }

        BigDecimal roomRent = input.roomRent() != null ? input.roomRent() : contract.getMonthlyRent();
        int electricUsage = input.electricEnd() - input.electricStart();
        int waterUsage = input.waterEnd() - input.waterStart();
        BigDecimal electricAmount = input.electricUnitPrice().multiply(BigDecimal.valueOf(electricUsage));
        BigDecimal waterAmount = input.waterUnitPrice().multiply(BigDecimal.valueOf(waterUsage));
        BigDecimal totalAmount = roomRent.add(electricAmount).add(waterAmount);

        Invoice invoice = new Invoice();
        invoice.setContractId(contractId);
        invoice.setBillingMonth(input.billingMonth());
        invoice.setRoomRent(roomRent);
        invoice.setElectricStart(input.electricStart());
        invoice.setElectricEnd(input.electricEnd());
        invoice.setElectricUnitPrice(input.electricUnitPrice());
        invoice.setElectricAmount(electricAmount);
        invoice.setWaterStart(input.waterStart());
        invoice.setWaterEnd(input.waterEnd());
        invoice.setWaterUnitPrice(input.waterUnitPrice());
        invoice.setWaterAmount(waterAmount);
        invoice.setTotalAmount(totalAmount);
        invoice.setDueDate(input.dueDate());
        invoice.setNote(input.note());
        invoice.setStatus(Invoice.Status.UNPAID);
        invoice.setPaymentQrId(owner.getPaymentQrId());

        Invoice saved;
        try {
            saved = invoices.saveAndFlush(invoice);
        } catch (DataIntegrityViolationException exception) {
            if (exception.getCause() instanceof ConstraintViolationException constraint
                    && "uq_invoices_contract_month".equals(constraint.getConstraintName())) {
                throw new BusinessException(ErrorCode.INVOICE_ALREADY_EXISTS);
            }
            throw exception;
        }

        User tenant = users.findById(contract.getTenantId()).orElse(null);
        return toResponse(saved, contract, listing, tenant, owner);
    }

    @Override
    @Transactional(readOnly = true)
    public List<InvoiceResponse> listForContract(UUID actorId, UUID contractId) {
        log.info("(listForContract) actor: {}, contract: {}", actorId, contractId);
        RentalContract contract = contracts.findById(contractId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));
        Listing listing = listings.findById(contract.getListingId())
                .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));

        if (!listing.getOwnerId().equals(actorId) && !contract.getTenantId().equals(actorId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.INVOICE_FORBIDDEN);
        }

        User tenant = users.findById(contract.getTenantId()).orElse(null);
        User owner = users.findById(listing.getOwnerId()).orElse(null);
        return invoices.findByContractIdOrderByBillingMonthDescCreatedAtDesc(contractId).stream()
                .map(invoice -> toResponse(invoice, contract, listing, tenant, owner))
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<InvoiceResponse> listMine(UUID tenantId) {
        log.info("(listMine) tenant: {}", tenantId);
        List<RentalContract> tenantContracts = contracts.findByTenantIdOrderByCreatedAtDescIdDesc(tenantId);
        if (tenantContracts.isEmpty()) {
            return List.of();
        }
        Map<UUID, RentalContract> contractById = tenantContracts.stream()
                .collect(Collectors.toMap(RentalContract::getId, Function.identity()));
        List<UUID> listingIds = tenantContracts.stream().map(RentalContract::getListingId).distinct().toList();
        Map<UUID, Listing> listingById = listings.findAllById(listingIds).stream()
                .collect(Collectors.toMap(Listing::getId, Function.identity()));
        List<UUID> ownerIds = listingById.values().stream()
                .map(Listing::getOwnerId).filter(Objects::nonNull).distinct().toList();
        Map<UUID, User> ownerById = users.findAllById(ownerIds).stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));
        User tenant = users.findById(tenantId).orElse(null);

        return invoices.findByContractIdInOrderByBillingMonthDescCreatedAtDesc(contractById.keySet()).stream()
                .map(invoice -> {
                    RentalContract contract = contractById.get(invoice.getContractId());
                    Listing listing = contract != null ? listingById.get(contract.getListingId()) : null;
                    User owner = listing != null ? ownerById.get(listing.getOwnerId()) : null;
                    return toResponse(invoice, contract, listing, tenant, owner);
                })
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public InvoiceResponse getById(UUID actorId, UUID invoiceId) {
        log.info("(getById) actor: {}, invoice: {}", actorId, invoiceId);
        Invoice invoice = invoices.findById(invoiceId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));
        RentalContract contract = contracts.findById(invoice.getContractId())
                .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));
        Listing listing = listings.findById(contract.getListingId())
                .orElseThrow(() -> new BusinessException(ErrorCode.INVOICE_NOT_FOUND));

        if (!listing.getOwnerId().equals(actorId) && !contract.getTenantId().equals(actorId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MessageKeyConstant.INVOICE_FORBIDDEN);
        }

        User tenant = users.findById(contract.getTenantId()).orElse(null);
        User owner = users.findById(listing.getOwnerId()).orElse(null);
        return toResponse(invoice, contract, listing, tenant, owner);
    }

    public InvoiceResponse toResponse(
            Invoice invoice, RentalContract contract, Listing listing, User tenant, User owner) {
        UUID qrId = invoice.getPaymentQrId() != null
                ? invoice.getPaymentQrId()
                : (owner != null ? owner.getPaymentQrId() : null);
        return new InvoiceResponse(
                invoice.getId(),
                invoice.getContractId(),
                contract != null ? contract.getListingId() : null,
                listing != null ? listing.getTitle() : null,
                contract != null ? contract.getTenantId() : null,
                tenant != null ? tenant.getFullName() : null,
                owner != null ? owner.getFullName() : null,
                owner != null ? owner.getPhone() : null,
                invoice.getBillingMonth(),
                invoice.getRoomRent(),
                invoice.getElectricStart(),
                invoice.getElectricEnd(),
                invoice.getElectricEnd() - invoice.getElectricStart(),
                invoice.getElectricUnitPrice(),
                invoice.getElectricAmount(),
                invoice.getWaterStart(),
                invoice.getWaterEnd(),
                invoice.getWaterEnd() - invoice.getWaterStart(),
                invoice.getWaterUnitPrice(),
                invoice.getWaterAmount(),
                invoice.getTotalAmount(),
                invoice.getDueDate(),
                invoice.getNote(),
                invoice.getStatus().name(),
                paymentQrs.publicUrl(qrId),
                invoice.getPaymentReportedAt(),
                invoice.getPaymentRejectedAt(),
                invoice.getPaymentFeedback(),
                invoice.getPaidAt(),
                invoice.getCreatedAt()
        );
    }
}
