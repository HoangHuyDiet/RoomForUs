package com.olhub.roomforus.dto.request;

import com.olhub.roomforus.constant.MessageKeyConstant;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SendChatMessageRequest(
        @NotBlank(message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}")
        @Size(max = 1000, message = "{" + MessageKeyConstant.VALIDATION_ERROR + "}") String content) {

    public SendChatMessageRequest {
        content = content == null ? null : content.strip();
    }
}
