package com.olhub.roomforus.dto.enums;

import com.olhub.roomforus.constant.MessageKeyConstant;
import lombok.Getter;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;

@Getter
@RequiredArgsConstructor
public enum ErrorCode {
    VALIDATION_ERROR(MessageKeyConstant.VALIDATION_ERROR, HttpStatus.BAD_REQUEST),
    FEEDBACK_NOT_FOUND("feedback.not-found", HttpStatus.NOT_FOUND),
    ALREADY_REVIEWED("feedback.reviewed", HttpStatus.CONFLICT),
    RENTAL_INACTIVE("feedback.inactive", HttpStatus.CONFLICT),
    PASSWORD_LENGTH(MessageKeyConstant.PASSWORD_LENGTH, HttpStatus.BAD_REQUEST),
    EMAIL_ALREADY_EXISTS(MessageKeyConstant.EMAIL_ALREADY_EXISTS, HttpStatus.CONFLICT),
    INVALID_CREDENTIALS(MessageKeyConstant.INVALID_CREDENTIALS, HttpStatus.UNAUTHORIZED),
    AUTH_UNAUTHORIZED(MessageKeyConstant.AUTH_UNAUTHORIZED, HttpStatus.UNAUTHORIZED),
    FORBIDDEN(MessageKeyConstant.LISTING_FORBIDDEN, HttpStatus.FORBIDDEN),
    LISTING_NOT_FOUND(MessageKeyConstant.LISTING_NOT_FOUND, HttpStatus.NOT_FOUND),
    INVALID_STATUS_TRANSITION(MessageKeyConstant.LISTING_INVALID_STATUS, HttpStatus.CONFLICT),
    INVALID_IMAGE("listing.image-invalid", HttpStatus.UNSUPPORTED_MEDIA_TYPE),
    IMAGE_TOO_LARGE("listing.image-too-large", HttpStatus.PAYLOAD_TOO_LARGE),
    IMAGE_NOT_FOUND("listing.image-not-found", HttpStatus.NOT_FOUND),
    VERIFICATION_UNAVAILABLE("verification.unavailable", HttpStatus.SERVICE_UNAVAILABLE),
    VERIFICATION_DOCUMENTS("verification.documents", HttpStatus.BAD_REQUEST),
    VERIFICATION_CHECKS("verification.checks", HttpStatus.BAD_REQUEST),
    STORAGE_UNAVAILABLE("listing.storage-unavailable", HttpStatus.SERVICE_UNAVAILABLE),
    VIEWING_INVALID_TIME(MessageKeyConstant.VIEWING_INVALID_TIME, HttpStatus.BAD_REQUEST),
    VIEWING_EXCEEDS_OCCUPANTS(MessageKeyConstant.VIEWING_EXCEEDS_OCCUPANTS, HttpStatus.BAD_REQUEST),
    VIEWING_PETS_NOT_ALLOWED(MessageKeyConstant.VIEWING_PETS_NOT_ALLOWED, HttpStatus.BAD_REQUEST),
    VIEWING_SELF_REQUEST(MessageKeyConstant.VIEWING_SELF_REQUEST, HttpStatus.FORBIDDEN),
    VIEWING_NOT_PUBLISHED(MessageKeyConstant.VIEWING_NOT_PUBLISHED, HttpStatus.BAD_REQUEST),
    VIEWING_DUPLICATE_REQUEST(MessageKeyConstant.VIEWING_DUPLICATE_REQUEST, HttpStatus.CONFLICT),
    VIEWING_REQUEST_NOT_FOUND(MessageKeyConstant.VIEWING_REQUEST_NOT_FOUND, HttpStatus.NOT_FOUND),
    LISTING_NOT_OPEN(MessageKeyConstant.LISTING_NOT_OPEN, HttpStatus.CONFLICT),
    RESET_CODE_INVALID(MessageKeyConstant.RESET_CODE_INVALID, HttpStatus.BAD_REQUEST),
    RESET_CODE_EXPIRED(MessageKeyConstant.RESET_CODE_EXPIRED, HttpStatus.BAD_REQUEST),
    MAIL_DELIVERY_FAILED(MessageKeyConstant.MAIL_DELIVERY_FAILED, HttpStatus.SERVICE_UNAVAILABLE),
    CHAT_NOT_ACCEPTED(MessageKeyConstant.CHAT_NOT_ACCEPTED, HttpStatus.CONFLICT),
    CHAT_OWNER_PHONE_MISSING(MessageKeyConstant.CHAT_OWNER_PHONE_MISSING, HttpStatus.BAD_REQUEST),
    INVOICE_NOT_FOUND(MessageKeyConstant.INVOICE_NOT_FOUND, HttpStatus.NOT_FOUND),
    INVOICE_ALREADY_EXISTS(MessageKeyConstant.INVOICE_ALREADY_EXISTS, HttpStatus.CONFLICT),
    INVOICE_INVALID_METER(MessageKeyConstant.INVOICE_INVALID_METER, HttpStatus.BAD_REQUEST),
    INVOICE_BILLING_MONTH_BEFORE_START(MessageKeyConstant.INVOICE_BILLING_MONTH_BEFORE_START, HttpStatus.BAD_REQUEST),
    INVOICE_OWNER_QR_MISSING(MessageKeyConstant.INVOICE_OWNER_QR_MISSING, HttpStatus.BAD_REQUEST),
    PAYMENT_NOT_FOUND(MessageKeyConstant.PAYMENT_NOT_FOUND, HttpStatus.NOT_FOUND),
    PAYMENT_OWNER_QR_MISSING(MessageKeyConstant.PAYMENT_OWNER_QR_MISSING, HttpStatus.BAD_REQUEST),
    PAYMENT_ALREADY_COMPLETED(MessageKeyConstant.PAYMENT_ALREADY_COMPLETED, HttpStatus.CONFLICT),
    PAYMENT_PENDING_EXISTS(MessageKeyConstant.PAYMENT_PENDING_EXISTS, HttpStatus.CONFLICT),
    PAYMENT_IDEMPOTENCY_CONFLICT(MessageKeyConstant.PAYMENT_IDEMPOTENCY_CONFLICT, HttpStatus.CONFLICT);

    private final String messageKey;
    private final HttpStatus status;
}
