This is a new [**React Native**](https://reactnative.dev) project, bootstrapped using [`@react-native-community/cli`](https://github.com/react-native-community/cli).

# Getting Started

## Gợi ý phòng tương tự (26, tùy chọn)

Mở một tin thật từ Tìm phòng hoặc Đã lưu. Cuối trang chi tiết có tối đa 3 tin PUBLISHED khác cùng tỉnh và phường, ưu tiên giá gần nhất. Nếu không có tin phù hợp hoặc truy vấn lỗi, app ẩn phần gợi ý. Chạm gợi ý để tải lại chi tiết theo ID. Quay lại danh sách để tiếp tục với bộ lọc trước đó.

App dùng API danh sách theo khu vực, đối chiếu tên tỉnh và phường rồi sắp xếp trên thiết bị. Khi API bắt đầu phân trang, cần chuyển xếp hạng sang backend để xét được toàn bộ ứng viên.

## Kiểm thử mục 22, 23 và 33 trên Android

Dùng backend có migration `20261225-0900-rental-feedback.xml`, tài khoản chủ phòng A, người thuê B, người khác C và tài khoản duyệt D. Cấp quyền `ADMIN` cho D theo [hướng dẫn web quản trị](../admin-web/README.md). Dùng tin công khai từ máy chủ.

1. A mở **Tin của tôi → Hợp đồng và người thuê**, tạo hợp đồng bằng email của B với ngày bắt đầu hôm nay hoặc sớm hơn.
2. B vào **Tài khoản → Hợp đồng của tôi → Báo và xem sự cố**, nhập mô tả và gửi. A mở hợp đồng → **Xử lý sự cố → Bắt đầu xử lý → Xác nhận đã xử lý**. Sau mỗi bước, B nhấn **Tải lại** để đối chiếu. C không được xem sự cố này.
3. A kết thúc hợp đồng. B tải lại, kiểm tra chỉ còn lịch sử sự cố, bấm **Đánh giá phòng và chủ nhà**, chọn hai mức sao và gửi. Mở lại hợp đồng để kiểm tra nhãn **Đã đánh giá**. C mở chi tiết tin → **Xem đánh giá từ người thuê** để đọc nhận xét công khai. Có thể đánh giá ngay trong thời gian đang thuê.
4. C mở chi tiết → **Báo cáo tin đăng**, chọn lý do, gửi. D đăng nhập web quản trị, mở **Báo cáo**, chọn **Xác nhận hợp lệ** hoặc **Bác báo cáo**, nhập lý do và xác nhận. Tải lại để kiểm tra báo cáo biến mất khỏi hàng chờ. A, B, C không có quyền duyệt.
5. Khi thử mất mạng, kiểm tra form giữ nội dung để gửi lại. Luôn dùng tài khoản thử nghiệm và tránh đưa thông tin cá nhân vào nhận xét công khai.
## 16 và 17 · Bản đồ và Quanh đây trên Android

Dùng backend có migration `20261224-1800-listing-location.xml`. Cài thư viện bằng
`npm.cmd ci` nếu máy chưa có MapLibre, khởi động Metro và build lại ứng dụng bằng
`npm.cmd run android`. Chỉ tải lại JavaScript sẽ không cài được thư viện native.

1. Trong **Tin của tôi**, tạo hoặc sửa tin. Chọn vị trí trên bản đồ, phóng to, chạm đặt ghim và nhấn **Dùng vị trí này**. Kiểm tra điểm đã chọn trước khi lưu. Vị trí công khai sau khi đăng tin. Có thể đổi hoặc gỡ ghim.
2. Trong **Tìm phòng**, áp dụng bộ lọc rồi nhấn **Bản đồ**. Chỉ các tin có đủ tọa độ mới có ghim. Chạm ghim giá để mở chi tiết. Nếu các ghim trùng nhau hoặc nền bản đồ lỗi, chọn tên phòng trong danh sách dưới bản đồ. Trở về **Danh sách** để xem cả tin chưa ghim.
3. Nhấn **Quanh đây** để xin vị trí một lần. Chọn 1, 3 hoặc 5 km (mặc định 5). Ứng dụng tính khoảng cách đường chim bay với các kết quả đã lọc trên thiết bị và xếp gần nhất trước. Phòng chưa có tọa độ không được tính trong bán kính. Tắt **Quanh đây** để bỏ giới hạn khoảng cách.
4. Thử quyền gần đúng, từ chối quyền và tắt định vị. Khi không lấy được vị trí sau 15 giây, có thể tiếp tục nhập khu vực hoặc nhấn **Quanh đây** lần nữa. Không dùng vị trí nền. Phép lọc cục bộ dựa vào API hiện trả toàn bộ kết quả, cần xem lại nếu thêm phân trang.

### Dữ liệu kiểm thử

Tạo ba tin công khai trong cùng khu vực. Đặt tọa độ A (20.981, 105.784), B (20.982, 105.804) và bỏ trống vị trí C. Trên máy ảo, đặt vị trí thử bằng
`adb.exe -e emu geo fix 105.784 20.981` sau khi cấp quyền (kinh độ trước vĩ độ).
Danh sách thường có cả ba tin, bản đồ có hai ghim. Ở 5 km thấy A và B, ở 1 km chỉ thấy A.

### Nguồn bản đồ

MapLibre dùng [OpenFreeMap Liberty](https://openfreemap.org/quick_start/). Khi mở bản đồ, ứng dụng tải dữ liệu vùng đang xem từ dịch vụ này.
Riêng bản Android debug cho phép thử nền cục bộ nếu tất cả các ghim nằm trong [ô Hà Nội 12/3251/1803](https://tiles.openfreemap.org/planet/20261220_080001_pt/12/3251/1803.pbf). Ra ngoài ô sẽ không có đường trên nền cục bộ. Chế độ này vẫn dùng tin của API, trừ khi có nhãn dữ liệu mẫu.
Dữ liệu OpenFreeMap · © [OpenMapTiles](https://openmaptiles.org/) · © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL).

## Kiểm thử danh sách, bộ lọc và chi tiết phòng trên Android

### Tìm theo từ khóa và số chỗ ở ghép

Chạy cùng backend hỗ trợ `q` và `roommateOnly` trong [hướng dẫn API](../backend/README.md). Tại **Tin của tôi**, tạo tin có tối đa 4 người, bật tìm người ở ghép, nhập 1 chỗ trống rồi đăng công khai. Kiểm tra API trả về `"roommateWanted":true,"availableSpots":1`.

1. Chọn giá và thú cưng, nhập từ khóa chỉ xuất hiện trong tiêu đề rồi nhấn Tìm trên bàn phím. Mở chi tiết và quay lại. Các điều kiện vẫn còn.
2. Mở bộ lọc, nhập thêm khu vực, chọn **Chỉ tin ở ghép** và 2 người. Phòng 4 người còn 1 chỗ bị loại. Đổi về 1 người để kiểm tra nhãn số chỗ trên thẻ và chi tiết.
3. Dùng **Tất cả** để xóa điều kiện. Với JSON mẫu, hai tin ở ghép có lần lượt 1 và 2 chỗ còn nhận.

Backend cần chạy ở cổng `8080` và kết nối được PostgreSQL. Đặt `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `JWT_SECRET` theo hướng dẫn trong [backend README](../backend/README.md); dự án backend cần JDK 21. Liquibase tự chạy migration khi ứng dụng khởi động.

Hiện database không tự tạo tin mẫu. Sau khi backend chạy, đăng ký một tài khoản trong app hoặc qua `POST /api/v1/auth/register`, rồi thêm tin thử nghiệm bằng pgAdmin/psql. Với PowerShell, đặt console và psql ở UTF-8 trước khi nhập tiếng Việt:

```powershell
chcp 65001
$env:PGCLIENTENCODING = "UTF8"
psql -U roomforus_app -h 127.0.0.1 -p 5432 -d roomforus
```

Trong psql, có thể xác nhận bằng `\encoding UTF8` và `SHOW client_encoding;`. Câu lệnh dưới đây tìm chủ phòng theo email đã đăng ký, nên không cần thay UUID thủ công. Nếu dùng email khác, sửa giá trị trong điều kiện cuối:

```sql
INSERT INTO listings (
  id, owner_id, title, description, province_city, ward_commune,
  street_address, monthly_rent, area_m2, max_occupants,
  furnished, pets_allowed, status
)
SELECT gen_random_uuid(), u.id, v.title, v.description, v.province_city, v.ward_commune,
       v.street_address, v.monthly_rent, v.area_m2, v.max_occupants,
       v.furnished, v.pets_allowed, v.status
FROM users u
CROSS JOIN (
  VALUES
    ('Studio ban công', 'Phòng sáng, có ban công và đầy đủ nội thất.',
     'TP. Hồ Chí Minh', 'Phường Linh Trung, TP. Thủ Đức', '12 đường số 8',
     3200000::numeric, 25.00::numeric, 2, TRUE, FALSE, 'PUBLISHED'),
    ('Phòng cho phép thú cưng', 'Phòng gần chợ và trạm xe buýt.',
     'TP. Hồ Chí Minh', 'Phường 4, Quận 3', '8 Nguyễn Đình Chiểu',
     2800000::numeric, 22.00::numeric, 2, FALSE, TRUE, 'PUBLISHED'),
    ('Tin nháp không được công khai', 'Dùng để xác nhận tin DRAFT bị ẩn.',
     'TP. Hồ Chí Minh', 'Phường Linh Trung, TP. Thủ Đức', '20 đường số 8',
     2500000::numeric, 20.00::numeric, 2, TRUE, TRUE, 'DRAFT')
) AS v(title, description, province_city, ward_commune, street_address,
       monthly_rent, area_m2, max_occupants, furnished, pets_allowed, status)
WHERE u.email = 'tuyen.room.test@example.com';
```

Thêm ảnh theo thứ tự để thử chuyển ảnh trong gallery:

```sql
INSERT INTO listing_photos (id, listing_id, image_url, sort_order)
SELECT gen_random_uuid(), id,
       'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1200&q=85',
       0
FROM listings
WHERE title = 'Studio ban công';

INSERT INTO listing_photos (id, listing_id, image_url, sort_order)
SELECT gen_random_uuid(), id,
       'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=85',
       1
FROM listings
WHERE title = 'Studio ban công';
```

Kết nối điện thoại Android bằng USB, bật USB debugging và chạy trong PowerShell ở thư mục `frontend`:

```powershell
adb devices
adb reverse tcp:8080 tcp:8080
npm.cmd start
```

Mở terminal thứ hai tại `frontend`:

```powershell
npm.cmd run android
```

Trong app, màn **Tìm phòng** là màn mặc định. Chọn một tin để mở chi tiết và kiểm tra ảnh, giá, địa chỉ, diện tích, số người và chính sách thú cưng. Mở **Bộ lọc**, thử khu vực `Thủ Đức`, giá từ `3000000` đến `4000000`, số người `2`, hoặc chọn `Cho phép nuôi`; nhấn **Áp dụng bộ lọc** và xác nhận kết quả thay đổi. Tin `DRAFT` phải không xuất hiện cả danh sách lẫn chi tiết công khai.

Khi backend không kết nối được, app hiển thị JSON mẫu để thử giao diện; app có nhãn rõ dữ liệu mẫu và nút thử kết nối lại. Trên Android thật, `adb reverse` giúp `127.0.0.1:8080` trong cấu hình debug trỏ về máy tính.

## Kiểm tra đăng ký và đăng nhập trên Android

Khởi động [backend RoomForUs](../backend/README.md) ở cổng 8080 với các biến PostgreSQL và JWT. Kết nối điện thoại Android bằng USB, bật USB debugging và chấp nhận kết nối trên điện thoại. Trong thư mục `frontend`, chạy:

```powershell
adb devices
adb reverse tcp:8080 tcp:8080
npm.cmd run android
```

Nếu `adb` chưa có trong PATH, dùng `& "$env:ANDROID_HOME\platform-tools\adb.exe"` để chạy hai lệnh ADB. Bản debug gọi API qua cổng USB đã ánh xạ. Với bản release, đặt URL HTTPS của backend trong `src/config/api.ts` trước khi build.

Tạo hai tài khoản với hai email thử nghiệm khác nhau. Đăng nhập tài khoản thứ nhất, kiểm tra thông tin trên màn **Tài khoản**, đăng xuất, rồi lặp lại với tài khoản còn lại. Màn **Tài khoản** đọc dữ liệu từ API được bảo vệ bằng Bearer JWT. Ứng dụng lưu token trong AsyncStorage để khôi phục phiên khi mở lại. Nếu mất mạng khi mở **Tài khoản**, kết nối lại và nhấn **Thử lại**. Đăng xuất hoặc phản hồi 401 của phiên hiện tại sẽ xóa token.

## Kiểm tra phòng đã lưu trên Android

1. Dùng tài khoản A, chọn **Tối đa 3 triệu**, mở một phòng và nhấn **Lưu phòng**. Kiểm tra phòng xuất hiện trong **Đã lưu** sau khi đóng và mở lại app trong thời hạn của token.
2. Đăng xuất rồi đăng nhập bằng B. Kiểm tra danh sách của B độc lập với A. Quay lại A, bỏ lưu và kiểm tra phòng biến mất.
3. Lưu một phòng còn công khai. Dùng tài khoản chủ phòng đóng tin trên thiết bị khác. Chuyển từ **Tìm phòng** sang **Đã lưu** và xác nhận tin đã đóng biến mất sau khi tải xong.
4. Sau khi đã tải danh sách, ngắt kết nối backend và mở chi tiết từ **Đã lưu**. Kiểm tra app báo lỗi và không tự điền nội thất hay chính sách thú cưng. Kết nối lại và nhấn **Thử lại** để xem chi tiết.

## RF-11 · So sánh hai phòng đã lưu trên Android thật

Chạy app và backend như hướng dẫn trên. Dùng tài khoản chủ phòng để đăng công khai ba phòng có ảnh. Đặt giá và chính sách thú cưng khác nhau cho hai phòng đầu. Trên điện thoại, đăng nhập bằng tài khoản người thuê và lưu cả ba phòng. Kiểm tra app đang dùng dữ liệu thật.

1. Vào **Đã lưu** → **Chọn phòng để so sánh**. Kiểm tra nút **So sánh** bị khóa ở `0/2` và `1/2`. Thử bỏ chọn rồi chọn lại.
2. Chọn hai phòng. Chạm phòng thứ ba và kiểm tra ứng dụng giữ hai lựa chọn cũ, báo giới hạn. Chụp màn hình có bộ đếm `2/2`.
3. Bấm **So sánh**. Đối chiếu ảnh, tên, khu vực, giá nguyên đồng, diện tích, số người, nội thất và thú cưng với tin đã đăng. Chụp bảng, mở **Xem chi tiết** của mỗi phòng rồi quay lại bảng.
4. Quay về chọn phòng. Nếu dùng USB và cổng 8080, chạy `adb reverse --remove tcp:8080` rồi bấm **So sánh**. Sau khi thấy lỗi, chạy `adb reverse tcp:8080 tcp:8080` và bấm **Thử lại**. Hai lựa chọn phải được giữ nguyên.
5. Giữ nguyên bảng so sánh đã tải xong. Dùng tài khoản chủ trên thiết bị khác hoặc Swagger để đóng một tin thử nghiệm đang có trong bảng. Bấm **Xem chi tiết** ở cột của tin vừa đóng. Kiểm tra ứng dụng báo đúng tên tin không còn khả dụng và không hiện **Còn phòng**. Bấm **Chọn phòng khác**, kiểm tra phòng còn mở vẫn được chọn (`1/2`) rồi chọn tin thứ ba và so sánh lại.
   - Để kiểm tra trường hợp tin đóng trước khi tải bảng, dùng thêm một tin thử nghiệm và đóng tin đó sau khi chọn đủ hai phòng, trước khi bấm **So sánh**.
6. Thoát chế độ chọn, đăng xuất và đổi tài khoản. Sau khi lưu phòng bằng tài khoản mới, mở chế độ chọn và kiểm tra bộ đếm bắt đầu từ `0/2`.

Danh sách lấy từ `GET /api/v1/saved-listings`. Mỗi lần so sánh gọi song song `GET /api/v1/listings/{id}` cho hai ID. Chạy `npm.cmd test -- --runInBand -t RF-11` trong thư mục `frontend` để kiểm tra tự động với API giả lập.

> **Note**: Make sure you have completed the [Set Up Your Environment](https://reactnative.dev/docs/set-up-your-environment) guide before proceeding.

## Step 1: Start Metro

First, you will need to run **Metro**, the JavaScript build tool for React Native.

To start the Metro dev server, run the following command from the root of your React Native project:

```sh
# Using npm
npm start

# OR using Yarn
yarn start
```

## Step 2: Build and run your app

With Metro running, open a new terminal window/pane from the root of your React Native project, and use one of the following commands to build and run your Android or iOS app:

### Android

```sh
# Using npm
npm run android

# OR using Yarn
yarn android
```

### iOS

For iOS, remember to install CocoaPods dependencies (this only needs to be run on first clone or after updating native deps).

The first time you create a new project, run the Ruby bundler to install CocoaPods itself:

```sh
bundle install
```

Then, and every time you update your native dependencies, run:

```sh
bundle exec pod install
```

For more information, please visit [CocoaPods Getting Started guide](https://guides.cocoapods.org/using/getting-started.html).

```sh
# Using npm
npm run ios

# OR using Yarn
yarn ios
```

If everything is set up correctly, you should see your new app running in the Android Emulator, iOS Simulator, or your connected device.

This is one way to run your app — you can also build it directly from Android Studio or Xcode.

## Step 3: Modify your app

Now that you have successfully run the app, let's make changes!

Open `App.tsx` in your text editor of choice and make some changes. When you save, your app will automatically update and reflect these changes — this is powered by [Fast Refresh](https://reactnative.dev/docs/fast-refresh).

When you want to forcefully reload, for example to reset the state of your app, you can perform a full reload:

- **Android**: Press the <kbd>R</kbd> key twice or select **"Reload"** from the **Dev Menu**, accessed via <kbd>Ctrl</kbd> + <kbd>M</kbd> (Windows/Linux) or <kbd>Cmd ⌘</kbd> + <kbd>M</kbd> (macOS).
- **iOS**: Press <kbd>R</kbd> in iOS Simulator.

## Congratulations! :tada:

You've successfully run and modified your React Native App. :partying_face:

### Now what?

- If you want to add this new React Native code to an existing application, check out the [Integration guide](https://reactnative.dev/docs/integration-with-existing-apps).
- If you're curious to learn more about React Native, check out the [docs](https://reactnative.dev/docs/getting-started).

# Troubleshooting

If you're having issues getting the above steps to work, see the [Troubleshooting](https://reactnative.dev/docs/troubleshooting) page.

# Learn More

To learn more about React Native, take a look at the following resources:

- [React Native Website](https://reactnative.dev) - learn more about React Native.
- [Getting Started](https://reactnative.dev/docs/environment-setup) - an **overview** of React Native and how setup your environment.
- [Learn the Basics](https://reactnative.dev/docs/getting-started) - a **guided tour** of the React Native **basics**.
- [Blog](https://reactnative.dev/blog) - read the latest official React Native **Blog** posts.
- [`@facebook/react-native`](https://github.com/facebook/react-native) - the Open Source; GitHub **repository** for React Native.
