package com.olhub.roomforus.service.verification;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.multipart.MultipartFile;

public interface OwnerVerificationService {
    enum ApplicantType { OWNER, AUTHORIZED, SUBLESSOR }
    enum IdentityMethod { REDACTED_ID, IN_PERSON_ID, IN_PERSON_VNEID }
    enum ResidenceSupport { UNKNOWN, SUPPORTED, UNSUPPORTED }
    enum Kind { IDENTITY, DEED, AUTHORIZATION, LEASE, FIRE, SECURITY }

    record Profile(String status, boolean reviewer, String rejectionReason) {}
    record Submission(ApplicantType applicantType, IdentityMethod identityMethod,
                      ResidenceSupport residenceSupport, String address, String note,
                      boolean redactionConfirmed) {}

    Profile profile(UUID actor);
    Profile submit(UUID actor, Submission input, Map<String, List<MultipartFile>> files);
    byte[] readDocument(UUID actor, UUID applicant, UUID document);
}
