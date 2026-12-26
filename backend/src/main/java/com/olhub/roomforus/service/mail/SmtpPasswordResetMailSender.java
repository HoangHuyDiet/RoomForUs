package com.olhub.roomforus.service.mail;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.exception.business.BusinessException;
import jakarta.annotation.PostConstruct;
import java.util.Locale;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@Profile("!test & !local-mail")
public class SmtpPasswordResetMailSender implements PasswordResetMailSender {

    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final boolean mailEnabled;
    private final String mailHost;
    private final String mailUsername;
    private final String mailPassword;
    private final String fromAddress;

    public SmtpPasswordResetMailSender(
            ObjectProvider<JavaMailSender> mailSenderProvider,
            @Value("${app.mail.enabled:false}") boolean mailEnabled,
            @Value("${spring.mail.host:}") String mailHost,
            @Value("${spring.mail.username:}") String mailUsername,
            @Value("${spring.mail.password:}") String mailPassword,
            @Value("${app.mail.from:}") String fromAddress) {
        this.mailSenderProvider = mailSenderProvider;
        this.mailEnabled = mailEnabled;
        this.mailHost = mailHost;
        this.mailUsername = mailUsername;
        this.mailPassword = mailPassword;
        this.fromAddress = fromAddress;
    }

    @PostConstruct
    void validateStartupConfiguration() {
        if (!mailEnabled) {
            log.warn("SMTP password reset mail is disabled (app.mail.enabled=false); "
                    + "forgot-password requests will return MAIL_DELIVERY_FAILED until SMTP is configured "
                    + "or a non-production profile (test/local-mail) is activated");
            return;
        }
        if (mailSenderProvider.getIfAvailable() == null
                || isBlank(mailHost)
                || isBlank(mailUsername)
                || isBlank(mailPassword)
                || isBlank(fromAddress)) {
            throw new IllegalStateException(
                    "app.mail.enabled=true requires spring.mail.host, spring.mail.username, "
                            + "spring.mail.password, app.mail.from, and a configured JavaMailSender");
        }
    }

    @Override
    public void verifyReady() {
        if (!mailEnabled
                || mailSenderProvider.getIfAvailable() == null
                || isBlank(mailHost)
                || isBlank(mailUsername)
                || isBlank(mailPassword)
                || isBlank(fromAddress)) {
            log.warn("Password reset mail delivery unavailable: SMTP mail is disabled or missing required settings");
            throw new BusinessException(ErrorCode.MAIL_DELIVERY_FAILED);
        }
    }

    @Override
    public void sendResetCode(String toEmail, String fullName, String code, int ttlMinutes, Locale locale) {
        verifyReady();
        JavaMailSender sender = mailSenderProvider.getIfAvailable();

        boolean english = locale != null && Locale.ENGLISH.getLanguage().equalsIgnoreCase(locale.getLanguage());
        String displayName = isBlank(fullName) ? (english ? "there" : "bạn") : fullName;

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
            log.info("Sent password reset email via SMTP");
        } catch (MailException exception) {
            log.error("Failed to send password reset email via SMTP", exception);
            throw new BusinessException(ErrorCode.MAIL_DELIVERY_FAILED);
        }
    }

    private boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
