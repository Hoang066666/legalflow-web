#!/bin/bash
# ==========================================================
# 🚀 LegalFlow: Tự động tạo Link Web công khai cho Giao diện
# ==========================================================
set -e

cd "$(dirname "$0")"

echo "=========================================================="
echo "🌐 ĐANG KHỞI TẠO ĐƯỜNG HẦM CÔNG KHAI CHO GIAO DIỆN LEGALFLOW..."
echo "=========================================================="

# Kiểm tra xem Vite dev có đang chạy ở cổng 5173 không
if ! curl -s http://127.0.0.1:5173 > /dev/null; then
    echo "⚠️  Frontend (cổng 5173) chưa chạy!"
    echo "👉 Hãy mở 1 terminal và chạy: cd frontend && npm run dev"
    exit 1
fi

# Tắt tunnel cũ của frontend nếu có
pkill -f "cloudflared tunnel --url http://localhost:5173" 2>/dev/null || true
sleep 1
rm -f /tmp/legalflow_frontend.log

# Khởi chạy Cloudflare Tunnel ngầm
setsid cloudflared tunnel --url http://localhost:5173 </dev/null > /tmp/legalflow_frontend.log 2>&1 &

echo "⏳ Đang kết nối Cloudflare để cấp link website mới..."
NEW_URL=""
for i in {1..20}; do
    sleep 1
    NEW_URL=$(grep -oE 'https://[a-zA-Z0-9-]+\.trycloudflare\.com' /tmp/legalflow_frontend.log 2>/dev/null | grep -v 'api.trycloudflare.com' | head -n 1 || true)
    if [ -n "$NEW_URL" ]; then
        break
    fi
done

if [ -z "$NEW_URL" ]; then
    echo "❌ Chưa lấy được link Cloudflare. Kiểm tra log tại /tmp/legalflow_frontend.log"
    exit 1
fi

echo "=========================================================="
echo "🎉 LINK WEBSITE CÔNG KHAI CHO GIAO DIỆN LEGALFLOW LÀ:"
echo ""
echo "👉 $NEW_URL"
echo ""
echo "✅ Bất kỳ ai ở bất cứ đâu đều có thể bấm vào link trên để truy cập!"
echo "✅ Giao diện, Backend API và n8n đã được kết nối tự động."
echo "=========================================================="
