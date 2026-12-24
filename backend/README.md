# Backend RoomForUs

## Tìm theo tiêu đề, địa chỉ và số chỗ (07, 21)

Ví dụ `GET /api/v1/listings?q=studio&area=Hà%20Đông&roommateOnly=true&occupants=2`.
Từ khóa tìm chuỗi con trong tiêu đề, tên đường, phường/xã hoặc tỉnh/thành, không phân biệt hoa thường, có phân biệt dấu.
Khi chọn ở ghép, chỉ lấy tin công khai có `availableSpots` đủ cho cả nhóm (mặc định 1).
Theo PR #21, form và API dùng `roommateWanted` cùng `availableSpots`. Không tạo thêm cột loại tin.
Nếu từng thử bản cũ có `listingType` và `availableSlots`, hãy mở tin đó trong Tin của tôi,
chọn Tìm người ở ghép và cập nhật lại số chỗ. Hai cột thử nghiệm cũ không được dùng để lọc.

## Vị trí tin phòng (16, 17)

POST và PUT tin nhận cặp số `latitude` (−90 đến 90) và `longitude` (−180 đến 180).
Ví dụ thêm `"latitude":20.978,"longitude":105.789` vào tin. Vị trí được công khai khi đăng tin.
Khi sửa tin, bỏ cả hai trường sẽ giữ vị trí cũ. Gửi `"clearLocation":true` và bỏ hai tọa độ để gỡ ghim.
Danh sách, chi tiết và Tin của tôi trả lại cặp tọa độ. Tin cũ chưa ghim vẫn tìm được.
Ứng dụng lọc khoảng cách trên thiết bị từ toàn bộ kết quả công khai hiện có. API không cần vị trí của người tìm.

Backend dùng Java 21, Maven Wrapper, Spring Boot 3.3 và PostgreSQL. Đặt JDK 21 cho module Maven trong IntelliJ hoặc đặt `JAVA_HOME` trỏ đến JDK 21 trước khi chạy lệnh.

## Chạy trên Windows

Từ thư mục `backend`, đặt `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` và `JWT_SECRET` trong cấu hình chạy của IntelliJ hoặc phiên PowerShell hiện tại. URL local ví dụ `jdbc:postgresql://127.0.0.1:5432/roomforus`. `JWT_SECRET` cần ít nhất 32 byte UTF-8 và phải là bí mật ngẫu nhiên khi triển khai.

```powershell
.\mvnw.cmd spring-boot:run
```

Swagger UI mở tại `http://localhost:8080/swagger-ui.html`. Module tài khoản dùng `POST /api/v1/auth/register`, `POST /api/v1/auth/login` và `GET /api/v1/auth/me`. Gửi `Authorization: Bearer <accessToken>` khi đọc hồ sơ. Token có hiệu lực một giờ.

Chạy riêng unit test xác thực bằng `./mvnw -Dtest=AuthServiceTest,JwtServiceTest test`. Test tích hợp `AuthFlowTest` dùng PostgreSQL và chạy trong quy trình CI bên dưới.

## Migration và kiểm thử

### Chạy kho ảnh RustFS

Mở Docker Desktop. Trong PowerShell ở thư mục `backend`, đặt khóa local và chạy RustFS.

```powershell
$env:RUSTFS_ACCESS_KEY = 'roomforus-local'
$env:RUSTFS_SECRET_KEY = [guid]::NewGuid().ToString('N')
$env:RUSTFS_ENABLED = 'true'
docker compose -f compose.rustfs.yml up -d
```

Mở console ở `http://127.0.0.1:9001`, đăng nhập bằng hai giá trị trên và tạo bucket riêng `roomforus-images`. Giữ cùng bộ khóa trong môi trường local khi chạy lại. RustFS giữ ảnh trong Docker volume.

Khởi động Spring Boot trong cùng PowerShell với cấu hình PostgreSQL và JWT thông thường. Nếu chạy bằng IntelliJ, thêm `RUSTFS_ENABLED=true`, `RUSTFS_ACCESS_KEY` và `RUSTFS_SECRET_KEY` vào **Environment variables** của cấu hình backend, dùng đúng hai khóa đã đặt khi chạy Docker, rồi khởi động lại backend. Trong Swagger, đăng nhập qua `POST /api/v1/auth/login`, dùng **Authorize** để nhập access token, rồi gọi `POST /api/v1/listing-images` với trường multipart `file`. Mỗi lần gửi nhận một ảnh JPEG hoặc PNG tối đa 5 MB. Dùng `data.imageUrl` trả về cho `photos[].imageUrl` của API tạo hoặc sửa tin.

Backend trả ảnh qua `GET /api/v1/listing-images/{id}`. Bucket để riêng tư và người có URL có thể đọc ảnh qua backend. Khi backend có địa chỉ riêng, đặt `ROOMFORUS_PUBLIC_BASE_URL` thành địa chỉ mà app truy cập được. Với Android debug dùng ADB reverse, địa chỉ mặc định là `http://127.0.0.1:8080`.

Để chạy kiểm thử upload và tải lại ảnh với RustFS đang chạy, đặt `$env:RUSTFS_SMOKE_TEST = 'true'` rồi chạy `./mvnw.cmd -Dtest=ListingImageStorageTest test`. Test tạo và dọn một bucket riêng.

### Liquibase và PostgreSQL

Liquibase đọc `src/main/resources/db/changelog/master.xml`. Thêm thay đổi schema bằng file XML mới trong `changes/`, theo tên `YYYYMMDD-HHmm-name.xml`, rồi khai báo file trong master. Hibernate dùng `ddl-auto=validate`.

Migration UUIDv7 thay ID cũ và ánh xạ lại khóa ngoại. Nếu database đang chứa dữ liệu thật, sao lưu trước khi lần đầu chạy phiên bản này. Các giá trị ID cũ thay đổi, còn các liên kết trong database được giữ qua ánh xạ.

Để chạy kiểm thử với PostgreSQL 16 tạm, mở Docker và chạy lệnh dưới đây bằng Bash từ thư mục `backend`.

```bash
bash scripts/ci-local.sh
```

Các module REST mới dùng namespace `com.olhub.roomforus` và đi theo luồng controller, facade, service, repository.
