package com.olhub.roomforus.constant;

public final class MessageKeyConstant {

    public static final String AUTH_UNAUTHORIZED = "auth.unauthorized";
    public static final String VALIDATION_ERROR = "auth.validation";
    public static final String PASSWORD_LENGTH = "auth.password-length";
    public static final String EMAIL_ALREADY_EXISTS = "auth.email-exists";
    public static final String INVALID_CREDENTIALS = "auth.invalid-credentials";
    public static final String REGISTERED = "auth.registered";
    public static final String SIGNED_IN = "auth.signed-in";
    public static final String PROFILE_LOADED = "auth.profile-loaded";
    public static final String PHONE_UPDATED = "auth.phone-updated";
    public static final String PAYMENT_QR_UPDATED = "auth.payment-qr-updated";
    public static final String PAYMENT_QR_REMOVED = "auth.payment-qr-removed";
    public static final String RESET_CODE_SENT = "auth.reset-code-sent";
    public static final String PASSWORD_RESET = "auth.password-reset";
    public static final String RESET_CODE_INVALID = "auth.reset-code-invalid";
    public static final String RESET_CODE_EXPIRED = "auth.reset-code-expired";
    public static final String MAIL_DELIVERY_FAILED = "auth.mail-delivery-failed";
    public static final String LISTING_SUCCESS = "listing.success";
    public static final String LISTING_FORBIDDEN = "listing.forbidden";
    public static final String LISTING_NOT_FOUND = "listing.not-found";
    public static final String LISTING_INVALID_STATUS = "listing.invalid-status";
    public static final String SAVED_LISTING_SAVED = "saved-listing.saved";
    public static final String SAVED_LISTING_REMOVED = "saved-listing.removed";
    public static final String SAVED_LISTINGS_LOADED = "saved-listing.loaded";
    public static final String VIEWING_SUCCESS = "viewing.success";
    public static final String VIEWING_INVALID_TIME = "viewing.invalid-time";
    public static final String VIEWING_EXCEEDS_OCCUPANTS = "viewing.exceeds-occupants";
    public static final String VIEWING_PETS_NOT_ALLOWED = "viewing.pets-not-allowed";
    public static final String VIEWING_SELF_REQUEST = "viewing.self-request";
    public static final String VIEWING_NOT_PUBLISHED = "viewing.not-published";
    public static final String VIEWING_DUPLICATE_REQUEST = "viewing.duplicate-request";
    public static final String VIEWING_LOADED = "viewing.loaded";
    public static final String VIEWING_STATUS_UPDATED = "viewing.status-updated";
    public static final String VIEWING_CANCELLED = "viewing.cancelled";
    public static final String VIEWING_REQUEST_NOT_FOUND = "viewing.not-found";
    public static final String VIEWING_FORBIDDEN_LIST = "viewing.forbidden-list";
    public static final String VIEWING_FORBIDDEN_OWNER_ACTION = "viewing.forbidden-owner-action";
    public static final String VIEWING_INVALID_STATUS = "viewing.invalid-status";
    public static final String LISTING_NOT_OPEN = "viewing.listing-not-open";
    public static final String CHAT_LOADED = "chat.loaded";
    public static final String CHAT_MESSAGE_SENT = "chat.message-sent";
    public static final String CHAT_CONTACT_UPDATED = "chat.contact-updated";
    public static final String CHAT_NOT_ACCEPTED = "chat.not-accepted";
    public static final String CHAT_FORBIDDEN = "chat.forbidden";
    public static final String CHAT_OWNER_PHONE_MISSING = "chat.owner-phone-missing";
    public static final String INVOICE_CREATED = "invoice.created";
    public static final String INVOICE_LOADED = "invoice.loaded";
    public static final String INVOICE_NOT_FOUND = "invoice.not-found";
    public static final String INVOICE_ALREADY_EXISTS = "invoice.already-exists";
    public static final String INVOICE_INVALID_METER = "invoice.invalid-meter";
    public static final String INVOICE_BILLING_MONTH_BEFORE_START = "invoice.billing-month-before-start";
    public static final String INVOICE_OWNER_QR_MISSING = "invoice.owner-qr-missing";
    public static final String INVOICE_CONTRACT_ENDED = "invoice.contract-ended";
    public static final String INVOICE_FORBIDDEN = "invoice.forbidden";
    public static final String PAYMENT_CREATED = "payment.created";
    public static final String PAYMENT_LOADED = "payment.loaded";
    public static final String PAYMENT_CONFIRMED = "payment.confirmed";
    public static final String PAYMENT_REJECTED = "payment.rejected";
    public static final String PAYMENT_NOT_FOUND = "payment.not-found";
    public static final String PAYMENT_FORBIDDEN = "payment.forbidden";
    public static final String PAYMENT_OWNER_QR_MISSING = "payment.owner-qr-missing";
    public static final String PAYMENT_ALREADY_COMPLETED = "payment.already-completed";
    public static final String PAYMENT_PENDING_EXISTS = "payment.pending-exists";
    public static final String PAYMENT_INVOICE_REQUIRED = "payment.invoice-required";
    public static final String PAYMENT_AMOUNT_MISMATCH = "payment.amount-mismatch";
    public static final String PAYMENT_IDEMPOTENCY_CONFLICT = "payment.idempotency-conflict";
    public static final String PAYMENT_CONTRACT_ENDED = "payment.contract-ended";

    private MessageKeyConstant() {
    }
}
