<script setup>
import { computed } from 'vue';
import {
  FileText, Layers, ShieldAlert, Sparkles, ClipboardCheck, ListChecks,
  CheckCircle2, Play, ArrowRight
} from 'lucide-vue-next';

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
      wf: 'WF01',
      title: 'Nội dung',
      icon: FileText,
      done: hasContent,
      metric: hasContent ? `${ws.contract.content.split(/\r\n|\n|\r/).length} dòng` : 'Trống',
      tab: 'content',
      action: null,
    },
    {
      id: 'clauses',
      wf: 'WF02',
      title: 'Điều khoản',
      icon: Layers,
      done: clauseCount > 0,
      metric: clauseCount > 0 ? `${clauseCount} điều khoản` : 'Chưa bóc',
      tab: 'clauses',
      action: hasContent ? 'wf02' : null,
    },
    {
      id: 'risks',
      wf: 'WF03',
      title: 'Rủi ro AI',
      icon: ShieldAlert,
      done: riskCount > 0,
      metric: riskCount > 0 ? `${ws.contract?.riskLevel || 'LOW'}` : 'Chưa quét',
      tab: 'risks',
      action: hasContent ? 'wf03' : null,
    },
    {
      id: 'ai_summary',
      wf: 'WF05',
      title: 'Tóm tắt AI',
      icon: Sparkles,
      done: summaryCount > 0,
      metric: summaryCount > 0 ? `${summaryCount} bản tóm tắt` : 'Chưa tóm tắt',
      tab: 'ai_summary',
      action: hasContent ? 'wf05' : null,
    },
    {
      id: 'compliance',
      wf: 'WF10',
      title: 'Tuân thủ',
      icon: ClipboardCheck,
      done: hasCompliance,
      metric: hasCompliance ? `${props.complianceScore}%` : 'Chưa chấm',
      tab: 'compliance',
      action: hasContent ? 'wf10' : null,
    },
    {
      id: 'obligations',
      wf: 'WF11',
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
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; flex-wrap: wrap; gap: 8px;">
      <div style="display: flex; align-items: center; gap: 8px;">
        <span class="eyebrow" style="margin: 0;">TIẾN ĐỘ VÒNG ĐỜI HỢP ĐỒNG</span>
        <span class="pill-tag">{{ completedCount }}/6 phân hệ có dữ liệu</span>
      </div>
      <small class="muted">Tiến độ dựa trên dữ liệu đã lưu; không đồng nghĩa workflow đã chạy thành công.</small>
    </div>
    <div v-if="nextStep" class="pipeline-next-step">
      <span>Bước nên làm tiếp</span>
      <b>{{ nextStep.wf }} · {{ nextStep.title }}</b>
      <button class="text-button" @click="emit('select-tab', nextStep.tab)">Mở bước này <ArrowRight :size="13" /></button>
    </div>

    <div class="pipeline-steps-row">
      <article
        v-for="(st, idx) in steps"
        :key="st.id"
        class="pipeline-step-card"
        :class="{ done: st.done, current: nextStep?.id === st.id }"
      >
        <button
          type="button"
          class="pipeline-step-open"
          :aria-current="nextStep?.id === st.id ? 'step' : undefined"
          @click="emit('select-tab', st.tab)"
        >
          <span class="pipeline-step-topline">
            <span class="eyebrow" style="font-size: 10.5px;">{{ st.wf }}</span>
            <CheckCircle2 v-if="st.done" :size="14" style="color: #16a34a;" />
            <component :is="st.icon" v-else :size="14" class="muted" />
          </span>
          <b class="pipeline-step-title">{{ st.title }}</b>
          <small :class="{ 'pipeline-step-metric-done': st.done }">{{ st.metric }}</small>
        </button>

        <button
          v-if="!st.done && st.action && canEditLegal"
          type="button"
          class="button secondary"
          style="margin-top: 6px; padding: 3px 8px; font-size: 11px; width: 100%; justify-content: center;"
          :disabled="Boolean(busyAction)"
          @click.stop="emit('run-step', st.action)"
        >
          <Play :size="11" /> {{ busyAction === st.action ? 'Đang chạy...' : 'Chạy bước này' }}
        </button>

        <ArrowRight v-if="idx < steps.length - 1" :size="14" class="step-connector-arrow" />
      </article>
    </div>
    <div v-if="!nextStep" class="pipeline-all-done">Đã có dữ liệu cho toàn bộ các phân hệ đang theo dõi.</div>
  </div>
</template>

<style scoped>
.pipeline-tracker-box {
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--color-surface-subtle, rgba(148, 163, 184, 0.06));
}
.pipeline-next-step {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(215, 151, 66, 0.1);
  color: var(--color-text-muted);
  font-size: 10px;
}
.pipeline-next-step b { color: var(--color-text-main); }
.pipeline-next-step .text-button { margin-left: auto; font-size: 10px; }
.pipeline-all-done {
  margin-top: 10px;
  color: #15803d;
  font-size: 10px;
  font-weight: 600;
}
.pipeline-steps-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
  gap: 10px;
}
.pipeline-step-card {
  position: relative;
  padding: 9px 11px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-surface, #fff);
  transition: border-color 0.15s ease, transform 0.15s ease;
}
.pipeline-step-card:hover {
  border-color: var(--color-primary, #2563eb);
  transform: translateY(-1px);
}
.pipeline-step-card.current {
  border-color: var(--color-primary, #2563eb);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-primary, #2563eb) 25%, transparent);
}
.pipeline-step-card.done {
  border-color: rgba(22, 163, 74, 0.45);
  background: rgba(22, 163, 74, 0.06);
}
.pipeline-step-open {
  display: grid;
  width: 100%;
  padding: 0;
  gap: 3px;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.pipeline-step-open:focus-visible {
  outline: 2px solid var(--color-primary, #2563eb);
  outline-offset: 3px;
}
.pipeline-step-topline {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}
.pipeline-step-title {
  display: block;
  margin-top: 2px;
  color: var(--color-text-main);
  font-size: 13px;
}
.pipeline-step-metric-done {
  color: #15803d;
  font-weight: 600;
}
.step-connector-arrow {
  display: none;
}
@media (min-width: 1180px) {
  .step-connector-arrow {
    display: block;
    position: absolute;
    right: -8px;
    top: 50%;
    transform: translateY(-50%);
    color: var(--color-text-muted);
    z-index: 2;
  }
}
</style>
