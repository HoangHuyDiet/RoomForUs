package com.olhub.roomforus.service.verification;

import java.util.List;
import java.util.UUID;

public interface OwnerVerificationService {
    enum Decision { VERIFIED, REJECTED }
    record Profile(String status, boolean reviewer) {}
    record Applicant(UUID id, String name, String note) {}

    Profile profile(UUID actor);
    Profile submit(UUID actor, String note);
    List<Applicant> pending(UUID reviewer);
    void decide(UUID reviewer, UUID applicant, Decision decision);
}
