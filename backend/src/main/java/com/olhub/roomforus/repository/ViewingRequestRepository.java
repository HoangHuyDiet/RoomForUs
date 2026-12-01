package com.olhub.roomforus.repository;

import com.olhub.roomforus.entity.ViewingRequest;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ViewingRequestRepository extends JpaRepository<ViewingRequest, UUID> {
}
