# Kế hoạch kiểm thử

Chạy: `node pos/tests/e2e.js` và `node pos/tests/sync.e2e.js` (Playwright).
Kết quả gần nhất: **44 + 30 đạt, 0 lỗi.** `pos/supabase/setup.sql` đã chạy thử trên PostgreSQL 16 (chạy lặp, upsert, chặn ghi chéo cửa hàng, chặn người chưa đăng nhập, chặn xóa).

| Luồng | Trường hợp bình thường | Trường hợp hiểm |
|---|---|---|
| F01 Bán hàng | 1,5 kg × giá + hàng theo con, tổng đúng; trừ kho; ghi sổ quỹ | khách lẻ trả thiếu → chặn, không tạo hóa đơn |
| F01b Nhiều đơn | mở 2 đơn, chuyển qua lại | tải lại trang vẫn giữ đơn; thanh toán đơn này không mất đơn kia |
| F01c Giá sỉ | khách sỉ tự đổi giá sỉ | bỏ khách sỉ → về giá lẻ |
| F02 Trả hàng | trả 0,5 kg hóa đơn có giảm 10% → hoàn đúng tỉ lệ, cộng kho | trả vượt số đã mua → chặn; hóa đơn đã trả hàng không cho hủy |
| Hủy hóa đơn | hoàn kho + hoàn công nợ | |
| F03 Nhập hàng | tồn + giá vốn bình quân + nợ NCC | hủy phiếu nhập → hoàn tồn + nợ |
| Xuất hủy | trừ kho, tính vào hao hụt | số lượng lẻ (1,2 kg) |
| F04 Thu nợ | trừ nợ, ghi phiếu thu | |
| F05 Cuối ngày | doanh thu, trả hàng, thu nợ, tiền mặt thực thu khớp | |
| Nhập Excel | cập nhật theo mã, thêm hàng mới | dấu ; làm phân cách, ô có ; trong ngoặc kép, BOM UTF-8 |
| Điện thoại | mở giỏ / quay lại lưới hàng | |
| Nâng cấp dữ liệu cũ | tồn và nợ giữ nguyên sau khi chuyển sang tính từ chứng từ | hủy hóa đơn cũ sau nâng cấp vẫn đúng |
| S01–S02 Đồng bộ | máy A đưa lên, máy B tải về, không trùng hàng hóa | không gửi số tồn (tính từ chứng từ) |
| S03 Hai máy cùng bán | tồn đúng trên cả 2 máy | số hóa đơn không trùng (HDA…/HDB…) |
| S04 Sửa / xóa | giá, khách, thu nợ, xóa phiếu chi lan sang máy kia | |
| S05 Mất mạng | bán khi mất mạng, có mạng tự gửi | huy hiệu "chờ gửi" |
| S06 Phiên hết hạn | | 401 → tự làm mới phiên |
| S07 Nhân viên | khóa máy, PIN, ghi thu ngân | sai PIN, gõ thẳng #bao-cao, không thấy giá vốn, không hủy/trả hàng |

## Lỗi đã tìm thấy và sửa
| Mức | Lỗi | Trạng thái |
|---|---|---|
| S2 | Số lượng ≥ 1.000 hiển thị "1.000" trong ô nhập bị đọc thành 1 | đã sửa |
| S3 | Tổng "khách đang nợ" bị âm khi có khách trả dư | đã sửa |
| S3 | Trên điện thoại, mở giỏ hàng không có nút quay lại | đã sửa |
| S3 | Hộp thoại còn mở khi chuyển trang | đã sửa |
| S4 | Cột số trong bảng bị căn trái | đã sửa |
| S3 | Màn hình khóa trong suốt, nhìn được dữ liệu phía sau | đã sửa |
