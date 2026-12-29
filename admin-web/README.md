# RoomForUs · Web quản trị

Ứng dụng React và TypeScript chạy riêng với app React Native. Web gọi REST API của backend Java trong cùng kho mã. Có thể chạy web khi Metro và Android đang tắt.

## 1. Chạy backend

Dùng một bản sao dữ liệu để thử. Các thao tác gỡ tin và khóa tài khoản có tác dụng thật trên database được cấu hình. Bật PostgreSQL, chọn JDK 21 và đặt `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `JWT_SECRET` theo [hướng dẫn backend](../backend/README.md#chạy-trên-windows). Bật RustFS theo cùng hướng dẫn nếu muốn xem ảnh lưu trong kho.

```powershell
Set-Location D:\App_CK\RoomForUs\backend
.\mvnw.cmd spring-boot:run
```

Nếu đang dùng Maven đã cài, có thể chạy `mvn.cmd spring-boot:run`. Chờ Spring Boot khởi động trên cổng 8080. Liquibase áp dụng `20261229-0100-admin-console` khi khởi động, bổ sung vai trò và trạng thái khóa, bảng nhật ký và lịch sử trạng thái tin. Mọi tài khoản ban đầu đều là `USER`, kể cả tài khoản duyệt D trước đây. Biến `OWNER_VERIFICATION_REVIEWER_ID` cũ không còn hiệu lực.

## 2. Cấp quyền một lần cho tài khoản D

Dùng tài khoản riêng đã đăng ký qua app. Người quản lý cơ sở dữ liệu thực hiện bước này trên đúng database đã khai báo ở bước 1. Mở PowerShell thứ hai. Ví dụ dưới đây dùng tên database và tài khoản PostgreSQL local của nhóm.

```powershell
psql -h 127.0.0.1 -p 5432 -U roomforus_app -d roomforus
```

Trong psql, nhập email của D khi được hỏi. Đối chiếu tên và UUID với tài khoản được nhóm giao quyền, có thể xem ID bằng `GET /api/v1/auth/me` khi đăng nhập D trên app. Dừng lại nếu có sai lệch.

```sql
\prompt 'Email D: ' admin_email
SELECT id, full_name, email, role, locked FROM users WHERE email = :'admin_email';
```

Sao chép đúng UUID trong cột `id` và dán khi psql hỏi. Chạy từng khối lệnh riêng.

```sql
\prompt 'UUID D: ' admin_id
BEGIN;
UPDATE users SET role = 'ADMIN', session_version = session_version + 1, updated_at = now()
WHERE id = :'admin_id'::uuid AND email = :'admin_email' AND role = 'USER' AND NOT locked
RETURNING id, full_name, role;
```

Nếu có đúng một dòng của D trả về `ADMIN` và `UPDATE 1`, chạy `COMMIT;`. Nếu sai, chạy `ROLLBACK;` và kiểm tra lại. Gõ `\q` để thoát. D đăng nhập lại vì phiên cũ đã bị vô hiệu hóa. Không cần khởi động lại Java. Web không cho cấp quyền hay tự nâng quyền.

<details>
<summary>Thu hồi quyền của D khi kết thúc thử nghiệm</summary>

Xác nhận lại UUID với người quản lý trước khi chạy trên đúng database. Thao tác này vô hiệu hóa các phiên của D.

```sql
\prompt 'UUID D: ' admin_id
BEGIN;
UPDATE users SET role = 'USER', session_version = session_version + 1, updated_at = now()
WHERE id = :'admin_id'::uuid AND role = 'ADMIN' RETURNING id, full_name, role;
```

Kiểm tra kết quả rồi chạy `COMMIT;` hoặc `ROLLBACK;`.

</details>

## 3. Mở web

Dùng Node.js 22.12 trở lên. Chạy `npm.cmd ci` lần đầu hoặc sau khi lockfile thay đổi.

```powershell
Set-Location D:\App_CK\RoomForUs\admin-web
npm.cmd ci
npm.cmd run dev
```

Mở [http://localhost:5173](http://localhost:5173) hoặc địa chỉ Vite in ra nếu cổng đã bận. Đăng nhập bằng email và mật khẩu của D. Nếu backend dùng cổng khác, đặt `$env:ROOMFORUS_BACKEND_PORT = '8082'` theo đúng cổng trước khi chạy Vite. Dev và preview chuyển tiếp `/api` đến backend local. Bản build `npm.cmd run build` tạo thư mục `dist`. Khi triển khai cần phục vụ web qua HTTPS và chuyển tiếp `/api` cùng tên miền đến Java.

JWT quản trị chỉ giữ trong bộ nhớ trang. Tải lại trang cần đăng nhập lại. Dùng **Làm mới** để cập nhật số liệu và hàng đợi mà vẫn giữ phiên. Nút chuông hiển thị số báo cáo và hồ sơ chờ ở lần cập nhật gần nhất.

## 4. Kịch bản kiểm thử

1. Đăng nhập web bằng tài khoản thường, kiểm tra bị từ chối. Đăng nhập bằng D, kiểm tra số liệu và chuyển biểu đồ 7 ngày sang 14 ngày.
2. Trên app, A đăng tin thử, B báo cáo tin. D mở **Báo cáo → Xem tin và ảnh**. Kiểm tra không thể xác nhận với lý do trống. Gỡ tin thử, quay lại báo cáo, xác nhận hợp lệ và ghi lý do. Hai quyết định được lưu riêng. Tải lại Tìm phòng trên Android để kiểm tra tin biến mất.
3. A gửi yêu cầu xác minh chủ nhà trên app. D từ chối kèm lý do. A gửi lại, D duyệt. Quản trị viên không tự xét hồ sơ của mình.
4. D khóa tài khoản thử B. Thử vào API cần đăng nhập bằng phiên cũ và thử đăng nhập lại. Cả hai đều bị từ chối. Sau khi mở khóa, B phải đăng nhập lại.
5. Vào **Nhật ký**, tìm tên hoặc UUID của D, lọc theo thao tác và ngày. Đối chiếu đối tượng, trạng thái trước và sau, thời gian và lý do. Thử xử lý cùng một báo cáo từ hai cửa sổ, lần thứ hai phải nhận 409.

Chạy kiểm thử backend với database PostgreSQL kiểm thử riêng theo [README backend](../backend/README.md). Bộ test liên quan gồm `AdminFlowTest`, `FeedbackFlowTest` và `OwnerVerificationFlowTest`.

## 5. REST API

Các đường dẫn dưới đây dùng tiền tố `/api/v1/admin`. Ngoài đăng nhập, tất cả yêu cầu phiên quản trị còn hiệu lực. Phiên đăng nhập qua `/api/v1/auth/login` của ứng dụng không cấp quyền quản trị.

| Đường dẫn | Hành vi |
| --- | --- |
| POST /login | Nhận email và mật khẩu của quản trị viên đang hoạt động |
| GET /overview | Tổng số tài khoản, tin công khai, yêu cầu xem, hợp đồng, hai hàng đợi và 14 ngày hoạt động theo giờ Việt Nam |
| GET /listings, /reports, /verifications, /users, /audit | Tìm `q`, lọc `status`, `page` từ 0, mỗi trang 20 dòng, `more` báo còn trang sau |
| GET /audit | `status` là mã hành động, `from` và `to` dạng YYYY-MM-DD gồm cả hai ngày theo giờ Việt Nam |
| GET /{resource}/{id} | Chi tiết tin, báo cáo, hồ sơ xác minh hoặc tài khoản cùng lịch sử xử lý. Hồ sơ dùng ID tài khoản |
| PATCH /listings/{id} | `PUBLISHED` → `CLOSED`. Gỡ khỏi tìm kiếm, giữ bản ghi |
| PATCH /reports/{id} | `PENDING` → `RESOLVED` hoặc `DISMISSED`. Chủ động gỡ tin riêng khi cần |
| PATCH /verifications/{id} | `PENDING` → `VERIFIED` hoặc `REJECTED` |
| PATCH /users/{id} | `LOCKED` hoặc `ACTIVE`. Chỉ áp dụng cho tài khoản `USER` |

Mọi PATCH nhận `{"status":"REJECTED","reason":"Thiếu thông tin đối chiếu"}` với trạng thái tương ứng và lý do bắt buộc, tối đa 500 ký tự. Mỗi quyết định và bản ghi nhật ký được lưu cùng giao dịch. HTTP 409 thường có nghĩa đối tượng đã đổi trạng thái, hãy tải lại trước khi quyết định tiếp.

## Giới hạn của phiên bản này

- Chủ phòng vẫn đăng công khai trực tiếp. Tin nháp không được tính vào hàng đợi. Lịch sử trạng thái được ghi từ lúc cài migration.
- Hệ thống hiện nhận báo cáo về tin đăng và hồ sơ xác minh dạng văn bản. Có thể xem ảnh tin liên quan. Chưa có tải tài liệu xác minh, bằng chứng riêng, báo cáo trực tiếp tài khoản hay gửi cảnh báo cho người dùng.
- Việc gỡ tin dùng trạng thái đóng hiện có. Không có chế độ ẩn tạm hay thông báo đẩy. Lý do quản trị lưu trong nhật ký nội bộ.
