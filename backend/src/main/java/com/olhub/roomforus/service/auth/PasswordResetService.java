package com.olhub.roomforus.service.auth;

import java.util.Locale;

public interface PasswordResetService {
    void requestReset(String email, Locale locale);

    void resetPassword(String email, String code, String newPassword);
}
