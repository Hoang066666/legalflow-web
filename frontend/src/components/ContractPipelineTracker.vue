<script setup>
import { computed } from 'vue';
import {
  FileText, Layers, ShieldAlert, Sparkles, ClipboardCheck, ListChecks,
  CheckCircle2, Play, ArrowRight
} from 'lucide-vue-next';
import { riskLabel } from '../utils/contracts.js';

const props = defineProps({
  workspace: { type: Object, required: true },
  complianceScore: { type: Number, default: null },
  busyAction: { type: String, default: '' },
  canEditLegal: { type: Boolean, default: false },
});

const emit = defineEmits(['select-tab', 'run-step']);

const steps = computed(() => {
  const ws = props.workspace || {};
  const hasContent = Boolean(ws.contract?.content?.trim());
  const clauseCount = ws.clauses?.length || 0;
  const riskCount = ws.riskReviews?.length || 0;
  const summaryCount = ws.summaries?.length || 0;
  const hasCompliance = props.complianceScore !== null;
  const oblCount = ws.obligations?.length || 0;

  return [
    {
      id: 'content',
      stepNum: 'B1',
      title: 'Nội dung',
      icon: FileText,
      done: hasContent,
      metric: hasContent ? `${ws.contract.content.split(/\r\n|\n|\r/).length} dòng` : 'Trống',
      tab: 'content',
      action: null,
    },
    {
      id: 'clauses',
      stepNum: 'B2',
      title: 'Điều khoản',
      icon: Layers,
      done: clauseCount > 0,
      metric: clauseCount > 0 ? `${clauseCount} mục` : 'Chưa tách',
      tab: 'clauses',
      action: hasContent ? 'wf02' : null,
    },
    {
      id: 'risks',
      stepNum: 'B3',
      title: 'Rủi ro AI',
      icon: ShieldAlert,
      done: riskCount > 0,
      metric: riskCount > 0 ? riskLabel(ws.contract?.riskLevel) : 'Chưa quét',
      tab: 'risks',
      action: hasContent ? 'wf03' : null,
    },
    {
      id: 'ai_summary',
      stepNum: 'B4',
      title: 'Tóm tắt AI',
      icon: Sparkles,
      done: summaryCount > 0,
      metric: summaryCount > 0 ? `${summaryCount} bản` : 'Chưa tóm tắt',
      tab: 'ai_summary',
      action: hasContent ? 'wf05' : null,
    },
    {
      id: 'compliance',
      stepNum: 'B5',
      title: 'Tuân thủ',
      icon: ClipboardCheck,
      done: hasCompliance,
      metric: hasCompliance ? `${props.complianceScore}%` : 'Chưa chấm',
      tab: 'compliance',
      action: hasContent ? 'wf10' : null,
    },
    {
      id: 'obligations',
      stepNum: 'B6',
      title: 'Nghĩa vụ',
      icon: ListChecks,
      done: oblCount > 0,
      metric: oblCount > 0 ? `${oblCount} mốc` : 'Chưa trích xuất',
      tab: 'obligations',
      action: hasContent ? 'wf11' : null,
    },
  ];
});

const completedCount = computed(() => steps.value.filter((s) => s.done).length);
const nextStep = computed(() => steps.value.find((step) => !step.done) || null);
</script>

<template>
  <div class="pipeline-tracker-box">
    <div class="pipeline-top-bar">
      <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
        <span class="eyebrow" style="margin: 0;">TIẾN ĐỘ RÀ SOÁT</span>
        <span class="pill-tag">{{ completedCount }}/6 hoàn tất</span>
        <span v-if="!nextStep" class="pipeline-done-note">Đã rà soát đầy đủ toàn bộ quy trình</span>
      </div>
      <div v-if="nextStep" class="pipeline-next-cta">
        <span class="muted">Tiếp theo:</span>
        <b>{{ nextStep.title }}</b>
        <button
          v-if="nextStep.action && canEditLegal"
          type="button"
          class="button primary pipeline-run-btn"
          :disabled="Boolean(busyAction)"
          @click="emit('run-step', nextStep.action)"
        >
          <Play :size="12" /> {{ busyAction === nextStep.action ? 'Đang chạy...' : `Chạy ${nextStep.title}` }}
        </button>
        <button type="button" class="text-button" @click="emit('select-tab', nextStep.tab)">
          Mở tab <ArrowRight :size="13" />
        </button>
      </div>
    </div>

    <div class="pipeline-steps-row">
      <button
        v-for="st in steps"
        :key="st.id"
        type="button"
        class="pipeline-step-pill"
        :class="{ done: st.done, current: nextStep?.id === st.id }"
        :aria-current="nextStep?.id === st.id ? 'step' : undefined"
        @click="emit('select-tab', st.tab)"
      >
        <span class="pipeline-step-head">
          <CheckCircle2 v-if="st.done" :size="14" style="color: #22c55e; flex-shrink: 0;" />
          <component :is="st.icon" v-else :size="14" class="muted" style="flex-shrink: 0;" />
          <b>{{ st.title }}</b>
        </span>
        <small :class="{ 'pipeline-step-metric-done': st.done }">{{ st.metric }}</small>
      </button>
    </div>
  </div>
</template>

<style scoped>
.pipeline-tracker-box {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--color-surface-subtle, rgba(148, 163, 184, 0.05));
}

.pipeline-top-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.pipeline-done-note {
  font-size: 12px;
  font-weight: 600;
  color: #22c55e;
}

.pipeline-next-cta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12.5px;
}

.pipeline-run-btn {
  padding: 5px 11px;
  min-height: 30px;
  font-size: 12px;
}

.pipeline-steps-row {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
}

.pipeline-step-pill {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.pipeline-step-pill:hover {
  border-color: var(--color-primary);
}

.pipeline-step-pill.current {
  border-color: rgba(245, 158, 11, 0.55);
  background: rgba(245, 158, 11, 0.08);
}

.pipeline-step-pill.done {
  border-color: rgba(34, 197, 94, 0.35);
}

.pipeline-step-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
}

.pipeline-step-pill small {
  font-size: 11px;
  color: var(--color-text-muted);
}

.pipeline-step-metric-done {
  color: #34d399 !important;
  font-weight: 600;
}

@media (max-width: 1024px) {
  .pipeline-steps-row {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .pipeline-steps-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
