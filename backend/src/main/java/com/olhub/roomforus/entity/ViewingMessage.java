package com.olhub.roomforus.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "viewing_messages")
public class ViewingMessage extends AuditEntity {

    @Column(nullable = false)
    private UUID viewingRequestId;

    @Column(nullable = false)
    private UUID senderId;

    @Column(nullable = false, columnDefinition = "text")
    private String content;
}
