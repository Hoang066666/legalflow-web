# Đặc tả quy trình WF12: Tổng hợp cảnh báo và báo cáo

- **Mã workflow**: WF12
- **Tên chức năng**: Tổng hợp cảnh báo và báo cáo (Alerts Consolidation & Executive Risk Reporting)
- **Thành viên phụ trách**: Hoàng (Thành viên 4 · Quản lý tuân thủ, Thời hạn & Cảnh báo)
- **Thuộc nhóm**: Quản lý tuân thủ & Giám sát hợp đồng (WF10, WF11, WF12)
- **Nền tảng thực thi**: n8n Workflow Automation Platform kết hợp PostgreSQL, LLM Node & Vue 3 Frontend

---

## 1. Mục tiêu và phạm vi

### 1.1. Mục tiêu
- Đóng vai trò là đầu mối tổng hợp (synthesis engine) toàn diện các cảnh báo rủi ro từ các mô-đun rà soát thành phần trong hệ thống LegalFlow:
  1. Rủi ro vi phạm checklist và điều khoản pháp luật từ **WF10 (Kiểm tra checklist tuân thủ)**.
  2. Rủi ro quá hạn thanh toán, trễ bàn giao và kỳ gia hạn tự động từ **WF11 (Theo dõi thời hạn & nghĩa vụ)**.
  3. Cảnh báo biến động văn bản quy phạm pháp luật tác động từ **WF09 (Phân tích tác động luật)**.
  4. Rủi ro điều khoản bất lợi từ **WF03 (Rà soát rủi ro hợp đồng)**.
- Quản trị Trung tâm Cảnh báo tập trung (Central Alert Hub) theo 3 cấp độ nghiêm trọng: **Khẩn cấp (Critical)**, **Cảnh báo (Warning)**, **Nhắc nhở (Info)**.
- Tự động biên soạn Báo cáo điều hành pháp chế (Executive Dossier) phục vụ Ban Giám đốc và Hội đồng Quản trị với điểm số sức khỏe danh mục (Portfolio Health Scorecard) và Kế hoạch hành động 30 ngày.

### 1.2. Phạm vi
- Quét và tổng hợp trên toàn bộ danh mục hợp đồng đang có hiệu lực thi hành hoặc đang trong giai đoạn soạn thảo/ký kết.
- Tự động liên kết rủi ro pháp lý với số tiền thiệt hại tài chính ước tính (tiền phạt vi phạm trần 8%, lãi chậm trả, chi phí tự động gia hạn ngoài ý muốn).
- Cung cấp giao diện tương tác vòng đời cảnh báo (*Mới phát hiện $\rightarrow$ Đang xử lý $\rightarrow$ Đã khắc phục*) và chế độ in ấn báo cáo chuẩn văn bản hành chính doanh nghiệp.

---

## 2. Dữ liệu Đầu vào (Input) và Đầu ra (Output)

### 2.1. Đầu vào (Input)
```json
{
  "triggerMode": "AUTOMATIC_INGESTION", // "AUTOMATIC_INGESTION" | "MANUAL_GENERATE" | "SCHEDULE_CRON"
  "incomingAlert": {
    "source": "deadline", // "compliance" | "deadline" | "law_change" | "contract_risk"
    "contractId": "HD-2026-002",
    "contractTitle": "Hợp đồng dịch vụ bảo trì hạ tầng mạng",
    "partner": "Công ty TNHH Giải pháp Mạng VN",
    "title": "Quá hạn thanh toán phí dịch vụ Tháng 11/2026",
    "rawDetails": "Mốc thanh toán 25.000.000 VNĐ đã quá hạn 3 ngày tính đến 07/11/2026. Chưa có ủy nhiệm chi.",
    "clauseRef": "Điều 3 — Điều khoản thanh toán"
  }
}
```

### 2.2. Đầu ra (Output)
```json
{
  "reportId": "REP-2026-11-08-01",
  "generatedAt": "2026-11-08T01:45:00Z",
  "auditor": "Hoàng (Thành viên 4 · Quản lý tuân thủ & Thời hạn)",
  "portfolioHealthScore": 82,
  "portfolioHealthStatus": "Cần chú ý theo dõi & rà soát",
  "totalAlertsCount": 5,
  "summaryStats": {
    "criticalCount": 2,
    "warningCount": 2,
    "infoCount": 1,
    "resolvedCount": 1
  },
  "topRiskContracts": [
    {
      "alertId": "ALT-001",
      "contractId": "HD-2026-001",
      "contractTitle": "Hợp đồng phát triển phần mềm quản lý kho",
      "partner": "Công ty Cổ phần Công nghệ Alpha",
      "severity": "critical",
      "title": "Mức phạt vi phạm 10% vượt quá trần luật định 8%",
      "financialRisk": "48.000.000 VNĐ (Phần phạt 2% bị vô hiệu)",
      "legalBasis": "Điều 301 Luật Thương mại 2005",
      "recommendation": "Ký Phụ lục sửa đổi mức phạt vi phạm về 8% giá trị phần nghĩa vụ bị vi phạm.",
      "assignedTo": "Hoàng (Phòng Pháp chế)",
      "status": "new"
    },
    {
      "alertId": "ALT-002",
      "contractId": "HD-2026-002",
      "contractTitle": "Hợp đồng dịch vụ bảo trì hạ tầng mạng",
      "partner": "Công ty TNHH Giải pháp Mạng VN",
      "severity": "critical",
      "title": "Quá hạn thanh toán phí dịch vụ Tháng 11/2026",
      "financialRisk": "25.000.000 VNĐ gốc + Lãi chậm trả",
      "legalBasis": "Điều 306 Luật Thương mại 2005",
      "recommendation": "Đôn đốc Phòng Kế toán đối soát hóa đơn điện tử và chuyển khoản ngay trong ngày.",
      "assignedTo": "Phòng Kế toán & Hoàng (Pháp chế)",
      "status": "in_progress"
    }
  ],
  "actionPlan30Days": [
    "1. Đàm phán ký phụ lục sửa đổi điều khoản phạt 8% với đối tác Alpha trước 15/11/2026.",
    "2. Giải ngân dứt điểm khoản phí dịch vụ 25.000.000 VNĐ cho Công ty Mạng VN.",
    "3. Hoàn tất đánh giá chất lượng dịch vụ bảo trì trước 20/11 để kịp gửi văn bản từ chối tự động gia hạn trước hạn 01/12/2026."
  ]
}
```

---

## 3. Đặc tả chi tiết 12 bước quy trình trên n8n (12 Processing Steps)

Quy trình xử lý của WF12 được chuẩn hóa thành 12 bước tuần tự trên nền tảng n8n:

```mermaid
flowchart TD
    S01["Bước 1: Webhook / Schedule Trigger (Tiếp nhận sự kiện từ WF10, WF11, WF09)"] --> S02["Bước 2: Postgres - Truy vấn danh sách hợp đồng & sự kiện vi phạm"]
    S02 --> S03["Bước 3: Code - Chuẩn hóa bản ghi cảnh báo & gán mã định danh ALT-ID"]
    S03 --> S04["Bước 4: Code / IF - Phân loại 3 cấp độ nghiêm trọng (Critical / Warning / Info)"]
    S04 --> S05["Bước 5: Code - Định lượng rủi ro tài chính (Tiền phạt 8%, Lãi chậm trả)"]
    S05 --> S06["Bước 6: LLM Node - Đối chiếu căn cứ pháp lý & tiền lệ án lệ áp dụng"]
    S06 --> S07["Bước 7: LLM Node - Tự động đề xuất giải pháp khắc phục thực tế"]
    S07 --> S08["Bước 8: Code - Phân công trách nhiệm xử lý theo phòng ban"]
    S08 --> S09["Bước 9: Code - Tính toán chỉ số sức khỏe danh mục (Portfolio Health Score)"]
    S09 --> S10["Bước 10: Postgres - Lưu & cập nhật trạng thái vào contract_alerts"]
    S10 --> S11["Bước 11: LLM Node - Tổng hợp nội dung Báo cáo điều hành Executive Dossier"]
    S11 --> S12["Bước 12: Respond to Webhook / Export - Xuất bản báo cáo & cập nhật ReportsPage"]
```

### Bảng chi tiết 12 bước xử lý n8n:

| Bước | Node n8n tương ứng | Nội dung xử lý | Dữ liệu đầu ra |
|:---:|:---|:---|:---|
| **01** | `Webhook / Schedule Trigger` | Tiếp nhận gói tin cảnh báo bắn sang từ WF10, WF11, WF09 hoặc chạy tự động vào 08:00 AM mỗi ngày để tổng hợp dữ liệu toàn hệ thống. | `incomingTriggerContext` |
| **02** | `Postgres (Query Risk Data)` | Truy vấn các vi phạm checklist (`status = fail/warning` từ WF10), các mốc hạn quá hạn (`daysRemaining < 0` từ WF11) và các văn bản luật mới tác động từ WF09. | `rawRiskRecords[]` |
| **03** | `Code (Normalize Alert Entity)` | Chuẩn hóa cấu trúc bản ghi thành thực thể Cảnh báo chuẩn: sinh mã định danh duy nhất (`ALT-xxx`), gán nguồn gốc phát hiện (`source: compliance, deadline, law_change, contract_risk`). | `normalizedAlerts[]` |
| **04** | `Code / IF (Severity Triage)` | Phân loại cấp độ nghiêm trọng: **Critical** (vi phạm điều cấm pháp luật, trần phạt 8%, quá hạn thanh toán), **Warning** (sắp đến hạn $\le 7$ ngày, thiếu điều khoản phụ), **Info** (nhắc nhở định kỳ). | `triagedAlerts[]` |
| **05** | `Code (Quantify Financial Risk)` | Tính toán số tiền thiệt hại tài chính ước tính: tính số tiền phạt vi phạm hợp đồng (8%), tính lãi phạt chậm trả theo lãi suất nợ quá hạn (Điều 306 LTM), tính giá trị hợp đồng tự động gia hạn. | `quantifiedAlerts[]` |
| **06** | `LLM Node (Legal Grounding)` | Đối chiếu điều khoản vi phạm với các văn bản quy phạm pháp luật (BLDS 2015, LTM 2005, Luật SHTT 2022) và tiền lệ án lệ của Tòa án để làm căn cứ pháp lý vững chắc. | `groundedAlerts[]` |
| **07** | `LLM Node (Generate Action Guidance)`| Sinh giải pháp khắc phục có tính khả thi cao: Soạn phụ lục hợp đồng điều chỉnh điều khoản, gửi văn bản thông báo cho đối tác, thúc đẩy thanh toán hoặc thu hồi tài sản dữ liệu. | `actionableAlerts[]` |
| **08** | `Code (Assign Responsibility)` | Phân bổ trách nhiệm theo phòng ban nội bộ: Phòng Pháp chế (rà soát điều khoản), Phòng Kế toán (giải ngân thanh toán), Ban Mua sắm (đàm phán tái ký), Khối Công nghệ (nghiệm thu UAT). | `assignedAlerts[]` |
| **09** | `Code (Compute Portfolio Health)` | Tính điểm số an toàn danh mục: `HealthScore = 100 - (Critical * 15 + Warning * 5)`. Xác định trạng thái sức khỏe pháp lý của toàn doanh nghiệp (An toàn cao / Cần lưu ý / Rủi ro cao). | `portfolioHealthScorecard` |
| **10** | `Postgres (Upsert Alerts)` | Lưu trữ các bản ghi cảnh báo mới và cập nhật trạng thái vòng đời (*Mới phát hiện $\rightarrow$ Đang xử lý $\rightarrow$ Đã khắc phục*) vào bảng `contract_alerts`. | `savedAlertRecords[]` |
| **11** | `LLM Node (Synthesize Dossier)` | Biên soạn nội dung Báo cáo điều hành pháp chế (Executive Dossier) chuẩn thể thức văn bản hành chính: Phần I (Chỉ số sức khỏe), Phần II (Điểm nóng rủi ro), Phần III (Kế hoạch hành động 30 ngày). | `dossierDocumentContent` |
| **12** | `Respond to Webhook / Export` | Trả kết quả về giao diện `ReportsPage.vue` để cập nhật bảng điều khiển thời gian thực, đồng thời hỗ trợ in ấn báo cáo (Print View) và xuất dữ liệu (.CSV / PDF). | `finalReportPayload` |

---

## 4. Xử lý lỗi và ngoại lệ (Error Handling)
- **Cảnh báo trùng lặp từ nhiều luồng (Deduplication)**: Nếu cùng một hợp đồng vừa bị phát hiện vi phạm ở WF10 vừa có cảnh báo ở WF11, hệ thống tự động gộp (merge) thành một sự vụ duy nhất để tránh gây nhiễu cho ban lãnh đạo.
- **Không xác định được giá trị tài chính**: Với các vi phạm về thể thức hoặc thẩm quyền ký kết không có số tiền cụ thể, hệ thống ghi nhận rủi ro dưới dạng định tính: *"Nguy cơ vô hiệu toàn bộ hoặc một phần hợp đồng"*.
- **Toàn bộ danh mục an toàn (Zero Alerts)**: Nếu không có cảnh báo nào trong kỳ báo cáo, hệ thống tự động sinh báo cáo xác nhận danh mục đạt chuẩn an toàn 100% và chỉ đưa ra các khuyến nghị bảo dưỡng định kỳ.
- **Lỗi kết nối khi gửi thông báo**: Tự động lưu cảnh báo vào hàng đợi (queue) CSDL và gửi lại khi dịch vụ phục hồi.

---

## 5. Phương án kiểm thử (Test Plan)

### 5.1. Kiểm thử liên thông tự động gom cảnh báo (Auto-Aggregation Engine)
- Bấm nút "Tự động tổng hợp cảnh báo" $\rightarrow$ Xác nhận hệ thống quét chính xác các mốc quá hạn từ WF11 (khoản bảo trì 25.000.000 VNĐ) và các vi phạm từ WF10 (mức phạt 10% vượt trần 8%) để hiển thị trên bảng cảnh báo.

### 5.2. Kiểm thử tính toán điểm số sức khỏe (Health Scorecard)
- Với 2 cảnh báo Khẩn cấp (Critical) và 2 cảnh báo Warning:
  - Điểm mong đợi: `100 - (2 * 15 + 2 * 5) = 60 / 100` $\rightarrow$ Trạng thái: **"Rủi ro cao — Cần hành động khẩn cấp"** (Màu đỏ).
  - Khi người dùng bấm "Đã khắc phục" 1 cảnh báo Critical $\rightarrow$ Điểm số tự động tăng lên `75 / 100` (Màu vàng cam).

### 5.3. Kiểm thử văn bản Báo cáo điều hành pháp chế (Executive Dossier)
- Chuyển sang tab Báo cáo $\rightarrow$ Xác nhận văn bản hiển thị chuẩn thể thức hành chính doanh nghiệp: Quốc hiệu, số hiệu công văn, bảng tổng hợp rủi ro, và 4 đề xuất kế hoạch hành động trong 30 ngày.

### 5.4. Kiểm thử In ấn và Xuất bản (Print & Export Test)
- Bấm nút "In báo cáo / Xuất PDF" $\rightarrow$ Kiểm tra giao diện xem trước in ấn: Tự động ẩn thanh menu bên trái, ẩn các nút điều khiển, chỉ giữ lại văn bản báo cáo sạch đẹp.
