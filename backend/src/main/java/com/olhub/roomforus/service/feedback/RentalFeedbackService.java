package com.olhub.roomforus.service.feedback;

import com.olhub.roomforus.dto.Feedback.*;
import com.olhub.roomforus.dto.enums.ErrorCode;
import com.olhub.roomforus.entity.Listing;
import com.olhub.roomforus.entity.RentalContract;
import com.olhub.roomforus.exception.business.BusinessException;
import com.olhub.roomforus.repository.ListingRepository;
import com.olhub.roomforus.utils.UuidV7Generator;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class RentalFeedbackService {
    private final JdbcClient db;
    private final EntityManager entities;
    private final ListingRepository listings;

    public List<Rental> rentals(UUID tenant) {
        return db.sql("""
                SELECT c.id, c.listing_id, l.title, c.starts_on, c.ended_at IS NULL AS active,
                       r.id IS NOT NULL AS reviewed
                FROM rental_contracts c JOIN listings l ON l.id=c.listing_id
                LEFT JOIN rental_reviews r ON r.contract_id=c.id
                WHERE c.tenant_id=? AND c.starts_on<=?
                ORDER BY c.ended_at IS NULL DESC, c.created_at DESC, c.id DESC
                """).params(tenant, LocalDate.now()).query(Rental.class).list();
    }

    public List<Review> reviews(UUID listing) {
        if (!listings.existsByIdAndStatus(listing, Listing.Status.PUBLISHED)) {
            throw new BusinessException(ErrorCode.LISTING_NOT_FOUND);
        }
        return db.sql("""
                SELECT r.room_rating, r.owner_rating, r.comment, r.created_at
                FROM rental_reviews r JOIN rental_contracts c ON c.id=r.contract_id
                JOIN listings l ON l.id=c.listing_id
                WHERE l.id=? AND l.status='PUBLISHED' ORDER BY r.created_at DESC, r.id DESC
                """).param(listing).query(Review.class).list();
    }

    @Transactional
    public Review review(UUID tenant, UUID contract, Rate input) {
        requireTenant(tenant, contract);
        return db.sql("""
                INSERT INTO rental_reviews(id,contract_id,room_rating,owner_rating,comment) VALUES (?,?,?,?,?)
                ON CONFLICT (contract_id) DO NOTHING
                RETURNING room_rating, owner_rating, comment, created_at
                """).params(UuidV7Generator.generate(), contract, input.roomRating().intValueExact(), input.ownerRating().intValueExact(),
                        input.comment().strip()).query(Review.class).optional()
                .orElseThrow(() -> new BusinessException(ErrorCode.ALREADY_REVIEWED));
    }

    public List<Incident> incidents(UUID actor, UUID contract) {
        var rental = entities.find(RentalContract.class, contract);
        if (rental == null || (!actor.equals(rental.getTenantId()) &&
                !isOwner(actor, rental.getListingId()))) {
            throw new BusinessException(ErrorCode.FEEDBACK_NOT_FOUND);
        }
        return db.sql("""
                SELECT id, description, status, created_at FROM rental_incidents
                WHERE contract_id=? ORDER BY created_at DESC, id DESC
                """).param(contract).query(Incident.class).list();
    }

    @Transactional
    public Incident reportIncident(UUID tenant, UUID contract, NewIncident input) {
        if (requireTenant(tenant, contract).getEndedAt() != null) {
            throw new BusinessException(ErrorCode.RENTAL_INACTIVE);
        }
        return db.sql("""
                INSERT INTO rental_incidents(id,contract_id,description) VALUES (?,?,?)
                RETURNING id, description, status, created_at
                """).params(UuidV7Generator.generate(), contract, input.description().strip())
                .query(Incident.class).single();
    }

    @Transactional
    public Incident advance(UUID owner, UUID contract, UUID incident, String next) {
        var rental = entities.find(RentalContract.class, contract);
        if (rental == null || !isOwner(owner, rental.getListingId())) {
            throw new BusinessException(ErrorCode.FEEDBACK_NOT_FOUND);
        }
        String previous = switch (next) {
            case "IN_PROGRESS" -> "NEW";
            case "RESOLVED" -> "IN_PROGRESS";
            default -> throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        };
        return db.sql("""
                UPDATE rental_incidents SET status=?, updated_at=now()
                WHERE id=? AND contract_id=? AND status=?
                RETURNING id, description, status, created_at
                """).params(next, incident, contract, previous).query(Incident.class).optional()
                .orElseThrow(() -> new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION, "feedback.transition"));
    }

    private boolean isOwner(UUID actor, UUID listing) {
        return listings.findById(listing).filter(l -> actor.equals(l.getOwnerId())).isPresent();
    }

    // Serialize with the owner's UPDATE that ends the contract.
    private RentalContract requireTenant(UUID tenant, UUID contract) {
        var rental = entities.find(RentalContract.class, contract, LockModeType.PESSIMISTIC_WRITE);
        if (rental == null || !tenant.equals(rental.getTenantId()) || rental.getStartsOn().isAfter(LocalDate.now())) {
            throw new BusinessException(ErrorCode.FEEDBACK_NOT_FOUND);
        }
        return rental;
    }
}
