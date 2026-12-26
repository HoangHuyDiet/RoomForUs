package com.olhub.roomforus.dto.request;

import com.olhub.roomforus.constant.MessageKeyConstant;
import jakarta.validation.constraints.NotNull;

public record UpdateContactSharingRequest(
        @NotNull(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}") Boolean shared) {}
