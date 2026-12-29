# Backend RoomForUs

## Tìm kiếm và lọc ở ghép (07, 21)

`GET /api/v1/listings?q=studio&roommateOnly=true&occupants=2&maxPrice=3000000`

- `q` tìm chuỗi con trong tiêu đề, tỉnh/thành, phường/xã hoặc địa chỉ đường. Không phân biệt hoa thường, có phân biệt dấu. `area` chỉ lọc địa chỉ. Các điều kiện được áp dụng đồng thời trên tin `PUBLISHED`.
- Khi `roommateOnly=true`, tin phải còn ít nhất `occupants` chỗ (mặc định 1). Nếu tắt, bộ lọc số người xét sức chứa tối đa.
- Form Tin của tôi gửi `"maxOccupants":4,"roommateWanted":true,"availableSpots":1` cho phòng tối đa 4 người còn 1 chỗ. Nhóm 1 người thấy tin này khi tìm ở ghép, nhóm 2 người bị loại.
- Dùng trực tiếp cột `available_spots` của #21. Giá trị NULL biểu thị tin không tìm người ở ghép. Tin có sẵn từ #21 không cần cập nhật lại.
## Vị trí tin phòng (16, 17)

POST và PUT tin nhận cặp số `latitude` (−90 đến 90) và `longitude` (−180 đến 180).
Ví dụ thêm `"latitude":20.978,"longitude":105.789` vào tin. Vị trí được công khai khi đăng tin.
Khi sửa tin, bỏ cả hai trường sẽ giữ vị trí cũ. Gửi `"clearLocation":true` và bỏ hai tọa độ để gỡ ghim.
Danh sách, chi tiết và Tin của tôi trả lại cặp tọa độ. Tin cũ chưa ghim vẫn tìm được.
Ứng dụng lọc khoảng cách trên thiết bị từ toàn bộ kết quả công khai hiện có. API không cần vị trí của người tìm.

Backend dùng Java 21, Maven Wrapper, Spring Boot 3.3 và PostgreSQL. Đặt JDK 21 cho module Maven trong IntelliJ hoặc đặt `JAVA_HOME` trỏ đến JDK 21 trước khi chạy lệnh.

### Khóa mã hóa hồ sơ xác minh chủ nhà

API gửi hồ sơ cần biến môi trường `VERIFICATION_DOCUMENT_KEY` chứa khóa AES 32 byte dạng Base64. Nếu chưa cấu hình, API trả `503 VERIFICATION_UNAVAILABLE`; giao diện sẽ hiển thị thông báo kiểm tra khóa tài liệu. Tạo khóa một lần trong PowerShell:

```powershell
$bytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$key = [Convert]::ToBase64String($bytes)
[Environment]::SetEnvironmentVariable('VERIFICATION_DOCUMENT_KEY', $key, 'User')
$env:VERIFICATION_DOCUMENT_KEY = $key
$rng.Dispose()
```

Khởi động backend từ cùng cửa sổ PowerShell, hoặc khởi động lại IntelliJ để IDE nhận biến người dùng vừa lưu. Giữ nguyên khóa cho mọi lần chạy: đổi khóa sẽ khiến backend không đọc được ảnh hồ sơ đã mã hóa bằng khóa cũ. Không đưa giá trị khóa vào Git hoặc chia sẻ khóa.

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

## Đánh giá, báo cáo tin và sự cố thuê phòng (22, 23, 33)

Liquibase tạo bảng khi khởi động. Các đường dẫn sau dùng tiền tố `/api/v1`. Cần JWT trừ API đọc đánh giá công khai.

| API | Quyền và hành vi |
| --- | --- |
| GET /me/rental-contracts | Người thuê xem hợp đồng đã bắt đầu, gồm cả hợp đồng đã kết thúc |
| POST /rental-contracts/{contract}/reviews | Người thuê gửi `{"roomRating":4,"ownerRating":5,"comment":"Phòng yên tĩnh"}` một lần. Gửi trùng trả 409 |
| GET /listings/{listing}/reviews | Chỉ tin PUBLISHED. Không trả tên, email, mã người thuê hay hợp đồng |
| GET /rental-contracts/{contract}/incidents | Chủ phòng và người thuê của hợp đồng xem lịch sử |
| POST /rental-contracts/{contract}/incidents | Người đang thuê gửi `{"description":"Vòi nước bị rò"}` |
| PATCH /rental-contracts/{contract}/incidents/{incident} | Chủ phòng gửi `{"status":"IN_PROGRESS"}` rồi `{"status":"RESOLVED"}`. Bỏ bước hoặc gửi lại trạng thái cũ trả 409 |
| POST /listings/{listing}/reports | Tin PUBLISHED. Gửi `{"reason":"WRONG_INFO","description":"Sai giá"}`. Hỗ trợ SCAM, WRONG_INFO, DUPLICATE, UNAVAILABLE, OTHER. OTHER cần mô tả. Khi cùng tài khoản gửi lại cùng lý do và nội dung cho cùng tin còn báo cáo PENDING, API trả lại mã báo cáo đó (201). |

## Quản trị

Chạy [web quản trị và cấp quyền cho tài khoản D](../admin-web/README.md) sau khi Liquibase áp dụng `20261229-0100-admin-console`. Tài khoản mới mặc định là `USER`. Biến `OWNER_VERIFICATION_REVIEWER_ID` cũ không còn cấp quyền. Hai đường dẫn duyệt cũ `/listing-reports` và `/owner-verification/reviews` đã bị chặn. Dùng `/api/v1/admin/login` để đăng nhập và các API `/api/v1/admin/*` để xử lý. Thao tác quản trị yêu cầu lý do và lưu nhật ký trong cùng giao dịch.

Chạy `mvn -Dtest=FeedbackFlowTest test` với PostgreSQL kiểm thử riêng. Test có ghi dữ liệu để kiểm tra hai yêu cầu đồng thời và dọn các bản ghi sau từng ca.

## Thanh toán VNPay và mô phỏng cục bộ

Mặc định `VNPAY_SIMULATION_ENABLED=false`. Backend không đăng ký `POST /api/v1/payments/{id}/vnpay/callback` và ứng dụng ẩn các nút mô phỏng. IPN và đường dẫn trả về của VNPay vẫn kiểm tra chữ ký trước khi xử lý giao dịch.

Khi kết nối VNPay, cấu hình `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`, `VNPAY_PAY_URL` và `VNPAY_RETURN_URL` đúng môi trường. Không lưu khóa trong Git. Nếu thiếu khóa, backend vẫn khởi động nhưng từ chối callback và trả HTTP 503 khi cần ký URL thanh toán mới.

Chỉ dùng mô phỏng trên máy cá nhân với dữ liệu thử. Trong một cửa sổ PowerShell riêng, sau khi cấu hình database và JWT, chạy từ thư mục `backend`:

```powershell
$env:VNPAY_HASH_SECRET = [guid]::NewGuid().ToString('N')
$env:VNPAY_SIMULATION_ENABLED = 'true'
mvn.cmd spring-boot:run
```

Khi bật cờ, người trả tiền có thể tự mô phỏng kết quả giao dịch của mình. Không bật trên máy chủ dùng chung hoặc dùng cùng khóa của cổng thanh toán thật. Sau khi thử, dừng backend và đóng cửa sổ PowerShell này.
