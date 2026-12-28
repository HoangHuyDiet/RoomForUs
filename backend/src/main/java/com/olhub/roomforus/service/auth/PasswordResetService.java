package com.olhub.roomforus.service.auth;

import java.util.Locale;
import java.util.UUID;

public interface PasswordResetService {
    void requestReset(String email, Locale locale);

    void resetPassword(String email, String code, String newPassword);

    void requestResetForUser(UUID userId, Locale locale);

    void resetPasswordForUser(UUID userId, String code, String newPassword);
}
