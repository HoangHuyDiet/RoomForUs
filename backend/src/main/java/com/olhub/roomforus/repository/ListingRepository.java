package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.Listing;
import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ListingRepository extends JpaRepository<Listing, UUID> {

    Page<Listing> findByOwnerId(UUID ownerId, Pageable pageable);

    interface StatusCount {
        Listing.Status getStatus();
        long getTotal();
    }

    @Query("select l.status as status, count(l) as total from Listing l where l.ownerId = :owner group by l.status")
    List<StatusCount> countStatusesByOwner(@Param("owner") UUID owner);

    boolean existsByIdAndStatus(UUID id, Listing.Status status);

    Optional<Listing> findByIdAndStatus(UUID id, Listing.Status status);

    List<Listing> findByIdInAndStatus(List<UUID> ids, Listing.Status status);

    @Query("""
            select listing from Listing listing
            where listing.status = com.olhub.roomforus.entity.Listing.Status.PUBLISHED
              and (:q = '' or locate(lower(:q), lower(listing.title)) > 0
                   or locate(lower(:q), lower(listing.provinceCity)) > 0
                   or locate(lower(:q), lower(listing.wardCommune)) > 0
                   or locate(lower(:q), lower(listing.streetAddress)) > 0)
              and (:area = '' or locate(lower(:area), lower(listing.provinceCity)) > 0
                   or locate(lower(:area), lower(listing.wardCommune)) > 0
                   or locate(lower(:area), lower(listing.streetAddress)) > 0)
              and (:roommateOnly = false or
                   listing.availableSpots >= coalesce(:occupants, 1))
              and (:minPrice is null or listing.monthlyRent >= :minPrice)
              and (:maxPrice is null or listing.monthlyRent <= :maxPrice)
              and (:occupants is null or listing.maxOccupants >= :occupants)
              and (:petsAllowed is null or listing.petsAllowed = :petsAllowed)
            order by listing.createdAt desc, listing.id desc
            """)
    List<Listing> searchPublished(
            @Param("q") String q,
            @Param("roommateOnly") boolean roommateOnly,
            @Param("area") String area,
            @Param("minPrice") BigDecimal minPrice,
            @Param("maxPrice") BigDecimal maxPrice,
            @Param("occupants") Integer occupants,
            @Param("petsAllowed") Boolean petsAllowed);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select listing from Listing listing where listing.id = :id")
    Optional<Listing> lockById(@Param("id") UUID id);
}
