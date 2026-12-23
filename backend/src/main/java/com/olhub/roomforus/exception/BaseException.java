package com.olhub.roomforus.exception;

import com.olhub.roomforus.dto.enums.ErrorCode;
import lombok.Getter;

@Getter
public abstract class BaseException extends RuntimeException {

    private final ErrorCode errorCode;
    private final String messageKey;

    protected BaseException(ErrorCode errorCode) {
        this(errorCode, errorCode.getMessageKey());
    }

    protected BaseException(ErrorCode errorCode, String messageKey) {
        super(errorCode.name());
        this.errorCode = errorCode;
        this.messageKey = messageKey;
    }
}
