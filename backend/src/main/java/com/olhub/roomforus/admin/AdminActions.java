package com.olhub.roomforus.admin;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.utils.UuidV7Generator;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class AdminActions {
    private final JdbcClient db;
    private final UserRepository users;
    private final ListingRepository listings;

    @Transactional
    public void decide(UUID actor, String resource, UUID id, AdminController.Decision input) {
        String status = input.status();
        String reason = input.reason();
        if (reason == null || reason.isBlank() || reason.length() > 500) throw invalid();
        boolean admin = db.sql("SELECT role FROM users WHERE id=? AND NOT locked FOR SHARE")
                .param(actor).query(String.class).optional().filter("ADMIN"::equals).isPresent();
        if (!admin) throw new BusinessException(ErrorCode.FORBIDDEN);

        String action;
        String before;
        String subject;
        switch (resource) {
            case "listings" -> {
                if (!"CLOSED".equals(status)) throw invalid();
                var room = listings.lockById(id).orElseThrow(() -> new BusinessException(ErrorCode.LISTING_NOT_FOUND));
                if (room.getStatus() != Listing.Status.PUBLISHED) throw conflict();
                action = "REMOVE_LISTING";
                before = room.getStatus().name();
                subject = room.getTitle();
                room.setStatus(Listing.Status.CLOSED);
            }
            case "reports" -> {
                if (!"RESOLVED".equals(status) && !"DISMISSED".equals(status)) throw invalid();
                subject = db.sql("""
                        UPDATE listing_reports r SET status=?,processed_by=?,processed_at=now()
                        FROM listings l WHERE r.listing_id=l.id AND r.id=? AND r.status='PENDING'
                        RETURNING l.title
                        """).params(status, actor, id).query(String.class).optional().orElseThrow(this::conflict);
                action = "RESOLVED".equals(status) ? "RESOLVE_REPORT" : "DISMISS_REPORT";
                before = "PENDING";
            }
            case "verifications" -> {
                if (actor.equals(id)) throw new BusinessException(ErrorCode.FORBIDDEN);
                if (!"VERIFIED".equals(status) && !"REJECTED".equals(status)) throw invalid();
                var applicant = users.lockById(id).orElseThrow(this::conflict);
                if (applicant.getVerificationStatus() != User.VerificationStatus.PENDING) throw conflict();
                var current = db.sql("SELECT id FROM verification_submissions WHERE applicant_id=?")
                        .param(id).query(UUID.class).optional();
                if (!java.util.Objects.equals(current.orElse(null), input.submissionId())) throw conflict();
                boolean approve = "VERIFIED".equals(status);
                if (approve && (current.isEmpty() || !input.identityChecked() || !input.rightsChecked())) {
                    throw new BusinessException(ErrorCode.VERIFICATION_CHECKS);
                }
                // Legacy requests may be returned to the applicant for resubmission only.
                if (current.isPresent()) {
                    db.sql("""
                            UPDATE verification_submissions SET identity_checked=?,rights_checked=?,
                                rejection_reason=nullif(?, '') WHERE id=?
                            """).params(input.identityChecked(), input.rightsChecked(), approve ? "" : reason.strip(),
                                    current.get()).update();
                    db.sql("DELETE FROM verification_documents WHERE submission_id=?").param(current.get()).update();
                }
                action = "VERIFIED".equals(status) ? "VERIFY_OWNER" : "REJECT_OWNER";
                subject = applicant.getFullName();
                before = "PENDING";
                applicant.setVerificationStatus(User.VerificationStatus.valueOf(status));
            }
            case "users" -> {
                if (actor.equals(id)) throw new BusinessException(ErrorCode.FORBIDDEN);
                if (!"LOCKED".equals(status) && !"ACTIVE".equals(status)) throw invalid();
                boolean lock = "LOCKED".equals(status);
                subject = db.sql("""
                        UPDATE users SET locked=?,session_version=session_version+1,updated_at=now()
                        WHERE id=? AND role='USER' AND locked<>? RETURNING full_name
                        """).params(lock,id,lock).query(String.class).optional().orElseThrow(this::conflict);
                action = lock ? "LOCK_USER" : "UNLOCK_USER";
                before = lock ? "ACTIVE" : "LOCKED";
            }
            default -> throw invalid();
        }
        db.sql("""
                INSERT INTO admin_audit(id,actor_id,action,resource,resource_id,subject,previous_status,next_status,reason)
                VALUES (?,?,?,?,?,?,?,?,?)
                """).params(UuidV7Generator.generate(),actor,action,resource,id,subject,before,status,reason.strip()).update();
    }

    private BusinessException invalid() {
        return new BusinessException(ErrorCode.VALIDATION_ERROR);
    }

    private BusinessException conflict() {
        return new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION, "admin.conflict");
    }
}
