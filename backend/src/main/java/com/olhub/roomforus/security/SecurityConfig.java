package com.olhub.roomforus.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.olhub.roomforus.constant.MessageKeyConstant;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.filter.JwtAuthenticationFilter;
import com.olhub.roomforus.service.message.MessageService;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.servlet.LocaleResolver;
import org.springframework.web.servlet.i18n.AcceptHeaderLocaleResolver;

@Configuration
public class SecurityConfig {

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    LocaleResolver localeResolver() {
        Locale vietnamese = Locale.forLanguageTag("vi");
        AcceptHeaderLocaleResolver resolver = new AcceptHeaderLocaleResolver();
        resolver.setDefaultLocale(vietnamese);
        resolver.setSupportedLocales(List.of(vietnamese, Locale.ENGLISH));
        return resolver;
    }

    @Bean
    SecurityFilterChain securityFilterChain(
            HttpSecurity http, JwtService jwtService, AccountAccess accounts, MessageService messages, ObjectMapper json,
            LocaleResolver localeResolver) throws Exception {
        return http
                .csrf(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(errors -> errors.accessDeniedHandler((request, response, exception) -> {
                    response.setStatus(HttpStatus.FORBIDDEN.value());
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    json.writeValue(response.getOutputStream(), ResponseGeneral.error("FORBIDDEN", "Không có quyền truy cập."));
                }).authenticationEntryPoint((request, response, exception) -> {
                    response.setStatus(HttpStatus.UNAUTHORIZED.value());
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    response.setCharacterEncoding(StandardCharsets.UTF_8.name());
                    Locale locale = localeResolver.resolveLocale(request);
                    String message = messages.getMessage(MessageKeyConstant.AUTH_UNAUTHORIZED, locale);
                    json.writeValue(response.getOutputStream(), ResponseGeneral.error("AUTH_UNAUTHORIZED", message));
                }))
                .authorizeHttpRequests(requests -> requests
                        .requestMatchers(HttpMethod.POST, "/api/v1/admin/login").permitAll()
                        .requestMatchers("/api/v1/admin/**").hasRole("ADMIN")
                        .requestMatchers("/api/v1/owner-verification/reviews/**", "/api/v1/listing-reports/**").denyAll()
                        .requestMatchers(HttpMethod.POST,
                                "/api/v1/auth/register",
                                "/api/v1/auth/login",
                                "/api/v1/auth/forgot-password",
                                "/api/v1/auth/reset-password").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/listings").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/listings/{id}").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/listings/{id}/reviews").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/listing-images/{id}").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/payments/vnpay/return", "/api/v1/payments/vnpay/ipn").permitAll()
                        .requestMatchers("/ws/viewing-chat/**").permitAll()
                        .requestMatchers("/swagger-ui.html", "/swagger-ui/**", "/v3/api-docs", "/v3/api-docs/**").permitAll()
                        .anyRequest().hasRole("USER"))
                .addFilterBefore(new JwtAuthenticationFilter(jwtService, accounts), UsernamePasswordAuthenticationFilter.class)
                .build();
    }
}
