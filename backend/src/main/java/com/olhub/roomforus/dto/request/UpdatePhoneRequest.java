package com.olhub.roomforus.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record UpdatePhoneRequest(@NotBlank @Pattern(regexp = "\\+?[0-9]{9,15}") String phone) {
}
