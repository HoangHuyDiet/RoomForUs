package com.olhub.roomforus.advice;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.exception.BaseException;
import com.olhub.roomforus.service.message.MessageService;
import jakarta.validation.ConstraintViolationException;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;

@RestControllerAdvice
@RequiredArgsConstructor
public class GlobalExceptionHandler {

    private final MessageService messages;

    @ExceptionHandler(BaseException.class)
    public ResponseEntity<ResponseGeneral<Void>> handleBusinessError(BaseException exception, Locale locale) {
        return response(exception.getErrorCode(), exception.getMessageKey(), locale);
    }

    @ExceptionHandler({MethodArgumentNotValidException.class, HttpMessageNotReadableException.class,
            MethodArgumentTypeMismatchException.class, MissingServletRequestPartException.class,
            org.springframework.web.bind.MissingServletRequestParameterException.class,
            ConstraintViolationException.class})
    public ResponseEntity<ResponseGeneral<Void>> handleInvalidRequest(Locale locale) {
        return response(ErrorCode.VALIDATION_ERROR, locale);
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ResponseGeneral<Void>> handleUploadLimit(Locale locale) {
        return response(ErrorCode.IMAGE_TOO_LARGE, locale);
    }

    private ResponseEntity<ResponseGeneral<Void>> response(ErrorCode error, Locale locale) {
        return response(error, error.getMessageKey(), locale);
    }

    private ResponseEntity<ResponseGeneral<Void>> response(ErrorCode error, String messageKey, Locale locale) {
        return ResponseEntity.status(error.getStatus())
                .body(ResponseGeneral.error(error.name(), messages.getMessage(messageKey, locale)));
    }
}
