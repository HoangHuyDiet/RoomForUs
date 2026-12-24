package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.User;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRepository extends JpaRepository<User, UUID> {
    List<User> findTop50ByVerificationStatusOrderByUpdatedAtAscIdAsc(User.VerificationStatus status);

    boolean existsByEmail(String email);

    Optional<User> findByEmail(String email);
}
