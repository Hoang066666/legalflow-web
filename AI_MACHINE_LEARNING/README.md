# LegalFlow AI Machine Learning Service (Mức 1)

Dịch vụ AI/ML độc lập chuyên biệt cho nghiệp vụ hợp đồng tiếng Việt, tích hợp Web Studio quản lý API Key riêng và tự huấn luyện lại.

## Kiến trúc 2 tầng
1. **Tầng 1 (`app/rules.py`):** Logic & toán pháp chế xác định 100% — đối chiếu tiền bằng số vs bằng chữ tiếng Việt, bắt mức phạt `> 8%` (Điều 301 Luật Thương mại), thanh toán ngoại tệ trái phép, thiếu định danh/cơ chế tranh chấp.
2. **Tầng 2 (`app/train.py`, `app/inference.py`):** 3 mô hình Machine Learning tự huấn luyện (`Word + Char TF-IDF FeatureUnion` + `Calibrated LinearSVC`):
   - `contract_classifier`: Phân loại 5 loại hợp đồng (`SERVICE`, `RENTAL`, `LABOR`, `NDA`, `SALES`).
   - `clause_risk_classifier`: Phát hiện 5 nhóm rủi ro câu/điều khoản + phân biệt điều khoản an toàn.
   - `obligation_classifier`: Phân loại nghĩa vụ (`payment`, `delivery`, `warranty`, `renewal`, `compliance`).

## Khởi chạy
1. Tạo dữ liệu & huấn luyện 3 model:
   ```powershell
   .\.venv\Scripts\python.exe -m app.train
   ```
2. Khởi chạy Web AI Studio & API Gateway (cổng `8010`):
   ```powershell
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8010
   ```
3. Mở trình duyệt vào `http://127.0.0.1:8010/` để thử nghiệm model, tạo API Key (`lf_ai_...`), xem Accuracy/F1 và nhật ký gọi API.

## Chạy kiểm thử tự động
```powershell
.\.venv\Scripts\python.exe -m pytest -v
```
