# Recon: phần mềm quản lý bán hàng kiểu KiotViet → Anh Khoa POS

Làm theo phương pháp replica-skill (github.com/Jakeschincariol/replica-skill):
chỉ làm lại **chức năng và luồng thao tác**, không dùng code, logo, giao diện
hay chữ của KiotViet. Tên, màu sắc và nội dung là của Chợ Hải Sản Anh Khoa.

## Phạm vi
- **Ứng dụng tham chiếu:** phần mềm quản lý bán hàng bán lẻ (kiểu KiotViet), bản web + máy tính bảng.
- **Phần làm lại:** vòng bán hàng tại quầy → kho → công nợ → sổ quỹ → báo cáo.
- **Dành cho:** một cửa hàng hải sản (bán theo kg, có giá sỉ cho nhà hàng, có hàng chết/hao hụt).

## Nguồn
Trang hướng dẫn chính thức của KiotViet không có trong kết quả tìm kiếm của
lần recon này. Danh sách tính năng dựa trên các tính năng công khai được biết
rộng rãi của các phần mềm POS bán lẻ tại Việt Nam (KiotViet, Sapo, MISA eShop).
Những mục này là **phỏng đoán có cơ sở**, chưa đối chiếu từng màn hình.

## Màn hình
| ID | Màn hình | Mục đích |
|---|---|---|
| S01 | Bán hàng | lưới hàng + giỏ, nhiều đơn cùng lúc, thanh toán, in |
| S02 | Hóa đơn | danh sách, xem, in lại, hủy, trả hàng |
| S03 | Hàng hóa | danh sách, thêm/sửa, kiểm kho, xuất hủy, nhập/xuất Excel |
| S04 | Nhập hàng | phiếu nhập từ NCC, hủy phiếu |
| S05 | Khách hàng | danh sách, công nợ, thu nợ, lịch sử |
| S06 | Nhà cung cấp | danh sách, công nợ, trả nợ |
| S07 | Sổ quỹ | phiếu thu/chi, tồn quỹ theo hình thức |
| S08 | Báo cáo | doanh thu, lợi nhuận, hàng bán chạy, báo cáo cuối ngày |
| S09 | Cài đặt | thông tin cửa hàng, khổ in, QR ngân hàng, sao lưu |

## Luồng chính
- F01 Bán hàng theo kg, ghi nợ: S01 chọn hàng → nhập cân → chọn khách → khách đưa → thanh toán. **3–5 lần bấm.**
- F02 Trả hàng: S02 hóa đơn → Trả hàng → nhập SL → xác nhận (hoàn tiền hoặc trừ nợ)
- F03 Nhập hàng: S04 → chọn NCC → thêm hàng, SL, giá → hoàn thành (giá vốn bình quân)
- F04 Thu nợ: S05 → Thu nợ → số tiền → xác nhận
- F05 Cuối ngày: S08 → Báo cáo cuối ngày → In

## Dữ liệu (lưu trên thiết bị)
products, partners (kh/ncc, group lẻ/sỉ, debt), invoices (items, disc, paid, debt, status),
returns, purchases, cash (thu/chi theo hình thức), checks (kiểm kho/xuất hủy), drafts (đơn đang mở).

## Không làm lại (skip)
Chuyển hàng chi nhánh (1 điểm bán), kết nối sàn TMĐT, hóa đơn điện tử, đối tác
giao hàng: là mạng lưới đối tác/giấy phép của họ, không phải tính năng làm lại được.

## Góc nhìn "entrepreneur" (điểm khác biệt)
Các bài đánh giá công khai nhắc tới: nhiều tính năng gây rối với người mới,
và phí thuê bao hàng tháng. Anh Khoa POS đi hướng ngược lại: **gọn, chỉ những gì
quầy hải sản cần, bàn phím cân cho hàng kg, giá sỉ cho nhà hàng, xuất hủy hàng
chết, không phí tháng, bán được khi mất mạng.**

## Độ lớn
9 màn hình, 5 luồng, 8 thực thể. Phần khó nhất: đồng bộ nhiều máy (cần máy chủ),
phân quyền nhân viên, in nhiệt qua Bluetooth trên iPad. Cỡ: M.
