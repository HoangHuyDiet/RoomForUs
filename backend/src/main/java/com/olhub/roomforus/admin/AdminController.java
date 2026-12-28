package com.olhub.roomforus.admin;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.dto.request.LoginRequest;
import com.olhub.roomforus.dto.response.ResponseGeneral;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.security.AccountAccess;
import com.olhub.roomforus.security.JwtService;
import com.olhub.roomforus.service.auth.AuthService;
import com.olhub.roomforus.utils.SecurityUtils;
import com.olhub.roomforus.service.verification.OwnerVerificationService;
import org.springframework.http.MediaType;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin")
@RequiredArgsConstructor
public class AdminController {
    private final AuthService auth;
    private final AccountAccess accounts;
    private final JwtService jwt;
    private final AdminQueries queries;
    private final AdminActions actions;

    private final OwnerVerificationService verification;

    public record AdminSession(UUID id, String name, String accessToken) {}
    public record Decision(@NotBlank String status, @NotBlank @Size(max = 500) String reason,
                           UUID submissionId, boolean identityChecked, boolean rightsChecked) {}

    @GetMapping("/verifications/{applicant}/documents/{document}")
    public ResponseEntity<byte[]> document(@PathVariable UUID applicant, @PathVariable UUID document) {
        UUID actor = SecurityUtils.getCurrentUserId().orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.IMAGE_JPEG)
                .body(verification.readDocument(actor, applicant, document));
    }

    @PostMapping("/login")
    public ResponseGeneral<AdminSession> login(@Valid @RequestBody LoginRequest input) {
        var login = auth.login(input);
        var user = jwt.read(login.accessToken());
        if (!accounts.active(new JwtService.Session(user.id(), user.version(), true))) {
            throw new AuthException(ErrorCode.INVALID_CREDENTIALS);
        }
        return ok(new AdminSession(user.id(), login.user().fullName(), jwt.issueToken(user.id(), user.version(), true)));
    }

    @GetMapping("/overview")
    public ResponseGeneral<Map<String,Object>> overview() {
        return ok(queries.overview());
    }

    @GetMapping("/{tab:listings|reports|verifications|users|audit}")
    public ResponseGeneral<AdminQueries.Page> page(
            @PathVariable String tab, @RequestParam(defaultValue = "") String q,
            @RequestParam(defaultValue = "") String status, @RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) LocalDate from, @RequestParam(required = false) LocalDate to) {
        return ok(queries.page(tab, q, status, page, from, to));
    }

    @GetMapping("/{tab:listings|reports|verifications|users}/{id}")
    public ResponseGeneral<Map<String,Object>> detail(@PathVariable String tab, @PathVariable UUID id) {
        return ok(queries.detail(tab,id));
    }

    @PatchMapping("/{tab:listings|reports|verifications|users}/{id}")
    public ResponseGeneral<Void> decide(@PathVariable String tab, @PathVariable UUID id,
                                        @Valid @RequestBody Decision input) {
        UUID actor = SecurityUtils.getCurrentUserId().orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
        actions.decide(actor, tab, id, input);
        return ok(null);
    }

    private <T> ResponseGeneral<T> ok(T value) {
        return new ResponseGeneral<>("OK", "OK", value);
    }
}
