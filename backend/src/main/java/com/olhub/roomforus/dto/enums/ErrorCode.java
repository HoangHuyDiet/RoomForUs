package com.olhub.roomforus.dto.enums;

import com.olhub.roomforus.constant.MessageKeyConstant;
import lombok.Getter;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;

@Getter
@RequiredArgsConstructor
public enum ErrorCode {
    VALIDATION_ERROR(MessageKeyConstant.VALIDATION_ERROR, HttpStatus.BAD_REQUEST),
    PASSWORD_LENGTH(MessageKeyConstant.PASSWORD_LENGTH, HttpStatus.BAD_REQUEST),
    EMAIL_ALREADY_EXISTS(MessageKeyConstant.EMAIL_ALREADY_EXISTS, HttpStatus.CONFLICT),
    INVALID_CREDENTIALS(MessageKeyConstant.INVALID_CREDENTIALS, HttpStatus.UNAUTHORIZED),
    AUTH_UNAUTHORIZED(MessageKeyConstant.AUTH_UNAUTHORIZED, HttpStatus.UNAUTHORIZED);

    private final String messageKey;
    private final HttpStatus status;
}
