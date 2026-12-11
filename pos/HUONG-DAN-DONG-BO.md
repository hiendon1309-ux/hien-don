# Hướng dẫn bật đồng bộ nhiều máy (iPad, điện thoại, máy tính)

Làm **một lần**, khoảng 10–15 phút. Sau đó mọi máy đăng nhập cùng tài khoản cửa
hàng sẽ thấy chung hàng hóa, tồn kho, hóa đơn, công nợ, sổ quỹ. Không cần đồng
bộ thì bỏ qua file này: phần mềm vẫn chạy bình thường trên từng máy.

> **Cửa hàng Anh Khoa:** máy chủ `anh-khoa-pos` đã được cài sẵn trong phần mềm
> (bước 1 và 4 không cần làm lại). Chỉ cần làm bước 2, 3 rồi bước 5 trên máy tính
> đang có dữ liệu. Ô *Mã máy* để trống, phần mềm tự chọn.

## Bước 1. Tạo máy chủ Supabase (miễn phí)
1. Vào **supabase.com** → *Start your project* → đăng nhập bằng Google hoặc GitHub.
2. Bấm **New project**:
   - *Name*: `anh-khoa-pos`
   - *Database password*: bấm *Generate*, lưu lại ở chỗ an toàn
   - *Region*: **Southeast Asia (Singapore)**, gần Việt Nam nhất
3. Chờ khoảng 1–2 phút để máy chủ khởi tạo.

## Bước 2. Tạo bảng dữ liệu
1. Menu bên trái → **SQL Editor** → **New query**.
2. Mở file `supabase/setup.sql` (trong thư mục `pos`), chép **toàn bộ** rồi dán vào.
3. Bấm **Run**. Thấy *Success* là xong.

## Bước 3. (Nên làm) Tắt bước xác nhận email
Menu **Authentication** → **Sign In / Providers** → **Email** → tắt **Confirm email** → *Save*.
Nếu không tắt: sau khi tạo tài khoản, phải mở email và bấm link xác nhận rồi mới đăng nhập được.

## Bước 4. Lấy địa chỉ và khóa
Menu **Project Settings** → **API** (hoặc **Data API / API Keys**), chép 2 thứ:
- **Project URL**: dạng `https://abcdxyz.supabase.co`
- **anon public** key (hoặc **publishable** key)

Khóa này được phép để trong ứng dụng. Dữ liệu vẫn được bảo vệ bằng email +
mật khẩu cửa hàng: mỗi tài khoản chỉ đọc và ghi được dữ liệu của chính nó.
**Không** dùng khóa *service_role / secret*.

## Bước 5. Kết nối máy đầu tiên (máy đang có dữ liệu)
Phần mềm → **Cài đặt** → **Đồng bộ nhiều máy**:
- Dán *Địa chỉ máy chủ* và *Khóa công khai*
- Email và mật khẩu cho tài khoản cửa hàng (tự đặt, ví dụ email của chủ)
- **Mã máy: A**
- Bấm **Tạo tài khoản cửa hàng mới**

Dữ liệu trên máy này sẽ được đưa lên mạng.

## Bước 6. Kết nối các máy khác
Trên iPad, điện thoại… mở phần mềm → **Cài đặt** → điền đúng *địa chỉ, khóa,
email, mật khẩu* như trên, nhưng **mã máy khác**: B, C, D…
Bấm **Đăng nhập & kết nối**. Máy sẽ tải toàn bộ dữ liệu cửa hàng về.

> Mỗi máy **phải có mã máy khác nhau**, vì mã máy nằm trong số hóa đơn
> (HDA000001, HDB000001…) để hai máy không bao giờ trùng số.

## Cách đồng bộ hoạt động
- Tự đồng bộ vài giây sau mỗi thao tác, và mỗi 15 giây khi đang mở phần mềm.
- **Mất mạng vẫn bán bình thường.** Góc menu hiện “📴 Mất mạng” hoặc “N chờ gửi”;
  có mạng lại là tự gửi lên.
- Hai máy cùng bán một mặt hàng: số tồn được **tính lại từ các hóa đơn, phiếu
  nhập, kiểm kho** nên vẫn đúng sau khi đồng bộ.
- Hai máy cùng sửa **một** thông tin (ví dụ giá bán của cùng một mặt hàng) cùng lúc:
  bản gửi lên sau cùng được giữ.

## Đăng nhập nhân viên bằng mã PIN
**Cài đặt** → **Người dùng & mã PIN** → thêm Chủ cửa hàng trước, rồi thêm nhân viên.
Danh sách này cũng được đồng bộ sang các máy.

Nhân viên chỉ được: bán hàng, xem hóa đơn, khách hàng, thu nợ, xem giá bán và tồn.
Nhân viên **không** được: xem giá vốn hay lợi nhuận, sửa giá trong đơn, hủy hóa đơn,
trả hàng, nhập hàng, sổ quỹ, báo cáo, cài đặt.

## Lưu ý về gói miễn phí của Supabase
- Đủ dùng cho một cửa hàng: 500 MB dữ liệu, tương đương hàng trăm nghìn hóa đơn.
- Máy chủ miễn phí **tạm dừng nếu 7 ngày liền không ai dùng**. Cửa hàng bán hằng
  ngày thì không gặp. Nếu bị dừng: vào supabase.com bấm *Restore*. Dữ liệu
  trên các máy vẫn còn và sẽ tự đồng bộ lại.
- Vẫn nên **tải file sao lưu** định kỳ (Cài đặt → Sao lưu).

## Đưa phần mềm lên mạng để mở trên iPad / điện thoại
Mở phần mềm trên các máy khác cần một địa chỉ web (https). Cách miễn phí, dễ nhất:
**Netlify Drop** (app.netlify.com/drop) → kéo thả cả thư mục `pos` vào → nhận
được một địa chỉ web. Mở địa chỉ đó trên iPad → *Chia sẻ* → *Thêm vào MH chính*.

## Nhiều cửa hàng
Mỗi cửa hàng có dữ liệu riêng (hàng hóa, tồn kho, hóa đơn, sổ quỹ), **tên đăng nhập
+ 2 mã PIN riêng** và **email đồng bộ riêng**. Với Gmail có thể dùng thêm `+ch2`:
`tenban+ch2@gmail.com` vẫn nhận thư ở hộp thư cũ nhưng là tài khoản đồng bộ khác.

1. Máy của chủ: **Cài đặt → Các cửa hàng trên máy này → Thêm cửa hàng khác**.
2. Chọn *Cửa hàng mới*, đặt tên đăng nhập (ví dụ `Anh Khoa CS2`) + PIN chủ + PIN nhân viên.
3. Vào **Cài đặt → Đồng bộ**: email riêng của cửa hàng 2, bấm *Tạo tài khoản cửa hàng mới*.
4. Máy ở cửa hàng 2: mở link, đăng nhập đồng bộ bằng email cửa hàng 2, rồi đăng nhập bằng tên + PIN cửa hàng 2.

Ở màn hình đăng nhập, gõ tên đăng nhập cửa hàng nào thì vào cửa hàng đó. Chủ vào
**Báo cáo** chọn từng cửa hàng hoặc **Gộp tất cả** (phần mềm tự tải số liệu mới của cửa hàng kia).
