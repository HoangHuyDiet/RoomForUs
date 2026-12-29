package com.olhub.roomforus.service.verification.impl;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.entity.User.VerificationStatus;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.service.verification.OwnerVerificationService;
import com.olhub.roomforus.utils.UuidV7Generator;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
@RequiredArgsConstructor
public class OwnerVerificationServiceImpl implements OwnerVerificationService {
    private final UserRepository users;
    private final JdbcClient db;
    private final VerificationImages images;

    @Override
    @Transactional(readOnly = true)
    public Profile profile(UUID actor) {
        return db.sql("""
                SELECT coalesce(u.verification_status,'NOT_SUBMITTED') AS status,
                       CASE WHEN u.verification_status='REJECTED' THEN s.rejection_reason END AS reason
                FROM users u LEFT JOIN verification_submissions s ON s.applicant_id=u.id WHERE u.id=?
                """).param(actor).query((rs,n) -> new Profile(rs.getString("status"), false, rs.getString("reason")))
                .optional().orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
    }

    @Override
    @Transactional
    public Profile submit(UUID actor, Submission form, Map<String, List<MultipartFile>> files) {
        validate(form, files);
        // Kiểm tra và mã hóa toàn bộ ảnh trước khi ghi, để ảnh lỗi không để lại hồ sơ dở dang.
        record Document(UUID id, String kind, int page, byte[] image) {}
        var documents = new java.util.ArrayList<Document>();
        for (var part : files.entrySet()) {
            int page = 0;
            for (MultipartFile file : part.getValue()) {
                UUID id = UuidV7Generator.generate();
                documents.add(new Document(id, part.getKey(), ++page, images.encode(file, actor, id)));
            }
        }
        var user = users.lockById(actor).orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED));
        if (user.getVerificationStatus() != null && user.getVerificationStatus() != VerificationStatus.REJECTED) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION, "verification.conflict");
        }
        UUID submission = UuidV7Generator.generate();
        db.sql("DELETE FROM verification_submissions WHERE applicant_id=?").param(actor).update();
        db.sql("""
                INSERT INTO verification_submissions
                (id, applicant_id, applicant_type, identity_method, property_address, residence_support)
                VALUES (?,?,?,?,?,?)
                """).params(submission, actor, form.applicantType().name(), form.identityMethod().name(),
                        form.address().strip(), form.residenceSupport().name()).update();
        for (var document : documents) {
            db.sql("""
                    INSERT INTO verification_documents(id, submission_id, kind, page_number, encrypted_image)
                    VALUES (?,?,?,?,?)
                    """).params(document.id(), submission, document.kind(), document.page(), document.image()).update();
        }
        user.setVerificationNote(form.note().strip());
        user.setVerificationStatus(VerificationStatus.PENDING);
        return new Profile("PENDING", false, null);
    }

    private void validate(Submission form, Map<String, List<MultipartFile>> files) {
        if (form.address().isBlank() || form.address().length() > 250 || form.note().length() > 500
                || !form.redactionConfirmed()) throw invalid();
        var required = switch (form.applicantType()) {
            case OWNER -> EnumSet.of(Kind.DEED);
            case AUTHORIZED -> EnumSet.of(Kind.DEED, Kind.AUTHORIZATION);
            case SUBLESSOR -> EnumSet.of(Kind.LEASE);
        };
        if (form.identityMethod() == IdentityMethod.REDACTED_ID) required.add(Kind.IDENTITY);
        var allowed = EnumSet.copyOf(required);
        allowed.addAll(EnumSet.of(Kind.SECURITY, Kind.FIRE));
        long total = 0;
        int documentCount = 0;
        for (var part : files.entrySet()) {
            Kind kind;
            try {
                kind = Kind.valueOf(part.getKey());
            } catch (IllegalArgumentException unknown) {
                throw invalid();
            }
            int max = kind == Kind.IDENTITY ? 2 : 5;
            if (!allowed.contains(kind) || part.getValue().isEmpty() || part.getValue().size() > max) throw invalid();
            required.remove(kind);
            for (MultipartFile file : part.getValue()) {
                if (file.isEmpty()) throw invalid();
                if (++documentCount > 8) throw invalid();
                total += file.getSize();
                if (file.getSize() > 5L * 1024 * 1024 || total > 12L * 1024 * 1024) {
                    throw new BusinessException(ErrorCode.IMAGE_TOO_LARGE, "verification.size");
                }
            }
        }
        if (!required.isEmpty()) throw invalid();
    }

    private BusinessException invalid() {
        return new BusinessException(ErrorCode.VERIFICATION_DOCUMENTS);
    }

    @Override
    @Transactional(readOnly = true)
    public byte[] readDocument(UUID actor, UUID applicant, UUID document) {
        if (actor.equals(applicant)) throw new BusinessException(ErrorCode.FORBIDDEN);
        byte[] bytes = db.sql("""
                SELECT d.encrypted_image FROM verification_documents d
                JOIN verification_submissions s ON s.id=d.submission_id
                JOIN users u ON u.id=s.applicant_id
                WHERE s.applicant_id=? AND d.id=? AND u.verification_status='PENDING'
                """).params(applicant, document).query(byte[].class).optional()
                .orElseThrow(() -> new BusinessException(ErrorCode.IMAGE_NOT_FOUND));
        return images.decode(bytes, applicant, document);
    }
}
