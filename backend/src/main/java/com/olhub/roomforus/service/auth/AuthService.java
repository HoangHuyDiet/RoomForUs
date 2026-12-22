package com.olhub.roomforus.service.auth;

import com.olhub.roomforus.dto.request.LoginRequest;
import com.olhub.roomforus.dto.request.RegisterRequest;
import com.olhub.roomforus.dto.response.LoginResponse;
import com.olhub.roomforus.dto.response.UserResponse;
import java.util.UUID;

public interface AuthService {

    UserResponse register(RegisterRequest request);

    LoginResponse login(LoginRequest request);

    UserResponse currentUser(UUID id);

    UserResponse updatePhone(UUID id, String phone);
}
