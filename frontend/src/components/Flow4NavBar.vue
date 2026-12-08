<script setup>
import {
  ClipboardCheck,
  CalendarClock,
  FileCheck2,
  ShieldAlert,
  ArrowRight,
  FolderOpen
} from 'lucide-vue-next';

const props = defineProps({
  active: {
    type: String,
    required: true
  },
  contractId: {
    type: String,
    default: ''
  },
  contractTitle: {
    type: String,
    default: ''
  }
});

const emit = defineEmits(['navigate', 'open-contract']);

const steps = [
  { id: 'compliance', code: 'WF10', label: 'Tuân thủ Checklist', icon: ClipboardCheck },
  { id: 'deadlines', code: 'WF11', label: 'Thời hạn & Nghĩa vụ', icon: CalendarClock },
  { id: 'declarations', code: 'WF14', label: 'Kê khai Bắt buộc', icon: FileCheck2 },
  { id: 'reports', code: 'WF12', label: 'Cảnh báo & Báo cáo', icon: ShieldAlert, hub: true }
];
</script>

<template>
  <nav class="flow4-strip panel" aria-label="Điều hướng Luồng 4">
    <div class="flow4-head">
      <div class="flow4-title-wrap">
        <span class="flow4-badge">LUỒNG 4 · HẬU KIỂM & HỘI TỤ</span>
        <span class="flow4-subtitle">
          Kết quả từ WF10, WF11, WF14 (cùng WF09) hội tụ tự động về Trung tâm Cảnh báo WF12
        </span>
      </div>

      <button
        v-if="contractId"
        type="button"
        class="button secondary flow4-workspace-btn"
        @click="emit('open-contract', contractId)"
      >
        <FolderOpen :size="14" />
        Mở Không gian Hợp đồng{{ contractTitle ? `: ${contractTitle}` : '' }}
      </button>
    </div>

    <div class="flow4-steps">
      <template v-for="(st, idx) in steps" :key="st.id">
        <button
          type="button"
          class="flow4-step-btn"
          :class="{ active: active === st.id, 'is-hub': st.hub }"
          @click="emit('navigate', st.id)"
        >
          <span class="flow4-code">{{ st.code }}</span>
          <component :is="st.icon" :size="14" />
          <span class="flow4-label">{{ st.label }}</span>
        </button>
        <ArrowRight v-if="idx < steps.length - 1" :size="14" class="flow4-arrow" />
      </template>
    </div>
  </nav>
</template>

<style scoped>
.flow4-strip {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 18px;
  border-left: 4px solid var(--color-accent-amber);
}

.flow4-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.flow4-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.flow4-badge {
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: 0.4px;
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(245, 158, 11, 0.16);
  color: #d97706;
  border: 1px solid rgba(245, 158, 11, 0.35);
}

.flow4-subtitle {
  font-size: 12px;
  color: var(--color-text-muted);
}

.flow4-workspace-btn {
  font-size: 11.5px;
  padding: 6px 12px;
  max-width: 340px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.flow4-steps {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.flow4-step-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-surface-elevated);
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.16s ease;
}

.flow4-step-btn:hover {
  border-color: var(--color-primary);
  color: var(--color-text-main);
}

.flow4-step-btn.active {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: #ffffff;
  font-weight: 600;
}

.flow4-step-btn.is-hub:not(.active) {
  border-color: rgba(245, 158, 11, 0.45);
}

.flow4-code {
  font-size: 10px;
  font-weight: 800;
  padding: 2px 5px;
  border-radius: 4px;
  background: rgba(148, 163, 184, 0.18);
  color: inherit;
}

.flow4-step-btn.active .flow4-code {
  background: rgba(255, 255, 255, 0.22);
  color: #ffffff;
}

.flow4-arrow {
  color: var(--color-text-subtle);
  flex-shrink: 0;
}

@media (max-width: 768px) {
  .flow4-arrow {
    display: none;
  }
}
</style>
