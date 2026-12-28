# Bộ tài liệu dự án RoomForUs

RoomForUs giúp người tìm phòng lọc tin theo nhu cầu và giúp người cho thuê tiếp nhận yêu cầu xem phòng phù hợp với điều kiện của tin. Phạm vi bản nộp là ứng dụng chạy trên Android thật, báo cáo và slide. Mốc nộp dự kiến là **30/12/2026**.

## Mục lục

1. [Phân tích nghiệp vụ và SRS](#1-phân-tích-nghiệp-vụ)
2. [Thiết kế hệ thống và đặc tả kỹ thuật](#2-thiết-kế-hệ-thống-và-đặc-tả-kỹ-thuật) · [REST API](#đặc-tả-rest-api)
3. [Phân chia công việc và lập trình](#3-phân-chia-công-việc-và-lập-trình)
4. [Tích hợp](#4-tích-hợp)
5. [Kiểm thử](#5-kiểm-thử)
6. [Viết báo cáo và chuẩn bị slide](#6-viết-báo-cáo-và-chuẩn-bị-slide)


Tài liệu ghi lại phạm vi nghiệp vụ, kiến trúc, API lõi và cách chia việc của nhóm. Trên `develop` hiện đã có các module tài khoản, quản lý tin, tìm kiếm và lọc, tin đã lưu, yêu cầu xem phòng, tin ở ghép, hợp đồng, xác minh chủ nhà, đánh giá/báo cáo, gợi ý phòng tương tự, chat, khôi phục mật khẩu, hóa đơn/điện nước và thanh toán sandbox. Các PR #29–#33 đã được merge vào `develop` ngày 28/12/2026. Nhóm cần kiểm thử tích hợp các luồng mới và xác nhận bản demo trên điện thoại Android thật trước khi chốt.

## 1. Phân tích nghiệp vụ

### Mục tiêu và phạm vi

Người tìm phòng có thể tìm tin phù hợp theo khu vực, ngân sách, số người ở và nhu cầu mang thú cưng. Người cho thuê có thể mô tả điều kiện phòng, nhận thông tin dự kiến của người xem và phản hồi yêu cầu ngay trong app.

Mỗi tài khoản có thể thực hiện cả hai vai trò. Quyền chủ tin phát sinh trên từng tin do tài khoản đó đăng. Phần lõi gồm đăng tin, tìm và lọc phòng, lưu tin và gửi/xử lý yêu cầu xem. Các module mở rộng gồm quản lý cho thuê, hợp đồng, xác minh chủ nhà, đánh giá/báo cáo, chat, khôi phục mật khẩu, hóa đơn và thanh toán sandbox. Bản đồ/GPS và các thẻ dự phòng được theo dõi trong phần phân công bên dưới.

### Yêu cầu chức năng

| Mã | Yêu cầu | Nghiệm thu |
|---|---|---|
| FR-01 | Đăng ký và đăng nhập bằng email, mật khẩu | Tạo được hai tài khoản riêng và đăng nhập được trên app |
| FR-02 | Tạo nháp, sửa, đăng công khai và đóng tin | Chủ tin điều khiển được vòng đời tin. Tài khoản khác không sửa được tin |
| FR-03 | Xem danh sách, lọc và mở chi tiết tin | Kết quả khớp bộ lọc. Tin nháp và tin đã đóng không xuất hiện công khai |
| FR-04 | Lưu, bỏ lưu và xem danh sách đã lưu | Danh sách vẫn còn khi mở lại app. Mỗi tin xuất hiện tối đa một lần |
| FR-05 | Gửi yêu cầu xem phòng | Yêu cầu hợp lệ được lưu ở trạng thái chờ. App hiển thị lý do nếu không phù hợp |
| FR-06 | Xử lý và theo dõi yêu cầu | Chủ tin chấp nhận hoặc từ chối. Người gửi theo dõi kết quả và có thể hủy yêu cầu đang chờ |

### Quy tắc nghiệp vụ

| Mã | Quy tắc |
|---|---|
| BR-01 | Chuẩn hóa email bằng cách bỏ khoảng trắng hai đầu và chuyển chữ thường. Email là duy nhất. Mật khẩu chỉ lưu dưới dạng đã băm |
| BR-02 | Tin bắt đầu ở `DRAFT`, chuyển sang `PUBLISHED` khi chủ tin đăng và sang `CLOSED` khi chủ tin đóng. MVP chỉ hỗ trợ đi theo thứ tự đó. Chủ tin có thể sửa nội dung ở trạng thái nháp hoặc công khai |
| BR-03 | Tiêu đề, mô tả, địa chỉ, giá thuê, diện tích, số người tối đa và thông tin điều kiện ở phải đầy đủ. Giá thuê là số nguyên VND dương. Diện tích và số người tối đa phải lớn hơn 0 |
| BR-04 | Danh sách và chi tiết công khai chỉ trả tin `PUBLISHED`. Bộ lọc nhập số người thì chỉ trả tin có sức chứa phù hợp. Chọn mang thú cưng thì chỉ trả tin cho phép |
| BR-05 | Tài khoản đăng nhập được lưu tin công khai. Danh sách đã lưu có thể giữ tin đã đóng và hiển thị trạng thái, người dùng vẫn có thể bỏ lưu |
| BR-06 | Yêu cầu chỉ gửi tới tin công khai của người khác, với thời điểm tương lai, số người từ 1 đến giới hạn của tin và chính sách thú cưng phù hợp |
| BR-07 | Chủ tin được chuyển yêu cầu từ `PENDING` sang `ACCEPTED` hoặc `REJECTED`. Người gửi được chuyển yêu cầu đang chờ của mình sang `CANCELLED`. Các trạng thái kết thúc không chuyển tiếp |
| BR-08 | Khi đóng tin, backend ngừng nhận yêu cầu mới và giữ lịch sử. Chủ tin vẫn được từ chối yêu cầu đang chờ, người gửi vẫn được hủy. Yêu cầu đang chờ chỉ được chấp nhận khi tin còn công khai |
| BR-09 | Backend lấy danh tính từ JWT và kiểm tra quyền trên từng tài nguyên. Trạng thái cần được kiểm tra tại thời điểm cập nhật để hai thao tác đồng thời không ghi đè kết quả của nhau |

### Yêu cầu chất lượng

- Chạy kịch bản nghiệm thu bằng hai tài khoản trên ít nhất một điện thoại Android thật.
- Lưu thời điểm dưới dạng UTC và hiển thị theo múi giờ thiết bị. App hiển thị trạng thái tải, kết quả trống và lỗi có thể hiểu được.
- Không trả mật khẩu, password hash hoặc JWT secret trong API hay log. JWT secret và mật khẩu database đặt qua biến môi trường.
- Liquibase quản lý các thay đổi schema qua changeset mới. Hibernate kiểm tra schema khi khởi động.

### Kịch bản nghiệm thu chung

A đăng nhập, tạo và đăng tin cho tối đa hai người và cho nuôi thú cưng. B lọc theo khu vực, khoảng giá và nhu cầu mang thú cưng, xem chi tiết và lưu tin. B gửi yêu cầu xem hợp lệ. A chấp nhận. B tải lại màn yêu cầu và thấy trạng thái đã chấp nhận.

## 2. Thiết kế hệ thống và đặc tả kỹ thuật

### Kiến trúc

```mermaid
flowchart LR
    App["React Native CLI và TypeScript trên Android"] -->|"REST API và JSON"| Controller["Spring Boot controller /api/v1"]
    Controller --> Facade["Facade và kiểm tra quyền"]
    Facade --> Service["Service nghiệp vụ"]
    Service --> Repository["Spring Data JPA"]
    Repository --> DB[("PostgreSQL")]
    Migration["Liquibase XML"] --> DB
```

Backend dùng Java 21, Spring Boot 3.3.13 và Maven Wrapper. Android dùng npm và Gradle Wrapper của frontend. Controller nhận và trả DTO, facade điều phối nghiệp vụ giữa các service, repository thao tác dữ liệu. FK lưu trực tiếp dạng UUID. Backend xác thực Bearer JWT và lấy UUID tài khoản từ principal. Cấu hình database và JWT xem trong [README backend](../backend/README.md).

### ERD theo schema hiện tại

```mermaid
erDiagram
    USERS ||--o{ LISTINGS : "đăng"
    LISTINGS ||--o{ LISTING_PHOTOS : "có ảnh"
    USERS ||--o{ SAVED_LISTINGS : "lưu"
    LISTINGS ||--o{ SAVED_LISTINGS : "được lưu"
    USERS ||--o{ VIEWING_REQUESTS : "gửi"
    LISTINGS ||--o{ VIEWING_REQUESTS : "nhận"
    USERS {
        uuid id PK
        string full_name
        string email UK
        string password_hash
    }
    LISTINGS {
        uuid id PK
        uuid owner_id FK
        string title
        text description
        string province_city
        string ward_commune
        string street_address
        numeric monthly_rent
        numeric area_m2
        int max_occupants
        boolean furnished
        boolean pets_allowed
        string status
    }
    LISTING_PHOTOS {
        uuid id PK
        uuid listing_id FK
        text image_url
        int sort_order
    }
    SAVED_LISTINGS {
        uuid id PK
        uuid user_id FK
        uuid listing_id FK
    }
    VIEWING_REQUESTS {
        uuid id PK
        uuid listing_id FK
        uuid requester_id FK
        timestamptz preferred_at
        int occupant_count
        boolean has_pets
        text note
        string status
    }
```

Mỗi bảng có `created_at`, `updated_at`, `created_by` và `updated_by`. Hai cặp `(user_id, listing_id)` trong danh sách lưu và `(listing_id, sort_order)` trong bảng ảnh là duy nhất. Liquibase giữ lịch sử thay đổi trong [master.xml](../backend/src/main/resources/db/changelog/master.xml).

### Luồng nghiệp vụ chính

```mermaid
flowchart TD
    A["A đăng nhập và tạo tin nháp"] --> B["A đăng công khai"]
    B --> C["B lọc và mở chi tiết tin"]
    C --> D["B đăng nhập và gửi yêu cầu xem"]
    D --> E{"Tin còn mở và yêu cầu phù hợp?"}
    E -->|Không| F["Hiển thị lý do để B sửa"]
    F --> D
    E -->|Có| G["Lưu yêu cầu ở trạng thái chờ"]
    G --> H{"A xem và xử lý"}
    H -->|Chấp nhận| I["Hiển thị đã chấp nhận cho B"]
    H -->|Từ chối| J["Hiển thị đã từ chối cho B"]
    G -->|B hủy khi đang chờ| K["Hiển thị đã hủy"]
```

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PUBLISHED: Chủ tin đăng
    PUBLISHED --> CLOSED: Chủ tin đóng
    CLOSED --> [*]
```

### Wireframe cần nhóm duyệt

| Khu vực | Màn hình | Điểm nối cần thống nhất |
|---|---|---|
| Tài khoản | Đăng nhập, đăng ký, Tin của tôi, form tin | Từ Tin của tôi mở yêu cầu nhận được của một tin |
| Tìm phòng | Danh sách, bộ lọc, chi tiết | Chi tiết tin có nút lưu và yêu cầu xem phòng |
| Đã lưu | Danh sách tin đã lưu | Tin đã đóng hiện trạng thái và nút bỏ lưu |
| Yêu cầu | Form gửi, yêu cầu của tôi, yêu cầu nhận được | Form trở lại chi tiết hoặc mở yêu cầu vừa gửi |

Nhóm có thể dùng bốn tab **Tìm phòng**, **Đã lưu**, **Yêu cầu**, **Tài khoản** làm wireframe ban đầu. Trước khi chốt giao diện chi tiết, duyệt chung thứ tự màn, điểm quay lại sau đăng nhập và trạng thái tải, trống hoặc lỗi. Ảnh demo có thể dùng URL mẫu. Trải nghiệm tải ảnh từ điện thoại là phần mở rộng cần nhóm chốt riêng.

### Đặc tả REST API

#### Hợp đồng chung

Đặc tả v0.1 để frontend và backend triển khai song song. Base path là `/api/v1`. Dữ liệu gửi và nhận dùng JSON, trường theo camelCase, UUID truyền dưới dạng chuỗi, thời điểm dùng ISO 8601 UTC như `2026-12-09T09:00:00Z`. Khi cần xác thực, gửi `Authorization: Bearer <accessToken>`.

Backend cần mở quyền truy cập cho hai API auth và các API đọc tin công khai khi triển khai. Các API còn lại xác thực JWT và kiểm tra quyền theo tài nguyên. Không gửi `ownerId`, `requesterId` hoặc `userId` để thay thế danh tính principal.

Phản hồi JSON dùng `ResponseGeneral<T>` với ba trường `code`, `message` và `data`. Thành công dùng `code: "OK"`. Lỗi dùng mã ổn định, thông điệp bản địa hóa và `data: null`. Phản hồi `204` có body rỗng. Tiếng Việt là mặc định. Có thể gửi `Accept-Language: en`.

```json
{
  "code": "OCCUPANCY_LIMIT_EXCEEDED",
  "message": "Số người vượt quá giới hạn của phòng.",
  "data": null
}
```

Danh sách trả `data` theo dạng `{ items, page, size, totalElements, totalPages }`. `page` bắt đầu từ 0, mặc định 0. `size` mặc định 20, giới hạn 1–50. Danh sách sắp theo `createdAt` giảm dần, dùng `id` để phân định khi trùng thời điểm.

#### Endpoint theo module cốt lõi

Tất cả đường dẫn trong bảng đều bắt đầu sau prefix `/api/v1`.

| Epic | HTTP và đường dẫn | Quyền | Dữ liệu vào → Kết quả |
|---|---|---|---|
| 1 | `POST /auth/register` | Công khai | `{ fullName, email, password }` → `201 User` |
| 1 | `POST /auth/login` | Công khai | `{ email, password }` → `200 { accessToken, tokenType, expiresIn, user }` |
| 1 | `GET /auth/me` | Đăng nhập | Bearer JWT → `200 User` của tài khoản hiện tại |
| 1 | `GET /me/listings` | Đăng nhập | Phân trang → `200 Page<Listing>` của mình |
| 1 | `POST /listings` | Đăng nhập | `ListingInput` → `201 Listing` ở trạng thái nháp |
| 1 | `PUT /listings/{listingId}` | Chủ tin | Toàn bộ `ListingInput` → `200 Listing` |
| 1 | `PATCH /listings/{listingId}/status` | Chủ tin | `{ status }` với `PUBLISHED` hoặc `CLOSED` → `200 Listing` |
| 2 | `GET /listings` | Công khai | Bộ lọc và phân trang → `200 Page<Listing>` |
| 2 | `GET /listings/{listingId}` | Công khai | UUID tin → `200 Listing` đang công khai |
| 2 | `GET /me/saved-listings` | Đăng nhập | Phân trang → `200 Page<SavedListing>` |
| 2 | `PUT /me/saved-listings/{listingId}` | Đăng nhập | UUID tin công khai → `204`. Gọi lại trên tin công khai đã lưu vẫn trả `204` |
| 2 | `DELETE /me/saved-listings/{listingId}` | Đăng nhập | UUID tin → `204`, kể cả khi mục đã được bỏ lưu |
| 3 | `POST /listings/{listingId}/viewing-requests` | Đăng nhập | `ViewingRequestInput` → `201 ViewingRequest` ở trạng thái chờ |
| 3 | `GET /me/viewing-requests` | Đăng nhập | Phân trang → `200 Page<ViewingRequest>` do mình gửi |
| 3 | `GET /listings/{listingId}/viewing-requests` | Chủ tin | Phân trang → `200 Page<ViewingRequest>` của tin |
| 3 | `PATCH /viewing-requests/{requestId}/status` | Chủ tin hoặc người gửi theo hành động | `{ status }` theo BR-07 và BR-08 → `200 ViewingRequest` |

#### Dữ liệu và kiểm tra đầu vào

- **User** gồm `id`, `fullName`, `email`. Đăng ký yêu cầu họ tên và email hợp lệ. Mật khẩu tối thiểu 8 ký tự và giới hạn 72 byte UTF-8 nếu dùng BCrypt. `tokenType` là `Bearer` và `expiresIn` tính bằng giây.
- **ListingInput** gồm `title`, `description`, `provinceCity`, `wardCommune`, `streetAddress`, `monthlyRent`, `areaM2`, `maxOccupants`, `furnished`, `petsAllowed` và `photos`. Mỗi ảnh có `imageUrl` và `sortOrder` nguyên không âm, duy nhất trong tin. `photos` chấp nhận danh sách rỗng. Khi sửa, danh sách ảnh được thay cùng giao dịch cập nhật tin.
- **Listing** gồm dữ liệu `ListingInput` cùng `id`, `ownerId`, `status`, `createdAt`, `updatedAt`. Danh sách ảnh trả theo `sortOrder`. Backend kiểm tra độ dài theo schema và quy tắc BR-03.
- **Bộ lọc tin** gồm `provinceCity`, `wardCommune`, `minRent`, `maxRent`, `occupantCount`, `hasPets`. Tất cả tùy chọn. So khớp khu vực bằng giá trị chuẩn hóa đầu vào, giá lọc theo khoảng bao gồm hai đầu và kiểm tra `minRent ≤ maxRent`. Khi `hasPets=true`, lọc ra tin cho phép thú cưng. `false` hoặc bỏ trống thì không áp dụng điều kiện thú cưng.
- **SavedListing** gồm `listing` và `savedAt`. Nếu tin đã đóng, app hiển thị trạng thái và cho bỏ lưu.
- **ViewingRequestInput** gồm `preferredAt`, `occupantCount`, `hasPets` và `note` tùy chọn. **ViewingRequest** gồm các trường này cùng `id`, `listingId`, `requesterId`, `status`, `createdAt`, `updatedAt` và các trường hiển thị chỉ đọc `listingTitle`, `listingStatus`, `requesterName`. Quy tắc kiểm tra xem BR-06 đến BR-09.

Ví dụ gửi yêu cầu xem phòng:

```json
{
  "preferredAt": "2026-12-09T09:00:00Z",
  "occupantCount": 2,
  "hasPets": true,
  "note": "Hai người và một mèo."
}
```

#### Mã lỗi

| HTTP | Mã ứng dụng | Tình huống |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Trường sai kiểu, UUID sai dạng, lịch quá khứ hoặc khoảng giá sai |
| 401 | `AUTH_UNAUTHORIZED` | Thiếu token, token không hợp lệ hoặc hết hạn |
| 401 | `INVALID_CREDENTIALS` | Email hoặc mật khẩu đăng nhập không đúng |
| 403 | `FORBIDDEN` | Đăng nhập thành công nhưng không có quyền thao tác |
| 404 | `LISTING_NOT_FOUND`, `VIEWING_REQUEST_NOT_FOUND` | Không tìm thấy tài nguyên. Chi tiết công khai của tin nháp hoặc đã đóng cũng dùng 404 |
| 409 | `EMAIL_ALREADY_EXISTS`, `INVALID_STATUS_TRANSITION`, `LISTING_NOT_OPEN` | Email trùng, trạng thái không cho chuyển hoặc tin đã đóng khi gửi/chấp nhận |
| 422 | `OCCUPANCY_LIMIT_EXCEEDED`, `PETS_NOT_ALLOWED`, `SELF_REQUEST_NOT_ALLOWED` | Yêu cầu gửi đúng định dạng nhưng không thỏa quy tắc của phòng |

Đối chiếu tiêu chí bàn giao với [SRS](#1-phân-tích-nghiệp-vụ) và [ca kiểm thử](#5-kiểm-thử).

## 3. Phân chia công việc và lập trình

Hoàng, Tuyến và Dũng đều phụ trách full-stack cho module được giao, gồm màn hình React Native, API, kiểm thử luồng và minh chứng. Jira dùng `Backlog → To Do → In Progress → Review → Done`. Mã card trong bảng là mã Jira. Mỗi card có thể tách thành thẻ **màn hình và API**, **tích hợp**, **demo và minh chứng**.

| Thành viên | Epic lõi và Card Jira | Phạm vi phụ trách | Kết quả cần đạt |
|---|---|---|---|
| **Hoàng** | E1 · 03, 04, 21, 27, 28, 35, 38 | Tài khoản và hồ sơ; Tin của tôi và quản lý tin ở ghép; dashboard chủ phòng; xác minh chủ nhà; hợp đồng và người đang thuê; thống kê tin đăng (card dự phòng) | Chủ phòng đăng và quản lý tin, xem hợp đồng/người thuê, gửi yêu cầu xác minh; tài khoản vẫn dùng được các chức năng tìm phòng |
| **Tuyến** | E2 · 07, 16, 17, 21, 22, 23, 26, 33 | Danh sách, tìm kiếm, bộ lọc và chi tiết; bản đồ/GPS và chọn vị trí; lọc tin ở ghép; gợi ý phòng tương tự; đánh giá, báo cáo tin và luồng sự cố | Người tìm phòng lọc đúng theo nhu cầu, xem vị trí khi module bản đồ hoàn tất, gửi đánh giá/báo cáo theo quyền và điều kiện hợp đồng |
| **Dũng** | E3 · 02, 12, 13, 14, 18, 29, 30, 31, 32 | Tạo và quản lý yêu cầu xem; khôi phục mật khẩu; chat và chia sẻ số điện thoại có đồng ý; hóa đơn/điện nước; thanh toán và đặt cọc sandbox | Người thuê gửi và theo dõi yêu cầu, chat sau khi được chấp nhận, xem hóa đơn và thử thanh toán sandbox; chủ phòng quản lý yêu cầu và chia sẻ liên hệ theo lựa chọn |

- Các PR #29–#33 đã được merge vào `develop`. Phần hóa đơn của #32 đã được đồng bộ cùng nhánh thanh toán #31; khi phát triển tiếp, kiểm tra changeset Liquibase trên `develop` trước khi thêm migration mới để tránh tạo thay đổi trùng.
- Tuyến nối **Yêu cầu xem phòng** của Dũng từ màn chi tiết do Tuyến phụ trách. Lối vào **Yêu cầu nhận được** nằm trong khu vực quản lý cho thuê của Hoàng. Ba người thống nhất API và trạng thái trước khi ghép màn.
- Thẻ chung **Duyệt wireframe và chốt API** có đầu ra là sơ đồ điều hướng, màn hình chính, ví dụ JSON và người phụ trách mỗi điểm nối. UI/UX hiện đang chờ đội duyệt.
- Điều kiện chuyển Done là PR đã được thành viên khác review, tiêu chí thẻ đã thử và có ảnh hoặc video nếu thẻ liên quan tới màn hình. Mọi thay đổi schema đi cùng changeset XML.

| Mốc dự kiến | Đầu ra |
|---|---|
| 28/12 | Đồng bộ các PR đã merge, kiểm thử tích hợp API và rà lại migration trên `develop` |
| 29/12 | Chạy luồng trên Android thật, quay demo bằng hai tài khoản, cập nhật báo cáo/slide và diễn tập bảo vệ |
| 30/12 | Kiểm tra lần cuối và nộp hoặc trình bày theo lịch lớp |

## 4. Tích hợp

1. Cả nhóm dùng cùng phiên bản hợp đồng API. Khi sửa đường dẫn, JSON hoặc mã lỗi, cập nhật đặc tả trong cùng PR để người làm app biết thay đổi.
2. Mỗi máy có PostgreSQL local. Khởi động backend bằng JDK 21 và Maven Wrapper, đặt các biến cấu hình theo [README backend](../backend/README.md), rồi xác nhận Liquibase chạy hết changeset.
3. Chốt một backend demo và cấu hình base URL dùng chung cho bản app demo. Khi thử backend chạy trên laptop, điện thoại gọi địa chỉ IP nội mạng của laptop qua cùng Wi-Fi. Kiểm tra máy chủ có thể truy cập và Android debug cho phép HTTP nếu dùng HTTP local. Lưu cấu hình môi trường theo cách cả nhóm có thể đổi khi chạy demo.
4. Ghép lần lượt đăng nhập và tin công khai, tiếp đến bộ lọc và lưu tin, sau đó gắn nút gửi yêu cầu và màn xử lý. Dùng hai tài khoản và dữ liệu demo có ít nhất một phòng phù hợp và một phòng không phù hợp.
5. Ghi lại commit hoặc bản APK đã thử, thiết bị Android, cấu hình mạng demo và đường dẫn tới minh chứng.

## 5. Kiểm thử

Bảng dưới ghi **kết quả kỳ vọng**. Khi chạy thực tế, thêm kết quả Pass/Fail, thiết bị hoặc môi trường, ngày kiểm thử và bằng chứng trong Jira hoặc phụ lục báo cáo.

| Mã | Phạm vi | Thao tác | Kết quả kỳ vọng |
|---|---|---|---|
| TC-01 | E1 · FR-01 | Đăng ký, đăng nhập đúng và thử đăng nhập sai mật khẩu | Lần đúng nhận JWT. Lần sai báo lỗi 401 |
| TC-02 | E1 · FR-02 | A tạo nháp và đăng. B thử sửa tin A | Nháp không hiện công khai. Sau khi đăng, B xem được. Sửa bằng B trả 403 |
| TC-03 | E2 · FR-03 | Lọc theo khu vực, giá, số người và có thú cưng | Chỉ thấy tin công khai thỏa tiêu chí. Nếu không có kết quả, app hiện trạng thái trống |
| TC-04 | E2 · FR-04 | Lưu hai lần, mở lại app, sau đó bỏ lưu | Tin xuất hiện một lần và biến mất sau khi bỏ lưu |
| TC-05 | E3 · FR-05 | B gửi lịch tương lai với số người phù hợp, rồi thử vượt giới hạn | Yêu cầu đầu ở trạng thái chờ. Lần sau bị từ chối với lý do rõ ràng |
| TC-06 | E3 · FR-06 | Chủ tin chấp nhận. B tải lại. Tài khoản C thử xử lý yêu cầu | B thấy đã chấp nhận. C bị từ chối quyền |
| TC-07 | E1 và E3 · BR-08 | A đóng tin rồi B thử gửi yêu cầu mới. A thử chấp nhận yêu cầu cũ còn chờ | Cả hai thao tác bị từ chối. Lịch sử yêu cầu vẫn xem được |
| TC-08 | Tích hợp database | Khởi động trên PostgreSQL trống và khởi động lại lần hai | Đủ bảng, Hibernate xác thực schema. Lần hai Liquibase nhận diện changeset đã chạy |
| TC-09 | Android thật | Chạy toàn bộ kịch bản hai tài khoản trong SRS | Các màn gọi API thật, luồng hoàn thành đến trạng thái đã chấp nhận |

## 6. Viết báo cáo và chuẩn bị slide

| Mục báo cáo | Nội dung |
|---|---|
| Trang bìa | Trường, môn học, tên đề tài, giảng viên, thành viên và mã sinh viên |
| Lời cảm ơn hoặc lời mở đầu | Bối cảnh tìm phòng và lý do chọn đề tài |
| Mục lục | Chương, mục, số trang |
| Giới thiệu đề tài | Vấn đề, tác nhân, mục tiêu và phạm vi |
| Phương pháp thực hiện | SRS, sơ đồ luồng, kiến trúc, ERD, REST API, quy trình Jira và phân công |
| Kết quả đạt được | Kết quả thực tế từng Epic, ảnh Android thật, bảng kiểm thử, phần mỗi người trực tiếp thực hiện |
| Kết luận | Mục tiêu đã đạt, giới hạn của bản nộp và hướng phát triển |
| Tài liệu tham khảo | Các tài liệu chính thức và nguồn nhóm thực sự sử dụng |

Slide đi theo thứ tự **vấn đề → phạm vi → kiến trúc và ERD → demo hai tài khoản → kết quả kiểm thử và đóng góp → kết luận**. Khi bảo vệ, mỗi người trình bày module của mình, chỉ ra màn hình, endpoint và bảng dữ liệu liên quan. Cả ba thực hành một chỉnh sửa nhỏ trong module để sẵn sàng nếu giảng viên yêu cầu.
