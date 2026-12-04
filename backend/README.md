# Backend RoomForUs

Backend dùng Java 21, Maven Wrapper, Spring Boot 3.3 và PostgreSQL. Đặt JDK 21 cho module Maven trong IntelliJ hoặc đặt `JAVA_HOME` trỏ đến JDK 21 trước khi chạy lệnh.

## Chạy trên Windows

Từ thư mục `backend`, đặt `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` và `JWT_SECRET` trong cấu hình chạy của IntelliJ hoặc phiên PowerShell hiện tại. URL local ví dụ `jdbc:postgresql://127.0.0.1:5432/roomforus`. `JWT_SECRET` cần ít nhất 32 byte UTF-8 và phải là bí mật ngẫu nhiên khi triển khai.

```powershell
.\mvnw.cmd spring-boot:run
```

Swagger UI mở tại `http://localhost:8080/swagger-ui.html`. Module tài khoản dùng `POST /api/v1/auth/register`, `POST /api/v1/auth/login` và `GET /api/v1/auth/me`. Gửi `Authorization: Bearer <accessToken>` khi đọc hồ sơ. Token có hiệu lực một giờ.

Chạy riêng unit test xác thực bằng `./mvnw -Dtest=AuthServiceTest,JwtServiceTest test`. Test tích hợp `AuthFlowTest` dùng PostgreSQL và chạy trong quy trình CI bên dưới.

## Migration và kiểm thử

Liquibase đọc `src/main/resources/db/changelog/master.xml`. Thêm thay đổi schema bằng file XML mới trong `changes/`, theo tên `YYYYMMDD-HHmm-name.xml`, rồi khai báo file trong master. Hibernate dùng `ddl-auto=validate`.

Migration UUIDv7 thay ID cũ và ánh xạ lại khóa ngoại. Nếu database đang chứa dữ liệu thật, sao lưu trước khi lần đầu chạy phiên bản này. Các giá trị ID cũ thay đổi, còn các liên kết trong database được giữ qua ánh xạ.

Để chạy kiểm thử với PostgreSQL 16 tạm, mở Docker và chạy lệnh dưới đây bằng Bash từ thư mục `backend`.

```bash
bash scripts/ci-local.sh
```

Các module REST mới dùng namespace `com.olhub.roomforus` và đi theo luồng controller, facade, service, repository.
