<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import {
  Files, Clock, ShieldAlert, CalendarClock, ClipboardCheck, AlertTriangle,
  BookOpen, CheckSquare, ArrowUpRight, Plus, RefreshCw, Activity, GitBranch
} from 'lucide-vue-next';
import StatusBadge from '../components/StatusBadge.vue';
import { apiRequest, canEditLegal } from '../utils/apiClient.js';
import { dateLabel } from '../utils/contracts.js';

const props = defineProps({
  contracts: { type: Array, default: () => [] },
  today: { type: String, default: '' },
});

const emit = defineEmits(['navigate', 'new', 'open-workspace']);

const summary = ref(null);
const loading = ref(true);
const errorMsg = ref('');

async function loadDashboard(silent = false) {
  if (!silent) loading.value = true;
  errorMsg.value = '';
  try {
    summary.value = await apiRequest('/api/dashboard/summary');
  } catch (err) {
    if (!silent) errorMsg.value = err.message || 'Không tải được số liệu tổng hợp từ PostgreSQL.';
  } finally {
    if (!silent) loading.value = false;
  }
}

let timer = null;
onMounted(() => {
  loadDashboard();
  timer = setInterval(() => loadDashboard(true), 8000);
});
onUnmounted(() => {
  if (timer) clearInterval(timer);
});

const kpiCards = computed(() => {
  const s = summary.value;
  if (!s) return [];
  return [
    {
      label: 'Tổng số hợp đồng',
      value: s.contracts.total,
      sub: `${s.contracts.signed} đã ký · ${s.contracts.draft} nháp`,
      icon: Files,
      tone: 'primary',
      target: 'contracts',
    },
    {
      label: 'Hợp đồng đang xử lý',
      value: s.contracts.processing,
      sub: `${s.contracts.inProgress} đang thực hiện · ${s.contracts.draft} dự thảo`,
      icon: Clock,
      tone: 'indigo',
      target: 'contracts',
    },
    {
      label: 'Hợp đồng có rủi ro',
      value: s.contracts.risky,
      sub: 'Theo cảnh báo, tuân thủ & tác động luật',
      icon: ShieldAlert,
      tone: s.contracts.risky > 0 ? 'danger' : 'success',
      target: 'reports',
    },
    {
      label: 'Sắp hết hạn / Quá hạn',
      value: s.contracts.expiringOrExpired,
      sub: `${s.contracts.expired} đã quá hạn thanh lý/gia hạn`,
      icon: CalendarClock,
      tone: s.contracts.expiringOrExpired > 0 ? 'warning' : 'success',
      target: 'deadlines',
    },
    {
      label: 'Công việc chờ xử lý',
      value: s.tasks.totalPending,
      sub: `${s.tasks.obligationsPending} nghĩa vụ · ${s.tasks.declarationsPending} kê khai`,
      icon: CheckSquare,
      tone: (s.tasks.obligationsOverdue + s.tasks.declarationsOverdue) > 0 ? 'warning' : 'neutral',
      target: 'deadlines',
    },
    {
      label: 'Cảnh báo pháp lý mở',
      value: s.alerts.active,
      sub: `${s.alerts.critical} khẩn cấp · ${s.alerts.warning} lưu ý`,
      icon: AlertTriangle,
      tone: s.alerts.critical > 0 ? 'danger' : 'warning',
      target: 'reports',
    },
    {
      label: 'Tình trạng tuân thủ',
      value: s.compliance.averageScore !== null ? `${s.compliance.averageScore}%` : '—',
      sub: `${s.compliance.evaluatedContracts} HĐ đã chấm (${s.compliance.failCount} vi phạm)`,
      icon: ClipboardCheck,
      tone: (s.compliance.averageScore ?? 100) >= 80 ? 'success' : 'warning',
      target: 'compliance',
    },
    {
      label: 'Văn bản pháp luật',
      value: s.laws.total,
      sub: `${s.laws.summarized} đã tóm tắt · ${s.laws.scanned} đã quét WF09`,
      icon: BookOpen,
      tone: 'neutral',
      target: 'laws',
    },
  ];
});
</script>

<template>
  <div class="view-animate" style="display: grid; gap: 20px;">
    <!-- Executive Header Banner -->
    <section class="panel dashboard-hero">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap;">
        <div style="max-width: 720px;">
          <span class="eyebrow">CỔNG ĐIỀU HÀNH PHÁP CHẾ DOANH NGHIỆP</span>
          <h2 style="margin: 4px 0 8px;">Tổng quan hợp đồng, tuân thủ và rủi ro pháp lý</h2>
          <p class="muted" style="margin: 0;">
            Toàn bộ chỉ số dưới đây được truy vấn trực tiếp từ PostgreSQL theo thời gian thực. Bấm vào từng hợp đồng để mở không gian làm việc thống nhất 13 phân hệ.
          </p>
        </div>
        <div style="display: flex; gap: 10px; flex-wrap: wrap;">
          <button class="button secondary" :disabled="loading" @click="loadDashboard(false)">
            <RefreshCw :size="15" /> Làm mới số liệu
          </button>
          <button class="button secondary" @click="emit('navigate', 'workflows')">
            <GitBranch :size="15" /> Trung tâm quy trình
          </button>
          <button v-if="canEditLegal" class="button primary" @click="emit('new')">
            <Plus :size="15" /> Tạo hợp đồng mới
          </button>
        </div>
      </div>
    </section>

    <div v-if="loading && !summary" class="panel empty">Đang tổng hợp chỉ số thực tế từ PostgreSQL...</div>
    <div v-else-if="errorMsg && !summary" class="panel form-error" role="alert">
      {{ errorMsg }}
      <button class="button secondary" style="margin-left: 10px;" @click="loadDashboard(false)">Thử lại</button>
    </div>

    <template v-else-if="summary">
      <!-- 8 Real DB KPI Metrics -->
      <section class="dashboard-kpi-grid">
        <button
          v-for="card in kpiCards"
          :key="card.label"
          type="button"
          class="panel dash-kpi-card"
          :class="card.tone"
          @click="emit('navigate', card.target)"
        >
          <div class="dash-kpi-head">
            <span>{{ card.label }}</span>
            <component :is="card.icon" :size="18" />
          </div>
          <div class="dash-kpi-value">{{ card.value }}</div>
          <small>{{ card.sub }}</small>
        </button>
      </section>

      <!-- Priority Contracts + Task & Compliance Status -->
      <div class="dashboard-two-col">
        <!-- Attention Contracts -->
        <section class="panel">
          <div class="section-head">
            <div>
              <h3>Hợp đồng cần rà soát ưu tiên</h3>
              <p class="muted">Sắp xếp theo cảnh báo mở, lỗi tuân thủ và hạn nghĩa vụ</p>
            </div>
            <button class="text-button" @click="emit('navigate', 'contracts')">
              Xem tất cả <ArrowUpRight :size="14" />
            </button>
          </div>

          <div v-if="!summary.attentionContracts.length" class="empty">Chưa có hợp đồng nào trong cơ sở dữ liệu.</div>
          <div v-else class="stack-list" style="margin-top: 12px;">
            <div
              v-for="c in summary.attentionContracts"
              :key="c.id"
              class="attention-row"
              @click="emit('open-workspace', c.id)"
            >
              <div>
                <b>{{ c.title }}</b>
                <small>{{ c.partner }} · {{ c.type }} · Hết hạn: {{ dateLabel(c.end) }}</small>
              </div>
              <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center;">
                <StatusBadge v-if="c.openAlerts > 0" tone="danger">{{ c.openAlerts }} cảnh báo</StatusBadge>
                <StatusBadge v-if="c.complianceFails > 0" tone="warning">{{ c.complianceFails }} lỗi tuân thủ</StatusBadge>
                <StatusBadge v-if="c.highLawImpacts > 0" tone="danger">{{ c.highLawImpacts }} luật HIGH</StatusBadge>
                <StatusBadge v-if="c.urgentObligations > 0" tone="warning">{{ c.urgentObligations }} mốc hạn</StatusBadge>
                <ArrowUpRight :size="15" />
              </div>
            </div>
          </div>
        </section>

        <!-- Compliance & Tasks Breakdown -->
        <section class="panel">
          <div class="section-head">
            <div>
              <h3>Tình trạng nghĩa vụ & kê khai</h3>
              <p class="muted">Tiến độ xử lý hạn định và tuân thủ nội bộ</p>
            </div>
          </div>

          <div class="stack-list" style="margin-top: 12px;">
            <div class="stat-bar-row">
              <div>
                <b>Nghĩa vụ hợp đồng (WF11)</b>
                <small>Quá hạn: {{ summary.tasks.obligationsOverdue }} · Sắp hạn 7 ngày: {{ summary.tasks.obligationsDueSoon }} · Hoàn thành: {{ summary.tasks.obligationsCompleted }}</small>
              </div>
              <button class="button secondary" @click="emit('navigate', 'deadlines')">Quản lý</button>
            </div>
            <div class="stat-bar-row">
              <div>
                <b>Kê khai bắt buộc định kỳ (WF14)</b>
                <small>Quá hạn: {{ summary.tasks.declarationsOverdue }} · Sắp hạn 7 ngày: {{ summary.tasks.declarationsDueSoon }} · Đã nộp/Lưu: {{ summary.tasks.declarationsCompleted }}</small>
              </div>
              <button class="button secondary" @click="emit('navigate', 'declarations')">Mở kê khai</button>
            </div>
            <div class="stat-bar-row">
              <div>
                <b>Kiểm tra tuân thủ (WF10)</b>
                <small>Đạt: {{ summary.compliance.passCount }} · Lưu ý: {{ summary.compliance.warningCount }} · Không đạt: {{ summary.compliance.failCount }}</small>
              </div>
              <button class="button secondary" @click="emit('navigate', 'compliance')">Checklist</button>
            </div>
            <div class="stat-bar-row">
              <div>
                <b>Cảnh báo pháp lý & vận hành (WF12)</b>
                <small>Mở: {{ summary.alerts.active }} (Khẩn cấp: {{ summary.alerts.critical }}) · Đã giải quyết: {{ summary.alerts.resolved }}</small>
              </div>
              <button class="button secondary" @click="emit('navigate', 'reports')">Xử lý cảnh báo</button>
            </div>
          </div>
        </section>
      </div>

      <!-- Recent System Audit Activity -->
      <section class="panel">
        <div class="section-head">
          <div>
            <h3>Hoạt động gần đây</h3>
            <p class="muted">Nhật ký sự kiện thực tế từ <code>system_audit_logs</code> trong PostgreSQL</p>
          </div>
          <span class="badge neutral"><Activity :size="14" /> {{ summary.recentActivity.length }} sự kiện gần nhất</span>
        </div>

        <div v-if="!summary.recentActivity.length" class="empty">Chưa có nhật ký hoạt động nào được ghi nhận.</div>
        <div v-else class="table-wrap" style="margin-top: 12px;">
          <table>
            <thead>
              <tr>
                <th>THỜI GIAN</th>
                <th>PHÂN HỆ</th>
                <th>MÔ TẢ HOẠT ĐỘNG</th>
                <th>TRẠNG THÁI</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="act in summary.recentActivity" :key="act.id">
                <td style="white-space: nowrap;">{{ act.time }}</td>
                <td><code>{{ act.workflowCode }}</code></td>
                <td>{{ act.message }}</td>
                <td>
                  <StatusBadge :tone="act.status === 'SUCCESS' ? 'success' : act.status === 'FAILED' ? 'danger' : 'warning'">
                    {{ act.status }}
                  </StatusBadge>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>
