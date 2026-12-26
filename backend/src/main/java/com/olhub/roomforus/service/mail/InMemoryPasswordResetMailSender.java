package com.olhub.roomforus.service.mail;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@Profile({"test", "local-mail"})
public class InMemoryPasswordResetMailSender implements PasswordResetMailSender {

    private final Map<String, List<String>> codesByEmail = new ConcurrentHashMap<>();

    @Override
    public void verifyReady() {
        // Always ready under explicit test / local-mail profiles.
    }

    @Override
    public void sendResetCode(String toEmail, String fullName, String code, int ttlMinutes, Locale locale) {
        codesByEmail.computeIfAbsent(toEmail.toLowerCase(Locale.ROOT), ignored -> new CopyOnWriteArrayList<>())
                .add(code);
        log.info("Captured password reset email in non-production stub mail sender");
    }

    public List<String> codesFor(String email) {
        return List.copyOf(codesByEmail.getOrDefault(email.toLowerCase(Locale.ROOT), List.of()));
    }

    public String latestCodeFor(String email) {
        List<String> list = codesByEmail.get(email.toLowerCase(Locale.ROOT));
        return (list == null || list.isEmpty()) ? null : list.getLast();
    }

    public void clear() {
        codesByEmail.clear();
    }
}
