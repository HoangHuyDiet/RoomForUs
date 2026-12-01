package com.olhub.roomforus;

import static org.assertj.core.api.Assertions.assertThat;

import com.olhub.roomforus.entity.User;
import com.olhub.roomforus.repository.UserRepository;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
class BackendApplicationTests {

    @Autowired
    private UserRepository users;

    @Test
    @Transactional
    void persistsUsersWithUuidV7AndAuditTimestamps() {
        User user = new User();
        user.setFullName("RoomForUs Test");
        user.setEmail(UUID.randomUUID() + "@example.test");
        user.setPasswordHash("test-placeholder");

        User saved = users.saveAndFlush(user);

        assertThat(saved.getId().version()).isEqualTo(7);
        assertThat(saved.getId().variant()).isEqualTo(2);
        assertThat(saved.getCreatedAt()).isNotNull();
        assertThat(saved.getUpdatedAt()).isNotNull();
    }
}
