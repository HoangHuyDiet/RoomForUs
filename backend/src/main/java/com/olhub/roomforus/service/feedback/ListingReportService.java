package com.olhub.roomforus.service.feedback;

import com.olhub.roomforus.dto.Feedback.NewReport;
import com.olhub.roomforus.dto.Feedback.Receipt;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.utils.UuidV7Generator;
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
}
