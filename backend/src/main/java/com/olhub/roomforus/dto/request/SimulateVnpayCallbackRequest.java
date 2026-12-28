package com.olhub.roomforus.dto.request;

import com.olhub.roomforus.constant.MessageKeyConstant;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record SimulateVnpayCallbackRequest(
        @NotBlank(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Pattern(regexp = "^\\d{2}$", message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}") String responseCode,
        @Size(max = 64, message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}") String transactionNo) {

    public SimulateVnpayCallbackRequest {
        responseCode = responseCode == null ? null : responseCode.strip();
        transactionNo = transactionNo == null || transactionNo.isBlank() ? null : transactionNo.strip();
    }
}
