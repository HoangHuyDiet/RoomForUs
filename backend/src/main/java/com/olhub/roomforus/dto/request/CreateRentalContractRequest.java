package com.olhub.roomforus.dto.request;

import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;

public record CreateRentalContractRequest(
        @NotBlank @Email @Size(max = 254) String tenantEmail,
        @NotNull @PastOrPresent LocalDate startsOn,
        @NotNull @Positive @Digits(integer = 14, fraction = 0) BigDecimal monthlyRent) {
}
