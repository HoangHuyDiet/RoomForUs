package com.olhub.roomforus.dto.request;

import com.olhub.roomforus.constant.MessageKeyConstant;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record ResetPasswordRequest(
        @NotBlank(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Email(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Size(max = 254, message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}") String email,
        @NotBlank(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Pattern(regexp = "^\\d{6}$", message = "{" + MessageKeyConstant.RESET_CODE_INVALID + "}") String code,
        @NotBlank(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Size(min = 8, max = 72, message = "{" + MessageKeyConstant.PASSWORD_LENGTH + "}") String newPassword) {

    public ResetPasswordRequest {
        email = email == null ? null : email.strip();
        code = code == null ? null : code.strip();
    }
}
