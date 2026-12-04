package com.olhub.roomforus.dto.response;

public record LoginResponse(String accessToken, String tokenType, long expiresIn, UserResponse user) {
}
