<script setup>
import { Database, Server, Cpu, Users, RefreshCw, ShieldCheck } from 'lucide-vue-next';

const props = defineProps({
  health: {
    type: Object,
    default: () => ({ db: true, api: true, n8n: true, lastPing: 'Vừa xong' })
  },
  contractCount: {
    type: Number,
    default: 0
  }
});

const emit = defineEmits(['reset', 'refresh']);
</script>

<template>
  <section class="panel settings-panel">
    <div class="section-head">
      <div>
        <span class="eyebrow">HỆ THỐNG ĐỒNG BỘ DỮ LIỆU NHÓM</span>
        <h2>Cấu hình & Môi trường vận hành</h2>
        <p class="muted">Toàn bộ dữ liệu được lưu trữ tập trung trên PostgreSQL và đồng bộ thời gian thực cho tất cả thành viên.</p>
      </div>
      <button class="button secondary" @click="emit('refresh')">
        <RefreshCw :size="16" /> Kiểm tra kết nối
      </button>
    </div>

    <div style="display: flex; flex-direction: column; gap: 14px; margin: 20px 0;">
      <div class="setting-row" style="display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; background: rgba(255,255,255,0.03); border: 1px solid var(--border-color); border-radius: 8px;">
        <span style="display: flex; align-items: center; gap: 10px;">
          <Database :size="18" style="color: #38bdf8;" />
          <span>Cơ sở dữ liệu trung tâm (PostgreSQL 16)</span>
        </span>
        <span :class="['badge', health.db ? 'success' : 'danger']">
          {{ health.db ? 'Đã kết nối (Port 5432)' : 'Mất kết nối' }}
        </span>
      </div>

      <div class="setting-row" style="display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; background: rgba(255,255,255,0.03); border: 1px solid var(--border-color); border-radius: 8px;">
        <span style="display: flex; align-items: center; gap: 10px;">
          <Server :size="18" style="color: #34d399;" />
          <span>Backend REST API (Node.js Express)</span>
        </span>
        <span :class="['badge', health.api ? 'success' : 'danger']">
          {{ health.api ? 'Trực tuyến (Port 3001)' : 'Mất kết nối' }}
        </span>
      </div>

      <div class="setting-row" style="display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; background: rgba(255,255,255,0.03); border: 1px solid var(--border-color); border-radius: 8px;">
        <span style="display: flex; align-items: center; gap: 10px;">
          <Cpu :size="18" style="color: #f59e0b;" />
          <span>n8n Workflow Automation Engine</span>
        </span>
        <span :class="['badge', health.n8n ? 'success' : 'danger']">
          {{ health.n8n ? 'Trực tuyến (12 Workflows)' : 'Mất kết nối' }}
        </span>
      </div>

      <div class="setting-row" style="display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; background: rgba(255,255,255,0.03); border: 1px solid var(--border-color); border-radius: 8px;">
        <span style="display: flex; align-items: center; gap: 10px;">
          <Users :size="18" style="color: #a78bfa;" />
          <span>Chế độ cộng tác nhóm</span>
        </span>
        <span class="badge success">Đồng bộ hai chiều thời gian thực (4s Polling)</span>
      </div>

      <div class="setting-row" style="display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; background: rgba(255,255,255,0.03); border: 1px solid var(--border-color); border-radius: 8px;">
        <span style="display: flex; align-items: center; gap: 10px;">
          <ShieldCheck :size="18" style="color: #10b981;" />
          <span>Số hợp đồng đồng bộ trong Database nhóm</span>
        </span>
        <b>{{ contractCount }} hợp đồng</b>
      </div>
    </div>

    <div style="border-top: 1px solid var(--border-color); padding-top: 20px; display: flex; justify-content: space-between; align-items: center;">
      <p class="muted" style="margin: 0; font-size: 13px;">Khi bất kỳ thành viên nào tạo, chỉnh sửa hoặc xóa hợp đồng/nghĩa vụ/cảnh báo, toàn bộ nhóm sẽ thấy thay đổi tự động.</p>
      <button class="button secondary" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.3);" @click="emit('reset')">
        Khôi phục demo ban đầu
      </button>
    </div>
  </section>
</template>
