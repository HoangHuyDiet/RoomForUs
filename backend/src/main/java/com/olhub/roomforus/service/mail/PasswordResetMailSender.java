package com.olhub.roomforus.service.mail;

import java.util.Locale;

public interface PasswordResetMailSender {
    void verifyReady();

    void sendResetCode(String toEmail, String fullName, String code, int ttlMinutes, Locale locale);
}
