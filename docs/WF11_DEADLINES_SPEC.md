# Đặc tả quy trình WF11: Theo dõi thời hạn hợp đồng và nghĩa vụ

- **Mã workflow**: WF11
- **Tên chức năng**: Theo dõi thời hạn hợp đồng và nghĩa vụ (Contract Deadlines and Obligations Tracking)
- **Thành viên phụ trách**: Hoàng (Thành viên 4 · Quản lý tuân thủ & Thời hạn)
- **Thuộc nhóm**: Quản lý tuân thủ & Giám sát hợp đồng (WF10, WF11, WF12)

---

## 1. Mục tiêu và phạm vi
- **Mục tiêu**: Tự động hóa việc bóc tách, giám sát và cảnh báo các mốc thời gian trọng yếu trong vòng đời hợp đồng; theo dõi tiến độ thực hiện nghĩa vụ song phương (thanh toán, bàn giao, nghiệm thu, bảo hành, gia hạn hợp đồng) nhằm ngăn chặn rủi ro vi phạm hợp đồng và phát sinh phạt vi phạm theo Điều 301 Luật Thương mại (đã được rà soát tại WF10).
- **Phạm vi**:
  - Quản lý các mốc thời hạn tuyệt đối (ngày cố định) và mốc thời hạn tương đối (ví dụ: *trong vòng 15 ngày kể từ ngày ký*).
  - Phân loại 5 nhóm nghĩa vụ: (1) Thanh toán tài chính, (2) Bàn giao & Nghiệm thu, (3) Gia hạn & Chấm dứt, (4) Bảo hành & Bảo trì, (5) Báo cáo & Tuân thủ định kỳ.
  - Phân định rõ trách nhiệm thực hiện giữa bên mình (nội bộ) và đối tác.

---

## 2. Dữ liệu Đầu vào (Input) và Đầu ra (Output)

### 2.1. Đầu vào (Input)
1. **Dữ liệu hợp đồng (`contract`)**:
   - `id`, `title`, `partner`: Định danh, tiêu đề và đối tác.
   - `start`, `end`: Ngày bắt đầu và ngày kết thúc hiệu lực hợp đồng.
   - `content`: Toàn văn nội dung các điều khoản hoặc dữ liệu đã bóc tách từ WF01/WF02.
2. **Cấu hình ngưỡng cảnh báo (`alertThresholds`)**:
   - Mức khẩn cấp: Quá hạn (< 0 ngày), Đến hạn hôm nay (0 ngày), Sắp đến hạn ($\le 7$ ngày), Trong hạn ($\le 30$ ngày).
3. **Ngày tham chiếu hiện tại (`todayVN`)**:
   - Ngày theo múi giờ Việt Nam (UTC+7).

### 2.2. Đầu ra (Output)
1. **Danh mục mốc nghĩa vụ (`obligations`)**:
   - `id`, `type`: Mã và phân loại nghĩa vụ.
   - `dueDate`, `daysRemaining`: Hạn chót và số ngày còn lại.
   - `urgency`: Trạng thái khẩn (`overdue`, `due_today`, `due_soon`, `upcoming`, `completed`).
   - `responsibleParty`: Bên thực hiện (`internal` - Bên mình, `partner` - Đối tác).
   - `clauseRef`: Điều khoản hợp đồng làm căn cứ.
   - `amount`: Giá trị thanh toán (nếu có).
2. **Chỉ số KPI thời hạn (`deadlineKPIs`)**:
   - Số mốc quá hạn, số mốc sắp đến hạn trong 7 ngày, tỷ lệ hoàn thành nghĩa vụ.
3. **Lịch nhắc hạn hợp đồng (Schedule Report / ICS Export)**:
   - Danh sách nghĩa vụ sắp xếp theo thứ tự thời gian phục vụ nhắc việc và làm đầu vào cho WF12 (Tổng hợp cảnh báo & báo cáo).

---

## 3. Đặc tả chi tiết 12 bước quy trình (12 Processing Steps)

Quy trình xử lý của WF11 được chuẩn hóa thành 12 bước tuần tự:

```mermaid
flowchart TD
    S01["Bước 1: Tiếp nhận hợp đồng & ngày hiệu lực"] --> S02["Bước 2: Bóc tách câu chứa mốc thời gian & nghĩa vụ"]
    S02 --> S03["Bước 3: Phân loại loại hình nghĩa vụ"]
    S03 --> S04["Bước 4: Xác định bên chịu trách nhiệm thực hiện"]
    S04 --> S05["Bước 5: Chuẩn hóa ngày đến hạn tuyệt đối"]
    S05 --> S06["Bước 6: Gắn liên kết điều khoản căn cứ & giá trị tiền"]
    S06 --> S07["Bước 7: Đối chiếu ngày thực tế giờ Việt Nam"]
    S07 --> S08["Bước 8: Tính toán số ngày còn lại & mức khẩn cấp"]
    S08 --> S09["Bước 9: Đánh giá rủi ro vi phạm theo trần WF10"]
    S09 --> S10["Bước 10: Xử lý cập nhật trạng thái & gia hạn"]
    S10 --> S11["Bước 11: Tổng hợp dòng thời gian & KPI nghĩa vụ"]
    S11 --> S12["Bước 12: Xuất lịch nhắc hạn & chuyển giao dữ liệu WF12"]
```

| Bước | Tên bước | Nội dung xử lý | Đầu ra bước |
|:---:|:---|:---|:---|
| **01** | Tiếp nhận hợp đồng | Nhận dữ liệu hợp đồng từ luồng điều phối chung (MAIN) hoặc kho lưu trữ hợp đồng. Đọc `start` và `end`. | `contractHeader` |
| **02** | Bóc tách mốc thời gian | Sử dụng biểu thức quy tắc (RegEx / NLP) quét tìm các cụm từ chỉ thời hạn ("trước ngày", "kể từ ngày", "đợt 1", "đợt 2", "hàng tháng", "nghiệm thu"). | `rawDateSnippets` |
| **03** | Phân loại nghĩa vụ | Phân loại mốc vào 1 trong 5 nhóm: Thanh toán, Bàn giao/Nghiệm thu, Gia hạn/Chấm dứt, Bảo hành, Tuân thủ. | `obligationType` |
| **04** | Phân định trách nhiệm | Xác định chủ thể thực hiện: Bên mình (`internal` - Bên mua/thuê) hay Bên đối tác (`partner` - Bên cung cấp/bán). | `responsibleParty` |
| **05** | Chuẩn hóa ngày đến hạn | Quy đổi các mốc tương đối (ví dụ: "sau 10 ngày kể từ ngày ký") thành ngày tuyệt đối theo định dạng chuẩn ISO `YYYY-MM-DD`. | `standardDueDate` |
| **06** | Trích xuất giá trị & điều khoản | Bóc tách số tiền thanh toán (VNĐ, %) và số hiệu điều khoản hợp đồng quy định nghĩa vụ. | `amount`, `clauseRef` |
| **07** | Nhận diện ngày hiện hành | Lấy mốc thời gian hiện tại theo giờ chuẩn Việt Nam (UTC+7) thông qua tiện ích `todayVN()`. | `currentDateVN` |
| **08** | Tính toán số ngày & độ khẩn | Tính toán: `daysRemaining = dueDate - currentDateVN`. Gán nhãn: Quá hạn (`<0`), Đến hạn hôm nay (`0`), Sắp đến hạn (`1-7`), Trong hạn (`>7`). | `urgencyLevel`, `daysDiff` |
| **09** | Đánh giá rủi ro vi phạm | Kết nối với quy định tại WF10: nếu quá hạn nghĩa vụ thanh toán hoặc bàn giao, tính toán nguy cơ kích hoạt điều khoản phạt vi phạm 8%. | `penaltyRiskAssessment` |
| **10** | Xử lý cập nhật & gia hạn | Cho phép chuyên viên pháp chế/quản lý đánh dấu "Đã hoàn thành" hoặc gia hạn thêm ngày (Reschedule +7 ngày, +15 ngày) khi có phụ lục gia hạn. | `updatedObligationRecord` |
| **11** | Tổng hợp dòng thời gian & KPI | Nhóm các mốc theo độ khẩn, tính tổng số mốc quá hạn, sắp đến hạn và đã hoàn tất trong toàn hệ thống. | `deadlineDashboardStats` |
| **12** | Xuất lịch trình & gửi WF12 | Xuất danh sách nhắc việc (Calendar export) và chuyển giao các cảnh báo quá hạn cho **WF12: Tổng hợp cảnh báo & báo cáo**. | `deadlinesScheduleExport` |

---

## 4. Phương án kiểm thử (Test Plan)
1. **Kiểm thử tính toán ngày (Date Calculation)**:
   - Với ngày hiện tại (2026-11-05):
     - Mốc `2026-11-04`: Hệ thống phải hiển thị chính xác **"Quá hạn 1 ngày"** với màu đỏ.
     - Mốc `2026-11-08`: Hiển thị chính xác **"Đến hạn sau 3 ngày"** với màu vàng cam.
     - Mốc `2026-12-15`: Hiển thị **"Còn 40 ngày"** với màu trung tính.
2. **Kiểm thử tương tác người dùng**:
   - Bấm vào nút hoàn thành $\rightarrow$ Mốc chuyển sang trạng thái "Đã hoàn thành", chữ bị gạch ngang, chỉ số KPI cập nhật tức thì.
   - Bấm nút "+7 ngày" gia hạn $\rightarrow$ Ngày deadline tự động tịnh tiến 7 ngày và ghi vết vào phần ghi chú.
3. **Kiểm thử bóc tách tự động (Auto-Extract)**:
   - Bấm nút "Bóc tách mốc hạn tự động" $\rightarrow$ Quét nội dung các hợp đồng demo và tự động sinh ra các mốc nghĩa vụ mới kèm số tiền và căn cứ điều khoản.
4. **Kiểm thử lưu trữ bền vững**:
   - Thêm mốc mới hoặc đánh dấu xong $\rightarrow$ Nhấn `F5` tải lại trang $\rightarrow$ Dữ liệu vẫn được duy trì qua `localStorage`.
