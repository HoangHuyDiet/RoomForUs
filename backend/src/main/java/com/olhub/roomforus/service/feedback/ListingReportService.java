package com.olhub.roomforus.service.feedback;

import com.olhub.roomforus.dto.Feedback.NewReport;
import com.olhub.roomforus.dto.Feedback.Receipt;
import com.olhub.roomforus.dto.Feedback.Report;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.service.verification.OwnerVerificationService;
import com.olhub.roomforus.utils.UuidV7Generator;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class ListingReportService {
    private final JdbcClient db;
    private final ListingRepository listings;
    private final OwnerVerificationService verification;

    @Transactional
    public Receipt submit(UUID actor, UUID listing, NewReport input) {
        listings.lockById(listing).filter(l -> l.getStatus() == Listing.Status.PUBLISHED)
                .orElseThrow(() -> new BusinessException(ErrorCode.LISTING_NOT_FOUND));
        if ("OTHER".equals(input.reason()) && input.description().isBlank()) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        String description = input.description().strip();
        // The listing lock serializes retries even when the first response was lost.
        var pending = db.sql("""
                SELECT id, status FROM listing_reports
                WHERE listing_id=? AND reporter_id=? AND reason=? AND description=? AND status='PENDING'
                ORDER BY created_at, id LIMIT 1
                """).params(listing, actor, input.reason(), description).query(Receipt.class).optional();
        if (pending.isPresent()) {
            return pending.get();
        }
        return db.sql("""
                INSERT INTO listing_reports(id, listing_id, reporter_id, reason, description)
                VALUES (?,?,?,?,?) RETURNING id, status
                """).params(UuidV7Generator.generate(), listing, actor, input.reason(), description)
                .query(Receipt.class).single();
    }

    @Transactional(readOnly = true)
    public List<Report> pending(UUID actor) {
        requireReviewer(actor);
        return db.sql("""
                SELECT r.id, r.listing_id, l.title,
                       concat_ws(', ', l.street_address, l.ward_commune, l.province_city) AS address,
                       r.reason, r.description, r.created_at
                FROM listing_reports r JOIN listings l ON l.id=r.listing_id
                WHERE r.status='PENDING' ORDER BY r.created_at, r.id LIMIT 50
                """).query(Report.class).list();
    }

    @Transactional
    public Receipt decide(UUID actor, UUID report, String next) {
        requireReviewer(actor);
        if (!"RESOLVED".equals(next) && !"DISMISSED".equals(next)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        return db.sql("""
                UPDATE listing_reports SET status=?, processed_by=?, processed_at=now()
                WHERE id=? AND status='PENDING' RETURNING id, status
                """).params(next, actor, report).query(Receipt.class).optional()
                .orElseThrow(() -> new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION, "feedback.transition"));
    }

    private void requireReviewer(UUID actor) {
        if (!verification.profile(actor).reviewer()) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "feedback.forbidden");
        }
    }
}
