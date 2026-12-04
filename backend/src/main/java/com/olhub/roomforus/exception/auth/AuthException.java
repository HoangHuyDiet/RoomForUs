package com.olhub.roomforus.exception.auth;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.exception.BaseException;

public class AuthException extends BaseException {

    public AuthException(ErrorCode errorCode) {
        super(errorCode);
    }
}
