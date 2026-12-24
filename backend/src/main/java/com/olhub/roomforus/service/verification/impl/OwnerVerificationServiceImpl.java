package com.olhub.roomforus.service.verification.impl;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.entity.User.VerificationStatus;
import com.olhub.roomforus.exception.auth.AuthException;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.UserRepository;
import com.olhub.roomforus.repository.OwnerVerificationRepository;
import com.olhub.roomforus.service.verification.OwnerVerificationService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OwnerVerificationServiceImpl implements OwnerVerificationService {
    private final UserRepository users;
    private final OwnerVerificationRepository verifications;
    private final EntityManager entityManager;
    private final String reviewerId;

    public OwnerVerificationServiceImpl(UserRepository users, OwnerVerificationRepository verifications,
            EntityManager entityManager,
            @Value("${app.owner-verification.reviewer-id:}") String reviewerId) {
        this.users = users;
        this.verifications = verifications;
        this.entityManager = entityManager;
        this.reviewerId = reviewerId.strip();
    }

    @Override
    @Transactional(readOnly = true)
    public Profile profile(UUID actor) {
        return response(users.findById(actor).orElseThrow(() -> new AuthException(ErrorCode.AUTH_UNAUTHORIZED)));
    }

    @Override
    @Transactional
    public Profile submit(UUID actor, String note) {
        User user = entityManager.find(User.class, actor, LockModeType.PESSIMISTIC_WRITE);
        if (user == null) throw new AuthException(ErrorCode.AUTH_UNAUTHORIZED);
        if (isReviewer(actor)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "verification.forbidden");
        }
        if (user.getVerificationStatus() == null || user.getVerificationStatus() == VerificationStatus.REJECTED) {
            user.setVerificationNote(note.strip());
            user.setVerificationStatus(VerificationStatus.PENDING);
        }
        return response(user);
    }

    @Override
    @Transactional(readOnly = true)
    public List<Applicant> pending(UUID reviewer) {
        requireReviewer(reviewer);
        return verifications.findTop50ByVerificationStatusOrderByUpdatedAtAscIdAsc(VerificationStatus.PENDING).stream()
                .map(user -> new Applicant(user.getId(), user.getFullName(), user.getVerificationNote())).toList();
    }

    @Override
    @Transactional
    public void decide(UUID reviewer, UUID applicant, Decision decision) {
        requireReviewer(reviewer);
        if (reviewer.equals(applicant)) throw new BusinessException(ErrorCode.FORBIDDEN, "verification.forbidden");
        User user = entityManager.find(User.class, applicant, LockModeType.PESSIMISTIC_WRITE);
        if (user == null || user.getVerificationStatus() != VerificationStatus.PENDING) {
            throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION, "verification.not-pending");
        }
        user.setVerificationStatus(VerificationStatus.valueOf(decision.name()));
        user.setVerificationNote(null);
    }

    private Profile response(User user) {
        var status = user.getVerificationStatus();
        return new Profile(status == null ? "NOT_SUBMITTED" : status.name(), isReviewer(user.getId()));
    }

    private boolean isReviewer(UUID actor) {
        return actor.toString().equalsIgnoreCase(reviewerId);
    }

    private void requireReviewer(UUID actor) {
        if (!isReviewer(actor) || !users.existsById(actor)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "verification.forbidden");
        }
    }
}
