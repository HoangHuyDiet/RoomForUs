package com.olhub.roomforus.admin;

import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.exception.business.BusinessException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AdminQueries {
    private static final int PAGE_SIZE = 20;
    private static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final JdbcClient db;

    public record Page(List<Map<String, Object>> items, boolean more) {}

    public Map<String, Object> overview() {
        var result = new HashMap<>(db.sql("""
                SELECT (SELECT count(*) FROM users) accounts,
                       (SELECT count(*) FROM listings WHERE status='PUBLISHED') published,
                       (SELECT count(*) FROM viewing_requests) requests,
                       (SELECT count(*) FROM rental_contracts) contracts,
                       (SELECT count(*) FROM listing_reports WHERE status='PENDING') reports,
                       (SELECT count(*) FROM users WHERE verification_status='PENDING') verifications
                """).query().singleRow());
        result.put("days", db.sql("""
                WITH days AS (SELECT CAST(? AS date)-n AS d FROM generate_series(0,13) n),
                registrations AS (
                    SELECT (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date d, count(*) n
                    FROM users WHERE created_at >= ? GROUP BY 1
                ), posts AS (
                    SELECT (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date d, count(*) n
                    FROM listings WHERE created_at >= ? GROUP BY 1
                )
                SELECT to_char(days.d,'YYYY-MM-DD') AS day, coalesce(r.n,0) accounts, coalesce(p.n,0) listings
                FROM days LEFT JOIN registrations r USING(d) LEFT JOIN posts p USING(d) ORDER BY days.d
                """).params(LocalDate.now(ZONE), startOfDay(LocalDate.now(ZONE).minusDays(13)),
                        startOfDay(LocalDate.now(ZONE).minusDays(13))).query().listOfRows());
        return result;
    }

    private static java.time.OffsetDateTime startOfDay(LocalDate date) {
        return date.atStartOfDay(ZONE).toOffsetDateTime();
    }

    private static final String LISTINGS = """
            SELECT l.id, l.title, l.status, l.owner_id, u.full_name AS owner, l.monthly_rent, l.created_at,
                   concat_ws(', ',l.street_address,l.ward_commune,l.province_city) AS address,
                   (SELECT image_url FROM listing_photos p WHERE p.listing_id=l.id ORDER BY sort_order LIMIT 1) AS cover
            FROM listings l JOIN users u ON u.id=l.owner_id
            """;
    private static final String REPORTS = """
            SELECT r.id, r.listing_id, l.title, l.status AS listing_status, r.status, r.reason, r.description,
                   r.created_at, r.processed_at, u.full_name AS reporter, m.full_name AS processed_by,
                   concat_ws(', ',l.street_address,l.ward_commune,l.province_city) AS address
            FROM listing_reports r JOIN listings l ON l.id=r.listing_id JOIN users u ON u.id=r.reporter_id
            LEFT JOIN users m ON m.id=r.processed_by
            """;
    private static final String VERIFY = """
            SELECT id, full_name AS name, verification_note AS note, verification_status AS status, updated_at AS created_at
            FROM users WHERE verification_status IS NOT NULL
            """;
    private static final String ACCOUNTS = """
            SELECT u.id,u.full_name AS name,u.email,u.role,u.created_at,
                   CASE WHEN u.locked THEN 'LOCKED' ELSE 'ACTIVE' END AS status,
                   (SELECT count(*) FROM listings l WHERE l.owner_id=u.id) AS listings
            FROM users u
            """;
    private static final String AUDIT = """
            SELECT a.id,a.resource_id,a.resource,a.subject,a.action,a.previous_status,a.next_status,
                   a.reason,a.created_at,coalesce(u.full_name, a.actor_id::text) AS actor,a.actor_id
            FROM admin_audit a LEFT JOIN users u ON u.id=a.actor_id
            """;

    public Page page(String tab, String q, String status, int page, LocalDate from, LocalDate to) {
        if (page < 0 || page > 100000 || q.length() > 200 || status.length() > 50 ||
                (from != null && to != null && from.isAfter(to))) throw invalid();
        String sql = switch (tab) {
            case "listings" -> LISTINGS + """
                    WHERE concat_ws(' ',l.title,u.full_name,u.email,l.street_address,l.ward_commune,l.province_city)
                      ILIKE :q AND (:s='' OR l.status=:s) ORDER BY l.created_at DESC,l.id
                    """;
            case "reports" -> REPORTS + """
                    WHERE concat_ws(' ',l.title,u.full_name,r.description,l.ward_commune) ILIKE :q
                      AND (:s='' OR r.status=:s) ORDER BY (r.status='PENDING') DESC,r.created_at,r.id
                    """;
            case "verifications" -> VERIFY + """
                    AND full_name ILIKE :q AND (:s='' OR verification_status=:s)
                    ORDER BY (verification_status='PENDING') DESC, updated_at,id
                    """;
            case "users" -> ACCOUNTS + """
                    WHERE concat_ws(' ',u.full_name,u.email) ILIKE :q AND
                     (:s='' OR :s=CASE WHEN u.locked THEN 'LOCKED' ELSE 'ACTIVE' END) ORDER BY u.created_at DESC,u.id
                    """;
            case "audit" -> AUDIT + """
                    WHERE concat_ws(' ',u.full_name,a.actor_id,a.subject) ILIKE :q AND (:s='' OR a.action=:s)
                    """ + (from != null ? " AND a.created_at>=:fromDay" : "")
                        + (to != null ? " AND a.created_at<:untilDay" : "") + " ORDER BY a.created_at DESC,a.id";
            default -> throw invalid();
        };
        String keyword = q.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
        var stmt = db.sql(sql + " LIMIT 21 OFFSET :offset").param("offset", page * PAGE_SIZE)
                .param("q", "%" + keyword + "%").param("s", status);
        if (tab.equals("audit")) {
            if (from != null) stmt.param("fromDay", startOfDay(from));
            if (to != null) stmt.param("untilDay", startOfDay(to.plusDays(1)));
        }
        var rows = stmt.query().listOfRows();
        return new Page(rows.subList(0, Math.min(PAGE_SIZE, rows.size())), rows.size() > PAGE_SIZE);
    }

    public Map<String,Object> detail(String tab, UUID id) {
        String query = switch (tab) {
            case "listings" -> LISTINGS + " WHERE l.id=?";
            case "reports" -> REPORTS + " WHERE r.id=?";
            case "verifications" -> VERIFY + " AND id=?";
            case "users" -> ACCOUNTS + " WHERE u.id=?";
            default -> throw invalid();
        };
        var rows = db.sql(query).param(id).query().listOfRows();
        if (rows.isEmpty()) throw new BusinessException(ErrorCode.FEEDBACK_NOT_FOUND);
        var result = new HashMap<>(rows.get(0));
        if (tab.equals("verifications")) {
            db.sql("""
                    SELECT id AS submission_id, applicant_type, identity_method, property_address,
                           residence_support, submitted_at, identity_checked, rights_checked
                    FROM verification_submissions WHERE applicant_id=?
                    """).param(id).query().listOfRows().forEach(result::putAll);
            result.put("documents", db.sql("""
                    SELECT d.id, d.kind, d.page_number FROM verification_documents d
                    JOIN verification_submissions s ON s.id=d.submission_id
                    WHERE s.applicant_id=? ORDER BY d.kind, d.page_number
                    """).param(id).query().listOfRows());
        }
        if (tab.equals("listings")) {
            result.putAll(db.sql("""
                    SELECT description, area_m2, max_occupants, available_spots, furnished, pets_allowed
                    FROM listings WHERE id=?
                    """).param(id).query().singleRow());
            result.put("photos", db.sql("SELECT image_url FROM listing_photos WHERE listing_id=? ORDER BY sort_order")
                    .param(id).query(String.class).list());
            result.put("history", db.sql("""
                    SELECT status, changed_at FROM listing_status_history WHERE listing_id=? ORDER BY id DESC LIMIT 50
                    """).param(id).query().listOfRows());
        }
        if (tab.equals("users")) {
            result.put("rooms", db.sql(LISTINGS+" WHERE l.owner_id=? ORDER BY l.created_at DESC LIMIT 20")
                    .param(id).query().listOfRows());
            result.put("reports", db.sql(REPORTS+" WHERE l.owner_id=? OR r.reporter_id=? ORDER BY r.created_at DESC LIMIT 20")
                    .params(id,id).query().listOfRows());
        }
        result.put("audit", db.sql(AUDIT+" WHERE a.resource=? AND a.resource_id=? ORDER BY a.created_at DESC LIMIT 50")
                .params(tab,id).query().listOfRows());
        return result;
    }

    private BusinessException invalid() {
        return new BusinessException(ErrorCode.VALIDATION_ERROR);
    }
}
