package com.olhub.roomforus.dto.request;

import com.olhub.roomforus.constant.MessageKeyConstant;
import jakarta.validation.constraints.Size;

public record RejectPaymentRequest(
        @Size(max = 500, message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}") String note) {

    public RejectPaymentRequest {
        note = note == null || note.isBlank() ? null : note.strip();
    }
}
