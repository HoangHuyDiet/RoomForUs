package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.PasswordResetCode;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PasswordResetCodeRepository extends JpaRepository<PasswordResetCode, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from PasswordResetCode c where c.userId = :userId and c.usedAt is null order by c.createdAt desc, c.id desc")
    List<PasswordResetCode> lockUnusedByUserId(@Param("userId") UUID userId);

    List<PasswordResetCode> findByUserIdOrderByCreatedAtDescIdDesc(UUID userId);

    long countByUserIdAndUsedAtIsNull(UUID userId);
}
