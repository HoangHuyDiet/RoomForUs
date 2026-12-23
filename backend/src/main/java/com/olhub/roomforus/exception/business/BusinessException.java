package com.olhub.roomforus.exception.business;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.exception.BaseException;

public class BusinessException extends BaseException {

    public BusinessException(ErrorCode errorCode) {
        super(errorCode);
    }

    public BusinessException(ErrorCode errorCode, String messageKey) {
        super(errorCode, messageKey);
    }
}
