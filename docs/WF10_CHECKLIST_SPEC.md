# Đặc tả quy trình WF10: Kiểm tra checklist tuân thủ theo các tiêu chí đã xác định

- **Mã workflow**: WF10
- **Tên chức năng**: Kiểm tra checklist tuân thủ theo các tiêu chí đã xác định (Compliance Checklist Verification)
- **Thành viên phụ trách**: Hoàng (Thành viên 4 · Quản lý tuân thủ)
- **Thuộc nhóm**: Quản lý tuân thủ, Thời hạn & Cảnh báo (WF10, WF11, WF12)
- **File cấu hình n8n**: [`n8n/WF10_CHECKLIST_VERIFICATION.json`](../n8n/WF10_CHECKLIST_VERIFICATION.json)

---

## 1. Mục tiêu và phạm vi
- **Mục tiêu**: Tự động hóa và chuẩn hóa quy trình rà soát, đối chiếu nội dung dự thảo hợp đồng với hệ thống tiêu chuẩn pháp lý (Bộ luật Dân sự 2015, Luật Thương mại 2005, Luật Sở hữu trí tuệ, Pháp lệnh ngoại hối...) và quy chế nội bộ doanh nghiệp trước khi ký kết.
- **Phạm vi**:
  - Áp dụng cho các loại hợp đồng kinh doanh, dịch vụ, mua bán, bảo mật (NDA).
  - Đánh giá theo 6 nhóm tiêu chuẩn (12 tiêu chí C01 - C12): (1) Chủ thể & Thẩm quyền, (2) Đối tượng & Phạm vi, (3) Giá trị & Thanh toán, (4) Phạt vi phạm & Bồi thường, (5) Bảo mật & SHTT, (6) Bất khả kháng & Giải quyết tranh chấp.

---

## 2. Dữ liệu Đầu vào (Input) và Đầu ra (Output)

### 2.1. Đầu vào (Input)
1. **Dữ liệu hợp đồng (`contracts`)**:
   - `id`, `title`: Định danh và tên hợp đồng (ví dụ: `demo-1`, `demo-2`).
   - `type`: Loại hợp đồng (Dịch vụ, Mua bán, Lao động, NDA...).
   - `partner`: Thông tin pháp nhân đối tác.
   - `content`: Toàn văn nội dung hoặc các điều khoản đã được trích xuất (từ WF01/WF02).
2. **Bộ tiêu chí checklist chuẩn (C01 đến C12)**:
   - Căn cứ pháp lý tham chiếu và mức độ ưu tiên (Bắt buộc / Quan trọng).
   - Từ khóa nhận diện phục vụ rà soát tự động (Keywords).

### 2.2. Đầu ra (Output)
1. **Kết quả rà soát chi tiết (`contract_compliance_checks`)**:
   - Trạng thái từng tiêu chí: `pass` (Đạt), `warning` (Cần lưu ý/bổ sung), `fail` (Không đạt/Vi phạm).
   - Dẫn chứng điều khoản (evidence) & Căn cứ điều luật (`law_reference`).
2. **Chỉ số tuân thủ (`complianceScore`)**:
   - Điểm tuân thủ tổng hợp: 0 - 100%.
   - Kết luận tuân thủ: Tuân thủ tốt / Cần lưu ý / Có vi phạm pháp lý cần sửa.
3. **Chuyển giao cảnh báo sang WF12**:
   - Tự động phát Webhook kích hoạt **WF12: Tổng hợp cảnh báo và báo cáo** khi phát hiện vi phạm trần phạt 8% hoặc tiêu chí bắt buộc không đạt.

---

## 3. Đặc tả chi tiết 12 node n8n chuẩn hóa (12 Processing Nodes)

Quy trình n8n được thiết kế 12 bước tuần tự, tích hợp trực tiếp PostgreSQL và mô hình Gemini:

```mermaid
flowchart TD
    N01["Node 01: Webhook Trigger (wf10-compliance-check)"] --> N02["Node 02: Postgres Query (Lấy hợp đồng từ bảng contracts)"]
    N02 --> N03["Node 03: Code (Nạp bộ 12 tiêu chí checklist chuẩn)"]
    N03 --> N04["Node 04: Code (Tokenize & trích xuất từ khóa pháp lý)"]
    N04 --> N05["Node 05: LLM (Kiểm tra Chủ thể & Thẩm quyền C01-C02)"]
    N05 --> N06["Node 06: LLM (Rà soát Phạm vi & Nghiệm thu C03-C04)"]
    N06 --> N07["Node 07: Code (Kiểm tra Tiền tệ VNĐ & Thanh toán C05-C06)"]
    N07 --> N08["Node 08: Code (Đối chiếu trần phạt 8% Điều 301 LTM C07-C08)"]
    N08 --> N09["Node 09: LLM (Rà soát Bảo mật NDA & Quyền SHTT C09-C10)"]
    N09 --> N10["Node 10: LLM (Rà soát Bất khả kháng & Trọng tài C11-C12)"]
    N10 --> N11["Node 11: Code (Tính điểm Compliance Score % & Đánh giá rủi ro)"]
    N11 --> N12["Node 12: HTTP Request (Bắn cảnh báo vi phạm sang WF12 Webhook)"]
```

| Node | Tên node | Loại node | Nội dung xử lý | Đầu ra |
|:---:|:---|:---|:---|:---|
| **01** | Webhook Trigger | `n8n-nodes-base.webhook` | Lắng nghe POST từ frontend hoặc luồng điều phối MAIN (`path: wf10-compliance-check`). Nhận `contractId`. | `contractId` |
| **02** | Postgres Query | `n8n-nodes-base.postgres` | Truy vấn nội dung hợp đồng từ bảng `contracts` theo ID (`SELECT id, title, partner, type, stage, content FROM contracts WHERE id = $1`). | `contractRecord` |
| **03** | Nạp bộ tiêu chí | `n8n-nodes-base.code` | Nạp cấu hình danh mục 12 tiêu chí chuẩn pháp lý (C01 đến C12) chia làm 6 nhóm chuyên ngành. | `criteriaList` |
| **04** | Tokenize từ khóa | `n8n-nodes-base.code` | Bóc tách văn bản hợp đồng thành các token từ khóa pháp lý (`mst`, `ủy quyền`, `nghiệm thu`, `vnđ`, `phạt`, `bảo mật`, `viac`...). | `extractedSnippets` |
| **05** | LLM Thẩm quyền | `@n8n/chainLlm` | Prompt đối chiếu Điều 74, 92, 137, 138 BLDS 2015: thẩm quyền người ký và tư cách pháp nhân (C01, C02). | Đánh giá `C01`, `C02` |
| **06** | LLM Nghiệm thu | `@n8n/chainLlm` | Prompt rà soát tính rõ ràng của sản phẩm bàn giao, thời hạn phản hồi nghiệm thu theo Điều 513, 517 BLDS (C03, C04). | Đánh giá `C03`, `C04` |
| **07** | Kiểm tra Tiền tệ | `n8n-nodes-base.code` | Thuật toán xác minh đơn vị tiền tệ bắt buộc là Đồng Việt Nam (VNĐ) theo Pháp lệnh Ngoại hối và kiểm tra tiến độ thanh toán (C05, C06). | Đánh giá `C05`, `C06` |
| **08** | Đối chiếu Trần phạt | `n8n-nodes-base.code` | Bóc tách RegEx tỷ lệ phạt vi phạm; cảnh báo vi phạm nghiêm trọng nếu tỷ lệ phạt vượt trần **8%** theo Điều 301 Luật Thương mại (C07, C08). | Trạng thái `C07` (fail/pass) |
| **09** | LLM Bảo mật & SHTT | `@n8n/chainLlm` | Prompt kiểm tra thỏa thuận giữ bí mật thông tin (Điều 387 BLDS) và quyền sở hữu bản quyền mã nguồn (Luật SHTT 2005 sửa đổi 2022) (C09, C10). | Đánh giá `C09`, `C10` |
| **10** | LLM Trọng tài & Miễn trách | `@n8n/chainLlm` | Prompt kiểm tra điều khoản bất khả kháng (thời hạn 48h) và cơ chế phân xử tranh chấp (Trọng tài VIAC hoặc Tòa án) (C11, C12). | Đánh giá `C11`, `C12` |
| **11** | Tính Compliance Score | `n8n-nodes-base.code` | Thuật toán tổng hợp điểm số `(Pass * 1.0 + Warning * 0.5) / 12 * 100%`. Xác định cờ rủi ro `hasCriticalViolation`. | `complianceScore`, `statusText` |
| **12** | Bắn cảnh báo sang WF12 | `n8n-nodes-base.httpRequest` | Gửi HTTP POST sang Webhook của WF12 (`/webhook/wf12-alert-ingestion`) kèm căn cứ pháp lý và mức thiệt hại ước tính để kích hoạt báo cáo điều hành. | `alertPayloadWF12` |

---

## 4. Phương án kiểm thử (Test Plan)
1. **Kiểm thử trên n8n Editor**:
   - Mở n8n UI tại `http://localhost:5678`.
   - Import file [`n8n/WF10_CHECKLIST_VERIFICATION.json`](../n8n/WF10_CHECKLIST_VERIFICATION.json).
   - Bấm nút **"Test workflow"**: Cả 12 node chạy mượt mà từ Webhook Trigger đến Bắn cảnh báo sang WF12.
2. **Kiểm thử dữ liệu mẫu (Demo Contracts)**:
   - Chọn `demo-1` (Hợp đồng thiết kế website): Hệ thống hiển thị điểm 92%, phát hiện mức phạt 10% vượt trần 8% Điều 301 LTM.
   - Chọn `demo-2` (Hợp đồng cung cấp thiết bị): Tỷ lệ tuân thủ cao, đầy đủ giấy ủy quyền.
3. **Kiểm thử tính năng Auto-Scan trên giao diện**:
   - Tại trang "Kiểm tra tuân thủ", bấm nút "Tự động rà soát (Auto-Scan)".
   - Hệ thống quét nội dung điều khoản, bóc tách chính xác từ khóa pháp lý và hiển thị đoạn dẫn chứng.
4. **Kiểm thử tính năng tương tác chuyên viên**:
   - Chuyển đổi trạng thái tiêu chí (Đạt / Cần lưu ý / Không đạt) -> Điểm số % và màu sắc nhãn tự động tính toán tức thì theo thời gian thực.
   - Bổ sung tiêu chí tùy biến mới -> Checklist tự động mở rộng và lưu trữ bền vững trong `localStorage`.
