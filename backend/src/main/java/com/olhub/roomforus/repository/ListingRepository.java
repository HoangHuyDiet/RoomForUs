package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.Listing;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ListingRepository extends JpaRepository<Listing, UUID> {

    @Query("""
            select l from Listing l
            where l.status = com.olhub.roomforus.entity.Listing.Status.PUBLISHED
              and (:area is null or :area = ''
                   or lower(l.provinceCity) like lower(concat('%', :area, '%'))
                   or lower(l.wardCommune) like lower(concat('%', :area, '%'))
                   or lower(l.streetAddress) like lower(concat('%', :area, '%')))
              and (:minPrice is null or l.monthlyRent >= :minPrice)
              and (:maxPrice is null or l.monthlyRent <= :maxPrice)
              and (:occupants is null or l.maxOccupants >= :occupants)
              and (:petsAllowed is null or l.petsAllowed = :petsAllowed)
            order by l.createdAt desc
            """)
    List<Listing> findPublishedListings(
            @Param("area") String area,
            @Param("minPrice") BigDecimal minPrice,
            @Param("maxPrice") BigDecimal maxPrice,
            @Param("occupants") Integer occupants,
            @Param("petsAllowed") Boolean petsAllowed);

    java.util.Optional<Listing> findByIdAndStatus(UUID id, Listing.Status status);
}
