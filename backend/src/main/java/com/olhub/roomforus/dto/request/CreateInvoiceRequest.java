package com.olhub.roomforus.dto.request;

import com.olhub.roomforus.constant.MessageKeyConstant;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;

public record CreateInvoiceRequest(
        @NotBlank(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Pattern(regexp = "^\\d{4}-(0[1-9]|1[0-2])$", message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        String billingMonth,

        @DecimalMin(value = "0", message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Digits(integer = 14, fraction = 0, message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        BigDecimal roomRent,

        @NotNull(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Min(value = 0, message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        Integer electricStart,

        @NotNull(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Min(value = 0, message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        Integer electricEnd,

        @NotNull(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @DecimalMin(value = "0", message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Digits(integer = 14, fraction = 0, message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        BigDecimal electricUnitPrice,

        @NotNull(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Min(value = 0, message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        Integer waterStart,

        @NotNull(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Min(value = 0, message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        Integer waterEnd,

        @NotNull(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @DecimalMin(value = "0", message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Digits(integer = 14, fraction = 0, message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        BigDecimal waterUnitPrice,

        LocalDate dueDate,

        @Size(max = 1000, message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        String note) {

    public CreateInvoiceRequest {
        billingMonth = billingMonth == null ? null : billingMonth.strip();
        note = note == null || note.isBlank() ? null : note.strip();
    }
}
