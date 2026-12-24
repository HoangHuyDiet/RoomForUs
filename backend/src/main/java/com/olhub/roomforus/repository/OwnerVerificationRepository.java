package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.User;
import java.util.List;
import java.util.UUID;
import org.springframework.data.repository.Repository;

public interface OwnerVerificationRepository extends Repository<User, UUID> {
    List<User> findTop50ByVerificationStatusOrderByUpdatedAtAscIdAsc(User.VerificationStatus status);
}
