package com.olhub.roomforus.service.mail;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.exception.business.BusinessException;
import java.util.Locale;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

@Slf4j
@Service
public class SmtpPasswordResetMailSender implements PasswordResetMailSender {

    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final boolean mailEnabled;
    private final String fromAddress;

    public SmtpPasswordResetMailSender(
            ObjectProvider<JavaMailSender> mailSenderProvider,
            @Value("${app.mail.enabled:false}") boolean mailEnabled,
            @Value("${app.mail.from:noreply@roomforus.local}") String fromAddress) {
        this.mailSenderProvider = mailSenderProvider;
        this.mailEnabled = mailEnabled;
        this.fromAddress = fromAddress;
    }

    @Override
    public void sendResetCode(String toEmail, String fullName, String code, int ttlMinutes, Locale locale) {
        if (!mailEnabled) {
            log.info("[DEV MAIL] Password reset code for {}: {} (expires in {} minutes)", toEmail, code, ttlMinutes);
            return;
        }
        JavaMailSender sender = mailSenderProvider.getIfAvailable();
        if (sender == null || fromAddress == null || fromAddress.isBlank()) {
            log.error("SMTP mail is enabled but JavaMailSender or app.mail.from is not configured");
            throw new BusinessException(ErrorCode.MAIL_DELIVERY_FAILED);
        }

        boolean english = locale != null && Locale.ENGLISH.getLanguage().equalsIgnoreCase(locale.getLanguage());
        String displayName = (fullName == null || fullName.isBlank()) ? (english ? "there" : "bạn") : fullName;

        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(fromAddress);
        message.setTo(toEmail);
        if (english) {
            message.setSubject("RoomForUs — Password recovery code");
            message.setText("""
                    Hello %s,

                    Your RoomForUs password recovery code is: %s

                    This code expires in %d minutes and can only be used once.
                    If you did not request a password reset, you can ignore this email.
                    """.formatted(displayName, code, ttlMinutes));
        } else {
            message.setSubject("RoomForUs — Mã khôi phục mật khẩu");
            message.setText("""
                    Xin chào %s,

                    Mã khôi phục mật khẩu RoomForUs của bạn là: %s

                    Mã có hiệu lực trong %d phút và chỉ sử dụng được một lần.
                    Nếu bạn không yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này.
                    """.formatted(displayName, code, ttlMinutes));
        }

        try {
            sender.send(message);
            log.info("Sent password reset email via SMTP to {}", toEmail);
        } catch (MailException exception) {
            log.error("Failed to send password reset email to {}", toEmail, exception);
            throw new BusinessException(ErrorCode.MAIL_DELIVERY_FAILED);
        }
    }
}
