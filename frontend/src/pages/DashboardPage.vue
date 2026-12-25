<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import {
  Files, Clock, ShieldAlert, CalendarClock, ClipboardCheck, AlertTriangle,
  BookOpen, CheckSquare, ArrowUpRight, Plus, RefreshCw, Activity, GitBranch, UploadCloud, FileText
} from 'lucide-vue-next';
import StatusBadge from '../components/StatusBadge.vue';
import { apiRequest, canEditLegal, isAdmin } from '../utils/apiClient.js';
import { dateLabel, dateTimeLabel, shortRefCode } from '../utils/contracts.js';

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
    if (!silent) errorMsg.value = err.message || 'Không tải được số liệu tổng hợp.';
  } finally {
    if (!silent) loading.value = false;
  }
}

let timer = null;
function handleVisibilityRefresh() {
  if (!document.hidden) loadDashboard(true);
}
onMounted(() => {
  loadDashboard();
  timer = setInterval(() => {
    if (!document.hidden) loadDashboard(true);
  }, 20000);
  document.addEventListener('visibilitychange', handleVisibilityRefresh);
});
onUnmounted(() => {
  if (timer) clearInterval(timer);
  document.removeEventListener('visibilitychange', handleVisibilityRefresh);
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
      sub: `${s.laws.summarized} đã tóm tắt · ${s.laws.scanned} đã đánh giá tác động`,
      icon: BookOpen,
      tone: 'neutral',
      target: 'laws',
    },
  ];
});

function activityModuleLabel(code) {
  const map = {
    WF01: 'Tiếp nhận tài liệu',
    WF02: 'Điều khoản',
    WF03: 'Rủi ro hợp đồng',
    WF04: 'Soạn bản nháp',
    WF05: 'Tóm tắt AI',
    WF06: 'So sánh phiên bản',
    WF07: 'Thu thập luật',
    WF08: 'Tóm tắt luật',
    WF09: 'Tác động luật',
    WF10: 'Tuân thủ',
    WF11: 'Thời hạn & Nghĩa vụ',
    WF12: 'Cảnh báo & Báo cáo',
    WF14: 'Kê khai bắt buộc',
    CONTRACTS: 'Hợp đồng',
    ADMIN: 'Hệ thống',
  };
  return map[code] || 'Hoạt động';
}

function friendlyActivityTime(value) {
  if (!value) return 'Vừa xong';
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime()) && String(value).includes('-')) {
    return dateTimeLabel(value) || value;
  }
  return value;
}

function friendlyActivityMessage(raw) {
  let msg = String(raw || '').trim();
  if (!msg) return 'Cập nhật dữ liệu hệ thống';
  if (/ECONNREFUSED|ENOTFOUND|n8n.*(?:offline|error|timeout|failed)/i.test(msg)) {
    return 'Tạm gián đoạn kết nối xử lý tự động; dữ liệu đã được lưu an toàn.';
  }
  msg = msg
    .replace(/\bWF\d{2}\b\s*[-–:]?\s*/gi, '')
    .replace(/\bn8n\b/gi, 'hệ thống tự động')
    .replace(/\(HIGH\)/gi, '(Rủi ro Cao)')
    .replace(/\(MEDIUM\)/gi, '(Rủi ro Trung bình)')
    .replace(/\(LOW\)/gi, '(Rủi ro Thấp)')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, (id) => shortRefCode(id));
  return msg.charAt(0).toUpperCase() + msg.slice(1);
}

const workflowFlows = computed(() => {
  const p = summary.value?.pipeline;
  if (!p) return [];
  return [
    {
      id: 'intake',
      title: 'Tiếp nhận & rà soát sơ bộ',
      workflow: 'Đọc tài liệu · Bóc tách điều khoản · Đánh giá rủi ro',
      icon: UploadCloud,
      steps: [
        { label: 'Tài liệu chưa có nội dung', count: p.intake.needsContent, target: 'upload' },
        { label: 'Hợp đồng chưa tách điều khoản', count: p.intake.needsClauses, target: 'contracts' },
        { label: 'Hợp đồng chưa rà soát rủi ro', count: p.intake.needsRiskReview, target: 'contracts' },
      ],
    },
    {
      id: 'lifecycle',
      title: 'Soạn thảo & quản trị phiên bản',
      workflow: 'Soạn mẫu chuẩn · Tóm tắt AI · So sánh phiên bản',
      icon: Files,
      steps: [
        { label: 'Hợp đồng đang ở trạng thái bản nháp', count: p.lifecycle.drafts, target: 'contracts' },
        { label: 'Hợp đồng chưa có bản tóm tắt', count: p.lifecycle.needsSummary, target: 'studio' },
      ],
    },
    {
      id: 'legal',
      title: 'Theo dõi văn bản pháp luật',
      workflow: 'Cập nhật luật · Tóm tắt điểm mới · Rà soát hợp đồng chịu ảnh hưởng',
      icon: BookOpen,
      steps: [
        { label: 'Văn bản chưa có nội dung nguồn', count: p.legalMonitoring.needsSource, target: 'laws' },
        { label: 'Văn bản chưa được tóm tắt', count: p.legalMonitoring.needsSummary, target: 'laws' },
        { label: 'Văn bản chưa quét tác động', count: p.legalMonitoring.needsImpactScan, target: 'laws' },
      ],
    },
    {
      id: 'compliance',
      title: 'Tuân thủ, thời hạn & cảnh báo',
      workflow: 'Checklist tuân thủ · Mốc nghĩa vụ · Kê khai · Cảnh báo',
      icon: ClipboardCheck,
      steps: [
        { label: 'Hợp đồng chưa kiểm tra tuân thủ', count: p.compliance.needsReview, target: 'compliance' },
        { label: 'Nghĩa vụ hợp đồng quá hạn', count: p.compliance.overdueObligations, target: 'deadlines' },
        { label: 'Tờ khai bắt buộc quá hạn', count: p.compliance.overdueDeclarations, target: 'declarations' },
        { label: 'Cảnh báo chưa xử lý', count: p.compliance.activeAlerts, target: 'reports' },
      ],
    },
  ].map((flow) => ({
    ...flow,
    bottleneck: flow.steps.find((step) => step.count > 0) || null,
  }));
});
</script>

<template>
  <div class="view-animate" style="display: grid; gap: 20px;">
    <!-- Executive Header Banner -->
    <section class="panel dashboard-hero">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap;">
        <div style="max-width: 720px;">
          <span class="eyebrow">ĐIỀU HÀNH DANH MỤC HỢP ĐỒNG</span>
          <h2 style="margin: 4px 0 8px;">Theo dõi tiến độ, tuân thủ và rủi ro pháp lý</h2>
          <p class="muted" style="margin: 0;">
            Tổng hợp tình trạng hợp đồng, các đầu việc sắp đến hạn và cảnh báo rủi ro nổi bật. Nhấn vào từng hợp đồng để mở trang xử lý chi tiết.
          </p>
        </div>
        <div style="display: flex; gap: 10px; flex-wrap: wrap;">
          <button class="button secondary" :disabled="loading" @click="loadDashboard(false)">
            <RefreshCw :size="15" /> Làm mới số liệu
          </button>
          <button v-if="isAdmin" class="button secondary" @click="emit('navigate', 'workflows')">
            <GitBranch :size="15" /> Vận hành tự động
          </button>
          <button v-if="canEditLegal" class="button primary" @click="emit('new')">
            <Plus :size="15" /> Tạo hợp đồng mới
          </button>
        </div>
      </div>
    </section>

    <div v-if="loading && !summary" class="panel empty">Đang tổng hợp số liệu...</div>
    <div v-else-if="errorMsg && !summary" class="panel form-error" role="alert">
      {{ errorMsg }}
      <button class="button secondary" style="margin-left: 10px;" @click="loadDashboard(false)">Thử lại</button>
    </div>

    <template v-else-if="summary">
      <section v-if="summary.contracts.total === 0" class="panel" style="display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; border-color: rgba(59, 130, 246, 0.35);">
        <div>
          <span class="eyebrow">BẮT ĐẦU NHANH</span>
          <h3 style="margin: 4px 0;">Không gian làm việc chưa có hợp đồng nào</h3>
          <p class="muted" style="margin: 0;">Tải lên tệp hợp đồng (TXT, DOCX, PDF) hoặc tạo từ mẫu chuẩn để bắt đầu phân tích rủi ro và theo dõi hạn định.</p>
        </div>
        <div v-if="canEditLegal" style="display: flex; gap: 10px; flex-wrap: wrap;">
          <button class="button primary" @click="emit('navigate', 'upload')"><UploadCloud :size="15" /> Tải lên hợp đồng đầu tiên</button>
          <button class="button secondary" @click="emit('navigate', 'studio')"><FileText :size="15" /> Soạn từ mẫu chuẩn</button>
        </div>
      </section>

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

      <section class="panel pipeline-overview" aria-labelledby="pipeline-overview-title">
        <div class="section-head">
          <div>
            <span class="eyebrow">CÁC ĐẦU VIỆC CẦN CHÚ Ý</span>
            <h3 id="pipeline-overview-title">Hồ sơ đang cần xử lý gì?</h3>
            <p class="muted">Các bước gợi ý tiếp theo dựa trên dữ liệu hiện có của bạn; bấm vào từng mục để mở nhanh.</p>
          </div>
          <button v-if="isAdmin" class="button secondary" @click="emit('navigate', 'workflows')">
            <GitBranch :size="14" /> Xem quy trình tự động
          </button>
        </div>

        <div class="pipeline-flow-grid">
          <article v-for="(flow, index) in workflowFlows" :key="flow.id" class="pipeline-flow-card">
            <div class="pipeline-flow-heading">
              <span class="pipeline-flow-number">0{{ index + 1 }}</span>
              <component :is="flow.icon" :size="19" />
              <div>
                <h4>{{ flow.title }}</h4>
                <small>{{ flow.workflow }}</small>
              </div>
            </div>
            <div v-if="flow.bottleneck" class="pipeline-bottleneck">
              <span class="pipeline-live-dot"></span>
              <span>Ưu tiên tiếp theo</span>
              <b>{{ flow.bottleneck.label }}</b>
              <strong>{{ flow.bottleneck.count }}</strong>
            </div>
            <div v-else class="pipeline-clear">
              <span class="pipeline-live-dot"></span>
              Không có bước tồn cần xử lý theo dữ liệu hiện có
            </div>
            <div class="pipeline-stage-list">
              <button
                v-for="step in flow.steps"
                :key="step.label"
                type="button"
                class="pipeline-stage"
                :class="{ 'has-pending': step.count > 0, 'is-next': flow.bottleneck === step }"
                @click="emit('navigate', step.target)"
              >
                <span>{{ step.label }}</span>
                <span class="pipeline-stage-count">{{ step.count }}</span>
                <ArrowUpRight :size="13" />
              </button>
            </div>
          </article>
        </div>
        <p v-if="errorMsg" class="pipeline-data-note">Không thể cập nhật trạng thái mới nhất. Số liệu bên dưới có thể là lần tải trước.</p>
        <p v-else class="pipeline-data-note"><FileText :size="13" /> Số liệu được cập nhật tự động theo dữ liệu thực tế trong không gian làm việc của bạn.</p>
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

          <div v-if="!summary.attentionContracts.length" class="empty">Chưa có hợp đồng nào trong không gian làm việc.</div>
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
                <StatusBadge v-if="c.highLawImpacts > 0" tone="danger">{{ c.highLawImpacts }} luật mức Cao</StatusBadge>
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
                <b>Nghĩa vụ hợp đồng</b>
                <small>Quá hạn: {{ summary.tasks.obligationsOverdue }} · Sắp hạn 7 ngày: {{ summary.tasks.obligationsDueSoon }} · Hoàn thành: {{ summary.tasks.obligationsCompleted }}</small>
              </div>
              <button class="button secondary" @click="emit('navigate', 'deadlines')">Quản lý</button>
            </div>
            <div class="stat-bar-row">
              <div>
                <b>Kê khai bắt buộc định kỳ</b>
                <small>Quá hạn: {{ summary.tasks.declarationsOverdue }} · Sắp hạn 7 ngày: {{ summary.tasks.declarationsDueSoon }} · Đã nộp/Lưu: {{ summary.tasks.declarationsCompleted }}</small>
              </div>
              <button class="button secondary" @click="emit('navigate', 'declarations')">Mở kê khai</button>
            </div>
            <div class="stat-bar-row">
              <div>
                <b>Kiểm tra tuân thủ</b>
                <small>Đạt: {{ summary.compliance.passCount }} · Lưu ý: {{ summary.compliance.warningCount }} · Không đạt: {{ summary.compliance.failCount }}</small>
              </div>
              <button class="button secondary" @click="emit('navigate', 'compliance')">Checklist</button>
            </div>
            <div class="stat-bar-row">
              <div>
                <b>Cảnh báo pháp lý & vận hành</b>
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
            <p class="muted">Lịch sử thao tác và xử lý hồ sơ mới nhất của bạn</p>
          </div>
          <span class="badge neutral"><Activity :size="14" /> {{ summary.recentActivity.length }} sự kiện gần nhất</span>
        </div>

        <div v-if="!summary.recentActivity.length" class="empty">Chưa có hoạt động nào được ghi nhận.</div>
        <div v-else class="table-wrap" style="margin-top: 12px;">
          <table>
            <thead>
              <tr>
                <th>THỜI GIAN</th>
                <th>MỤC XỬ LÝ</th>
                <th>MÔ TẢ HOẠT ĐỘNG</th>
                <th>TRẠNG THÁI</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="act in summary.recentActivity" :key="act.id">
                <td style="white-space: nowrap;">{{ friendlyActivityTime(act.time) }}</td>
                <td><span class="badge neutral">{{ activityModuleLabel(act.workflowCode) }}</span></td>
                <td>{{ friendlyActivityMessage(act.message) }}</td>
                <td>
                  <StatusBadge :tone="act.status === 'SUCCESS' ? 'success' : act.status === 'FAILED' ? 'danger' : 'warning'">
                    {{ act.status === 'SUCCESS' ? 'Hoàn tất' : act.status === 'FAILED' ? 'Thất bại' : act.status }}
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

<style scoped>
.pipeline-overview {
  padding: 20px;
}
.pipeline-flow-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.pipeline-flow-card {
  min-width: 0;
  padding: 15px;
  border: 1px solid var(--color-border);
  border-radius: 12px;
  background:
    linear-gradient(135deg, rgba(91, 145, 117, 0.08), transparent 58%),
    var(--color-surface-elevated);
}
.pipeline-flow-heading {
  display: flex;
  align-items: center;
  gap: 9px;
  color: var(--color-primary);
}
.pipeline-flow-number {
  display: grid;
  width: 27px;
  height: 27px;
  place-items: center;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  color: var(--color-text-subtle);
  font-size: 10px;
  font-weight: 800;
}
.pipeline-flow-heading h4 {
  margin: 0;
  color: var(--color-text-main);
  font-size: 13px;
}
.pipeline-flow-heading small {
  color: var(--color-text-muted);
  font-size: 10px;
}
.pipeline-bottleneck,
.pipeline-clear {
  display: grid;
  grid-template-columns: 8px auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 7px;
  min-height: 38px;
  margin: 13px 0 8px;
  padding: 7px 9px;
  border-radius: 8px;
  background: rgba(215, 151, 66, 0.1);
  color: var(--color-text-muted);
  font-size: 10px;
}
.pipeline-bottleneck b {
  overflow: hidden;
  color: var(--color-text-main);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pipeline-bottleneck strong {
  color: #d79a45;
  font-size: 14px;
}
.pipeline-clear {
  display: flex;
  background: rgba(67, 151, 117, 0.1);
}
.pipeline-live-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #d79a45;
}
.pipeline-clear .pipeline-live-dot {
  background: #43a27d;
}
.pipeline-stage-list {
  display: grid;
  gap: 4px;
}
.pipeline-stage {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 24px 14px;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 8px;
  border-radius: 7px;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  font-size: 10px;
  text-align: left;
  transition: background 140ms ease, color 140ms ease;
}
.pipeline-stage:hover,
.pipeline-stage.is-next {
  background: rgba(91, 145, 117, 0.1);
  color: var(--color-text-main);
}
.pipeline-stage-count {
  justify-self: center;
  color: var(--color-text-subtle);
  font-variant-numeric: tabular-nums;
}
.pipeline-stage.has-pending .pipeline-stage-count {
  color: #d79a45;
  font-weight: 800;
}
.pipeline-data-note {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 12px 0 0;
  color: var(--color-text-subtle);
  font-size: 10px;
}
@media (max-width: 860px) {
  .pipeline-flow-grid {
    grid-template-columns: 1fr;
  }
}
</style>
