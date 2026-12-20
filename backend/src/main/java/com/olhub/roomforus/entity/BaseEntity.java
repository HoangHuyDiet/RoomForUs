package com.olhub.roomforus.entity;

import com.olhub.roomforus.utils.UuidV7Generator;
import jakarta.persistence.Id;
import jakarta.persistence.MappedSuperclass;
import jakarta.persistence.PrePersist;
import java.util.UUID;
import lombok.Getter;

@Getter
@MappedSuperclass
public abstract class BaseEntity {

    @Id
    private UUID id;

    @PrePersist
    protected void assignId() {
        if (id == null) {
            id = UuidV7Generator.generate();
        }
    }
}
