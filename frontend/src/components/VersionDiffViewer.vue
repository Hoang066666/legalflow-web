<script setup>
import { computed } from 'vue';
import { PlusCircle, MinusCircle, AlertTriangle, ShieldCheck } from 'lucide-vue-next';

const props = defineProps({
  comparison: { type: Object, required: true },
  v1Text: { type: String, default: '' },
  v2Text: { type: String, default: '' },
});

const addedList = computed(() => props.comparison?.addedClauses || props.comparison?.added_clauses || []);
const removedList = computed(() => props.comparison?.removedClauses || props.comparison?.removed_clauses || []);
const modifiedList = computed(() => props.comparison?.modifiedClauses || props.comparison?.modified_clauses || []);
const recommendation = computed(() => props.comparison?.legalRecommendation || props.comparison?.legal_recommendation || '');

const lineDiffs = computed(() => {
  if (!props.v1Text?.trim() || !props.v2Text?.trim()) return [];
  const a = props.v1Text.split(/\r\n|\n|\r/);
  const b = props.v2Text.split(/\r\n|\n|\r/);
  const setA = new Set(a.map((s) => s.trim()).filter(Boolean));
  const setB = new Set(b.map((s) => s.trim()).filter(Boolean));
  const rows = [];
  for (const line of a) {
    const t = line.trim();
    if (t && !setB.has(t)) rows.push({ type: 'removed', text: line });
  }
  for (const line of b) {
    const t = line.trim();
    if (t && !setA.has(t)) rows.push({ type: 'added', text: line });
  }
  return rows;
});
</script>

<template>
  <div class="diff-viewer-wrap">
    <!-- Dòng thêm mới (Xanh) -->
    <div v-if="addedList.length" class="diff-group diff-added">
      <div class="diff-group-title"><PlusCircle :size="14" /> Điều khoản thêm mới ở V2 ({{ addedList.length }})</div>
      <ul>
        <li v-for="(item, idx) in addedList" :key="idx">
          {{ typeof item === 'string' ? item : (item.clause || item.content || JSON.stringify(item)) }}
        </li>
      </ul>
    </div>

    <!-- Dòng lược bỏ (Đỏ) -->
    <div v-if="removedList.length" class="diff-group diff-removed">
      <div class="diff-group-title"><MinusCircle :size="14" /> Điều khoản bị lược bỏ từ V1 ({{ removedList.length }})</div>
      <ul>
        <li v-for="(item, idx) in removedList" :key="idx">
          {{ typeof item === 'string' ? item : (item.clause || item.content || JSON.stringify(item)) }}
        </li>
      </ul>
    </div>

    <!-- Điều khoản sửa đổi (Vàng) -->
    <div v-if="modifiedList.length" class="diff-group diff-modified">
      <div class="diff-group-title"><AlertTriangle :size="14" /> Điều khoản sửa đổi & Tác động pháp lý ({{ modifiedList.length }})</div>
      <div class="diff-mod-list">
        <div v-for="(m, i) in modifiedList" :key="i" class="diff-mod-card">
          <b>{{ m.clause || `Thay đổi #${i + 1}` }}</b>
          <div class="diff-line-old">- V1: {{ m.v1_content || m.v1 || '—' }}</div>
          <div class="diff-line-new">+ V2: {{ m.v2_content || m.v2 || '—' }}</div>
          <small v-if="m.impact" class="diff-impact">Tác động: {{ m.impact }}</small>
        </div>
      </div>
    </div>

    <!-- So sánh chênh lệch từng dòng nguyên văn (nếu có) -->
    <div v-if="lineDiffs.length" class="diff-raw-box">
      <small style="font-weight: 600; display: block; margin-bottom: 6px;">Chênh lệch từng dòng nguyên văn:</small>
      <div
        v-for="(row, idx) in lineDiffs"
        :key="idx"
        :class="row.type === 'added' ? 'diff-line-new' : 'diff-line-old'"
      >
        {{ row.type === 'added' ? '+ ' : '- ' }}{{ row.text }}
      </div>
    </div>

    <!-- Khuyến nghị pháp lý -->
    <div v-if="recommendation" class="diff-rec-box">
      <ShieldCheck :size="15" />
      <span><b>Khuyến nghị pháp lý:</b> {{ recommendation }}</span>
    </div>
  </div>
</template>

<style scoped>
.diff-viewer-wrap {
  display: grid;
  gap: 10px;
  margin-top: 10px;
}
.diff-group {
  padding: 10px 12px;
  border-radius: 8px;
  border-left: 4px solid;
  font-size: 13px;
}
.diff-group ul {
  margin: 6px 0 0;
  padding-left: 18px;
}
.diff-group-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 700;
}
.diff-added {
  background: rgba(22, 163, 74, 0.08);
  border-color: #16a34a;
}
.diff-added .diff-group-title {
  color: #15803d;
}
.diff-removed {
  background: rgba(220, 38, 38, 0.08);
  border-color: #dc2626;
}
.diff-removed .diff-group-title {
  color: #b91c1c;
}
.diff-modified {
  background: rgba(217, 119, 6, 0.08);
  border-color: #d97706;
}
.diff-modified .diff-group-title {
  color: #b45309;
}
.diff-mod-list {
  display: grid;
  gap: 8px;
  margin-top: 8px;
}
.diff-mod-card {
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--color-surface, #fff);
  border: 1px solid var(--color-border);
}
.diff-line-old {
  margin-top: 4px;
  padding: 3px 6px;
  border-radius: 4px;
  background: rgba(220, 38, 38, 0.1);
  color: #b91c1c;
  font-family: monospace;
  font-size: 12px;
}
.diff-line-new {
  margin-top: 4px;
  padding: 3px 6px;
  border-radius: 4px;
  background: rgba(22, 163, 74, 0.12);
  color: #15803d;
  font-family: monospace;
  font-size: 12px;
}
.diff-impact {
  display: block;
  margin-top: 4px;
  color: #b45309;
  font-weight: 500;
}
.diff-raw-box {
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-surface-subtle, rgba(148, 163, 184, 0.06));
}
.diff-rec-box {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 12px;
  border-radius: 8px;
  background: rgba(37, 99, 235, 0.08);
  border: 1px solid rgba(37, 99, 235, 0.3);
  font-size: 13px;
}
</style>
