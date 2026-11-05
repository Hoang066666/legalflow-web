# Đặc tả quy trình WF08: Tóm tắt & Đối chiếu luật

- **Mã workflow**: WF08
- **Tên chức năng**: Tóm tắt & Đối chiếu luật (Legal Summary & Clause Comparative Analysis)
- **Thành viên phụ trách**: Sang (Thành viên 3 · Theo dõi pháp luật)
- **Thuộc nhóm**: Theo dõi & Đối chiếu pháp luật (WF07, WF08, WF09)
- **Nền tảng thực thi**: n8n Workflow Automation Platform kết hợp LLM Node & PostgreSQL

---

## 1. Mục tiêu và phạm vi

### 1.1. Mục tiêu
- Tự động hóa phân tích toàn văn văn bản quy phạm pháp luật được chuyển tiếp từ WF07.
- Bóc tách cấu trúc văn bản thành từng Chương, Mục, Điều khoản độc lập.
- Sử dụng mô hình ngôn ngữ lớn (LLM - Gemini / GPT-4o) để:
  - Sinh tóm tắt tổng quan quản trị (Executive Summary) ngắn gọn, súc tích dành cho ban giám đốc và chuyên viên pháp chế.
  - Tự động tìm kiếm văn bản pháp luật tiền nhiệm và tạo bảng so sánh đối chiếu: **Quy định cũ vs Quy định mới**.
  - Rút ra các nghĩa vụ tuân thủ cốt lõi và chế tài xử phạt mới.
- Cung cấp danh mục các điều khoản thay đổi trọng tâm cho WF09 (Phân tích tác động hợp đồng).

### 1.2. Phạm vi
- Áp dụng cho các văn bản pháp luật có tác động đến môi trường hoạt động doanh nghiệp, giao kết hợp đồng và xử lý dữ liệu.
- Kiểm soát ảo giác mô hình (Hallucination Control): Chỉ trích xuất và tóm tắt dựa trên đúng các điều khoản có trong văn bản được cung cấp.

---

## 2. Dữ liệu Đầu vào (Input) và Đầu ra (Output)

### 2.1. Đầu vào (Input)
```json
{
  "lawId": "law-vn-13-2023-nd-cp",
  "code": "13/2023/NĐ-CP",
  "title": "Nghị định về Bảo vệ dữ liệu cá nhân",
  "fulltextContent": "NGHỊ ĐỊNH VỀ BẢO VỆ DỮ LIỆU CÁ NHÂN...\nĐiều 1: Phạm vi điều chỉnh...\nĐiều 9: Quyền của chủ thể dữ liệu...",
  "precedingLawCode": null // Hoặc số hiệu văn bản cũ bị sửa đổi/thay thế
}
```

### 2.2. Đầu ra (Output)
```json
{
  "lawId": "law-vn-13-2023-nd-cp",
  "summary": "Quy định chi tiết quyền và nghĩa vụ của chủ thể dữ liệu, bên kiểm soát và bên xử lý dữ liệu cá nhân trong các giao dịch thương mại và dịch vụ.",
  "keyChanges": [
    {
      "clause": "Điều 9, 13",
      "oldRule": "Chưa có quy định chi tiết về mẫu chấp thuận dữ liệu trong hợp đồng thương mại thông thường.",
      "newRule": "Bắt buộc phải có sự đồng ý rõ ràng, tự nguyện của chủ thể dữ liệu trước khi thu thập, xử lý hoặc chia sẻ cho bên thứ ba.",
      "complianceNote": "Cần bổ sung điều khoản cam kết bảo mật & xử lý dữ liệu cá nhân trong hợp đồng dịch vụ công nghệ."
    },
    {
      "clause": "Điều 24",
      "oldRule": "Không bắt buộc lập hồ sơ đánh giá tác động dữ liệu.",
      "newRule": "Doanh nghiệp xử lý dữ liệu cá nhân phải lập và lưu trữ Hồ sơ đánh giá tác động xử lý dữ liệu cá nhân (DPIA).",
      "complianceNote": "Bổ sung điều khoản trách nhiệm phối hợp lập hồ sơ giữa các bên trong hợp đồng thuê ngoài."
    }
  ],
  "impactScope": ["Dịch vụ", "Dân sự", "Lao động"],
  "status": "SUMMARIZED",
  "nextWorkflowTriggered": "WF09"
}
```

---

## 3. Đặc tả chi tiết 12 bước quy trình trên n8n (12 Processing Steps)

Quy trình xử lý của WF08 được chuẩn hóa thành 12 bước tuần tự:

```mermaid
flowchart TD
    S01["Bước 1: Webhook Trigger (Nhận dữ liệu từ WF07)"] --> S02["Bước 2: Postgres - Truy vấn toàn văn & siêu dữ liệu văn bản"]
    S02 --> S03["Bước 3: Code - Bóc tách cấu trúc Chương / Mục / Điều khoản"]
    S03 --> S04["Bước 4: Postgres / Search - Tìm văn bản pháp luật tiền nhiệm (nếu có)"]
    S04 --> S05["Bước 5: Code - Ghép cặp điều khoản đối ứng (New vs Old)"]
    S05 --> S06["Bước 6: LLM Node - Tạo bản tóm tắt quản trị (Executive Summary)"]
    S06 --> S07["Bước 7: LLM Node - Phân tích & trích xuất điểm mới từng điều khoản"]
    S07 --> S08["Bước 8: Code - Chuẩn hóa mảng JSON keyChanges"]
    S08 --> S09["Bước 9: Code / Validation - Kiểm tra trích dẫn chống ảo giác (Citation Check)"]
    S09 --> S10["Bước 10: Postgres - Cập nhật tóm tắt & điều khoản vào CSDL"]
    S10 --> S11["Bước 11: HTTP Request - Gọi Webhook kích hoạt WF09 (Phân tích tác động)"]
    S11 --> S12["Bước 12: Trả kết quả tóm tắt & ghi nhận lịch sử xử lý"]
```

### Bảng chi tiết 12 bước xử lý n8n:

| Bước | Node n8n tương ứng | Nội dung xử lý | Dữ liệu đầu ra |
|:---:|:---|:---|:---|
| **01** | `Webhook Trigger` | Nhận tín hiệu kích hoạt từ WF07 (khi có văn bản mới) hoặc yêu cầu tóm tắt lại từ Backend. | `workflowContext` |
| **02** | `Postgres (Fetch Law Data)` | Đọc toàn văn nội dung (`fulltextContent`), số hiệu, cơ quan ban hành từ bảng `laws`. | `lawRecord` |
| **03** | `Code (Segment Clauses)` | Sử dụng biểu thức chính quy (Regex) bóc tách văn bản thành danh sách các điều khoản riêng lẻ (`Điều 1`, `Điều 2`...). | `clausesList[]` |
| **04** | `Postgres (Find Preceding Law)` | Tra cứu văn bản pháp luật cũ bị thay thế hoặc sửa đổi bổ sung (nếu có ghi trong điều khoản thi hành). | `precedingLawRecord` |
| **05** | `Code (Pair Clauses)` | Ghép cặp điều khoản mới và điều khoản cũ có cùng nội dung điều chỉnh để chuẩn bị so sánh đối chiếu. | `clausePairs[]` |
| **06** | `LLM Node (Executive Summary)` | Gửi prompt đến LLM để tạo tóm tắt súc tích trong 2–4 câu: mục đích ban hành, đối tượng điều chỉnh chính và ngày bắt đầu áp dụng. | `executiveSummary` |
| **07** | `LLM Node (Comparative Diff)` | Yêu cầu LLM chỉ ra các điểm mới: *Mức phạt thay đổi, nghĩa vụ mới phát sinh, quy trình bắt buộc mới, quyền lợi mới của đối tác*. | `rawDifferences[]` |
| **08** | `Code (Format Key Changes)` | Làm sạch và chuẩn hóa kết quả LLM về định dạng mảng JSON: `clause`, `oldRule`, `newRule`, `complianceNote`. | `formattedKeyChanges[]` |
| **09** | `Code (Hallucination Verification)` | Kiểm tra chuỗi: Đối chiếu số hiệu điều khoản và trích dẫn xem có thực sự tồn tại trong `fulltextContent` không; loại bỏ trích dẫn giả mạo. | `validatedKeyChanges[]` |
| **10** | `Postgres (Update Summary)` | Cập nhật các trường `summary`, `key_changes`, đổi trạng thái sang `SUMMARIZED` trong bảng `laws`. | `updatedLaw` |
| **11** | `HTTP Request (Trigger WF09)` | Gửi Webhook POST sang WF09 kèm `lawId`, danh mục lĩnh vực và các điểm mới để bắt đầu sàng lọc hợp đồng bị ảnh hưởng. | `wf09Response` |
| **12** | `Respond to Webhook` | Trả phản hồi hoàn tất về cho hệ thống điều phối, sẵn sàng hiển thị trên giao diện `LegalPage.vue`. | `finalPayload` |

---

## 4. Xử lý lỗi và ngoại lệ (Error Handling)
- **Văn bản quá dài vượt Token Limit của LLM**: Bổ nhỏ văn bản theo từng chương (Map-Reduce), gọi LLM tóm tắt từng phần rồi tổng hợp lại.
- **LLM trích xuất điều khoản không có thật**: Bước 9 tự động lọc bỏ các điều khoản không khớp với nội dung gốc, tránh gây hoang mang pháp lý cho doanh nghiệp.
- **Không tìm thấy văn bản cũ**: WF08 sẽ chuyển sang chế độ phân tích độc lập (chỉ phân tích quy định mới và nghĩa vụ tuân thủ mới phát sinh).

---

## 5. Phương án kiểm thử (Test Plan)
1. **Kiểm thử tóm tắt tổng quan**: Đưa vào văn bản Luật Đất đai 2024 -> Kiểm tra bản tóm tắt có nêu rõ mốc hiệu lực 01/08/2024 và việc bỏ khung giá đất định kỳ 5 năm hay không.
2. **Kiểm thử trích xuất điểm mới**: Kiểm tra danh sách `keyChanges` của Nghị định 13/2023/NĐ-CP có trích đúng Điều 9 (quyền của chủ thể) và Điều 24 (hồ sơ DPIA).
3. **Kiểm thử chống ảo giác**: Thử chèn một câu lệnh "bẫy" vào prompt -> Xác nhận Bước 9 chặn lại nếu điều khoản không có trong văn bản nguồn.
4. **Kiểm thử kích hoạt WF09**: Sau khi tóm tắt xong, kiểm tra WF09 nhận được đúng `lawId` và mảng `keyChanges`.

