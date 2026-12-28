package com.olhub.roomforus.service.auth;

import com.olhub.roomforus.dto.request.LoginRequest;
import com.olhub.roomforus.dto.request.RegisterRequest;
import com.olhub.roomforus.dto.response.LoginResponse;
import com.olhub.roomforus.dto.response.UserResponse;
import java.util.UUID;
import org.springframework.web.multipart.MultipartFile;

public interface AuthService {
    void changePassword(UUID id, String currentPassword, String newPassword);

    UserResponse register(RegisterRequest request);

    LoginResponse login(LoginRequest request);

    UserResponse currentUser(UUID id);

    UserResponse updatePhone(UUID id, String phone);

    UserResponse updatePaymentQr(UUID id, MultipartFile file);

    UserResponse removePaymentQr(UUID id);
}
