package com.olhub.roomforus.service.message;

import java.util.Locale;

public interface MessageService {

    String getMessage(String key, Locale locale, Object... args);
}
