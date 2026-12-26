package com.olhub.roomforus.dto.request;

import com.olhub.roomforus.constant.MessageKeyConstant;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ForgotPasswordRequest(
        @NotBlank(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Email(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Size(max = 254, message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}") String email) {

    public ForgotPasswordRequest {
        email = email == null ? null : email.strip();
    }
}
