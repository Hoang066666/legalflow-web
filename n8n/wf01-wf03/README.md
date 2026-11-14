# LegalFlow — WF01, WF02, WF03

Mỗi JSON là một workflow độc lập: ít nhất 12 bước xử lý trên luồng chính, kèm các node IF Yes/No và phản hồi HTTP. Các workflow để ở trạng thái chưa kích hoạt. Import từng file qua **⋯ → Import from File**.

- WF01 nhận JSON `{fileName,text}`: văn bản TXT đã được giải mã UTF-8. Kết quả giữ số dòng, dòng trống và khoảng trắng gốc. Giới hạn demo 1 MiB và 5.000 dòng.
- WF02 nhận output WF01, tách đầu mục dạng **Điều 1**, giữ nguyên văn và phạm vi dòng. Phần trước Điều đầu tiên nằm ở `preamble`.
- WF03 nhận output WF02, dùng `lines` làm nguồn kiểm tra và trả phát hiện có trích dẫn khớp với văn bản. Giới hạn demo 12.000 ký tự. Cần Groq API key; mặc định dùng `openai/gpt-oss-20b`. Nếu máy dùng model khác, sửa trường `model` ở node Tạo yêu cầu rà soát.

## Test lần lượt trên Ubuntu

Mở node Webhook tương ứng và bấm **Listen for test event** trước **mỗi** lệnh. Nếu Test URL hiển thị khác, dùng URL n8n hiển thị. Chạy trong cùng một terminal:

```bash
demo_dir=$(mktemp -d)
curl -fsS --max-time 30 http://127.0.0.1:5678/webhook-test/legalflow-wf01-v3 \
  -H 'Content-Type: application/json' \
  --data-binary '{"fileName":"hop-dong-mau.txt","text":"HỢP ĐỒNG DỊCH VỤ\n\nĐiều 1. Tổng giá trị hợp đồng là 10.000.000 đồng.\n\nĐiều 2. Tổng giá trị hợp đồng là 12.000.000 đồng."}' \
  -o "$demo_dir/wf01.json"
python3 -m json.tool --no-ensure-ascii "$demo_dir/wf01.json"
```

Bấm Listen ở WF02 rồi chạy:

```bash
curl -fsS --max-time 30 http://127.0.0.1:5678/webhook-test/legalflow-wf02-v3 \
  -H 'Content-Type: application/json' --data-binary @"$demo_dir/wf01.json" \
  -o "$demo_dir/wf02.json"
python3 -m json.tool --no-ensure-ascii "$demo_dir/wf02.json"
```

Bấm Listen ở WF03 rồi chạy:

```bash
curl -fsS --max-time 190 http://127.0.0.1:5678/webhook-test/legalflow-wf03-groq-v1 \
  -H 'Content-Type: application/json' --data-binary @"$demo_dir/wf02.json" \
  -o "$demo_dir/wf03.json"
python3 -m json.tool --no-ensure-ascii "$demo_dir/wf03.json"
```

WF01 dự kiến có 5 dòng, gồm 2 dòng trống. WF02 dự kiến có 2 điều, bắt đầu ở dòng 3 và 5. WF03 kỳ vọng nêu chênh lệch giá ở dòng 3 và 5, nhưng kết quả tùy model. Mở tab **Executions** hoặc output node cuối để xem.

## Nếu WF03 không gọi được GroqCloud

Trong node **Gọi GroqCloud**, chọn **Generic Credential Type → Header Auth**, tạo credential với Name là `Authorization`, Value là `Bearer <GROQ_API_KEY>` (có dấu cách sau Bearer). Lưu credential trong n8n. Không dán khóa vào JSON, Git hoặc chat. Chỉ dùng hợp đồng mẫu khi thử: nội dung sẽ được gửi đến GroqCloud.

Các webhook trong bộ này phục vụ demo local và chưa có xác thực. Không publish webhook ra Internet khi chưa cấu hình xác thực. Bản này không ghi PostgreSQL và chưa tự nối vào giao diện đang chạy: Express và PostgreSQL hiện vẫn giữ luồng lưu/mở của repo. Các lệnh test nối output từng bước để kiểm tra trước khi tích hợp.

## Nhánh Yes / No

| Workflow | Node trên luồng thành công | Tổng node | Nhánh No |
|---|---:|---:|---|
| WF01 | 19 | 20 | Trả lỗi JSON với mã HTTP 400/413/415/422. |
| WF02 | 17 | 19 | Dữ liệu sai trả 400/422; nếu không có tiêu đề Điều thì trả phần văn bản chưa phân điều và cảnh báo. |
| WF03 | 18 | 19 | Dữ liệu sai trả 400/413/422; GroqCloud lỗi hoặc không trả JSON hợp lệ trả 502. |

WF03 Groq có webhook riêng nên có thể import song song bản cũ. WF01/WF02 giữ đường dẫn `-v3`; dùng lại bản đang có hoặc thay thế, tránh publish trùng URL. Mở workflow mới để import từng file. Dùng **Fit to view** để thấy luồng chính và nhánh phụ. Đã test logic với dữ liệu mẫu và phản hồi GroqCloud giả lập; chưa chạy trên n8n thật.
