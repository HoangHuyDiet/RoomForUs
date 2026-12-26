package com.olhub.roomforus.service.mail;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.exception.business.BusinessException;
import java.util.Locale;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

class SmtpPasswordResetMailSenderTest {

    @Test
    void verifyReadyRejectsDisabledOrIncompleteSmtpConfiguration() {
        JavaMailSender javaMailSender = mock(JavaMailSender.class);

        SmtpPasswordResetMailSender disabled = sender(providerOf(javaMailSender), false,
                "smtp.gmail.com", "user@gmail.com", "app-pass", "user@gmail.com");
        assertThatThrownBy(disabled::verifyReady)
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.MAIL_DELIVERY_FAILED);

        SmtpPasswordResetMailSender missingPassword = sender(providerOf(javaMailSender), true,
                "smtp.gmail.com", "user@gmail.com", " ", "user@gmail.com");
        assertThatThrownBy(missingPassword::verifyReady)
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.MAIL_DELIVERY_FAILED);

        SmtpPasswordResetMailSender missingSenderBean = sender(providerOf(null), true,
                "smtp.gmail.com", "user@gmail.com", "app-pass", "user@gmail.com");
        assertThatThrownBy(missingSenderBean::verifyReady)
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.MAIL_DELIVERY_FAILED);
    }

    @Test
    void startupValidationRejectsEnabledMailWithMissingCredentials() {
        JavaMailSender javaMailSender = mock(JavaMailSender.class);

        SmtpPasswordResetMailSender disabled = sender(providerOf(javaMailSender), false,
                "smtp.gmail.com", "", "", "noreply@roomforus.local");
        disabled.validateStartupConfiguration();

        SmtpPasswordResetMailSender incompleteEnabled = sender(providerOf(javaMailSender), true,
                "smtp.gmail.com", "user@gmail.com", "", "user@gmail.com");
        assertThatThrownBy(incompleteEnabled::validateStartupConfiguration)
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void sendResetCodeSendsEmailViaSmtpWithoutLoggingCodeOrEmail() {
        JavaMailSender javaMailSender = mock(JavaMailSender.class);
        SmtpPasswordResetMailSender mailSender = sender(providerOf(javaMailSender), true,
                "smtp.gmail.com", "sender@gmail.com", "app-pass", "sender@gmail.com");

        Logger logger = (Logger) LoggerFactory.getLogger(SmtpPasswordResetMailSender.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            mailSender.sendResetCode("secret-user@example.test", "An", "839201", 10, Locale.forLanguageTag("vi"));
        } finally {
            logger.detachAppender(appender);
        }

        ArgumentCaptor<SimpleMailMessage> captor = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(javaMailSender).send(captor.capture());
        SimpleMailMessage sent = captor.getValue();
        assertThat(sent.getFrom()).isEqualTo("sender@gmail.com");
        assertThat(sent.getTo()).containsExactly("secret-user@example.test");
        assertThat(sent.getText()).contains("839201").contains("10");

        assertThat(appender.list)
                .extracting(ILoggingEvent::getFormattedMessage)
                .noneSatisfy(msg -> assertThat(msg).contains("839201"))
                .noneSatisfy(msg -> assertThat(msg).contains("secret-user@example.test"));
    }

    @Test
    void inMemoryMailSenderCapturesCodesWithoutLoggingCodeOrEmail() {
        InMemoryPasswordResetMailSender stub = new InMemoryPasswordResetMailSender();
        Logger logger = (Logger) LoggerFactory.getLogger(InMemoryPasswordResetMailSender.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            stub.verifyReady();
            stub.sendResetCode("stub-user@example.test", "An", "492817", 10, Locale.ENGLISH);
        } finally {
            logger.detachAppender(appender);
        }

        assertThat(stub.latestCodeFor("stub-user@example.test")).isEqualTo("492817");
        assertThat(appender.list)
                .extracting(ILoggingEvent::getFormattedMessage)
                .noneSatisfy(msg -> assertThat(msg).contains("492817"))
                .noneSatisfy(msg -> assertThat(msg).contains("stub-user@example.test"));
    }

    @Test
    void sendResetCodeWrapsMailException() {
        JavaMailSender javaMailSender = mock(JavaMailSender.class);
        doThrow(new MailSendException("SMTP down")).when(javaMailSender)
                .send(org.mockito.ArgumentMatchers.any(SimpleMailMessage.class));
        SmtpPasswordResetMailSender mailSender = sender(providerOf(javaMailSender), true,
                "smtp.gmail.com", "sender@gmail.com", "app-pass", "sender@gmail.com");

        assertThatThrownBy(() -> mailSender.sendResetCode("u@example.test", "An", "123456", 10, Locale.ENGLISH))
                .isInstanceOf(BusinessException.class)
                .extracting(ex -> ((BusinessException) ex).getErrorCode())
                .isEqualTo(ErrorCode.MAIL_DELIVERY_FAILED);
    }

    @SuppressWarnings("unchecked")
    private ObjectProvider<JavaMailSender> providerOf(JavaMailSender instance) {
        ObjectProvider<JavaMailSender> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(instance);
        return provider;
    }

    private SmtpPasswordResetMailSender sender(
            ObjectProvider<JavaMailSender> provider,
            boolean enabled,
            String host,
            String username,
            String password,
            String from) {
        return new SmtpPasswordResetMailSender(provider, enabled, host, username, password, from);
    }
}
