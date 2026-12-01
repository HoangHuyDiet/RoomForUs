package com.olhub.roomforus.dto.response;

public record ResponseGeneral<T>(String code, String message, T data) {

    public static ResponseGeneral<Void> error(String code, String message) {
        return new ResponseGeneral<>(code, message, null);
    }
}
