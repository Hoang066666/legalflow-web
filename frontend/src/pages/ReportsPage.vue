<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import {
  ShieldAlert,
  AlertOctagon,
  AlertTriangle,
  Info,
  CheckCircle2,
  Clock,
  Search,
  Plus,
  Sparkles,
  Printer,
  Download,
  Share2,
  RotateCcw,
  Building2,
  DollarSign,
  FileText,
  User,
  CheckSquare,
  ArrowRight,
  ExternalLink,
  ChevronRight,
  Trash2,
  Mail
} from 'lucide-vue-next';
import {
  alertSeverities,
  alertSources,
  demoAlerts,
  autoAggregateAlertsFromWorkflows,
  calculateExecutiveSummary
} from '../data/reports.js';
import { demoObligations } from '../data/deadlines.js';
import { demoEvaluations } from '../data/compliance.js';
import { callN8nWebhook, downloadTextFile } from '../utils/n8nClient.js';

const props = defineProps({
  contracts: {
    type: Array,
    default: () => []
  },
  today: {
    type: String,
    default: () => new Date().toISOString().slice(0, 10)
  }
});

const emit = defineEmits(['navigate']);

const storageKey = 'legalflow-team-alerts-v1';

// Nạp danh sách cảnh báo từ localStorage hoặc demo
function initialAlerts() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn(e);
  }
  return structuredClone(demoAlerts);
}

const alerts = ref(initialAlerts());
const activeTab = ref('alerts'); // 'alerts' | 'report'

// Đồng bộ từ PostgreSQL Backend thời gian thực cho cả nhóm
async function syncFromBackend() {
  try {
    const res = await fetch('/api/alerts');
    if (res.ok) {
      const dbRows = await res.json();
      if (Array.isArray(dbRows) && dbRows.length > 0) {
        alerts.value = dbRows.map(row => ({
          id: row.alertId || (row.id ? `ALT-${row.id}` : `ALT-${Date.now()}`),
          contractId: row.contractId,
          contractTitle: row.contractTitle || 'Hợp đồng',
          partner: row.partner || 'Đối tác',
          source: row.source || 'compliance',
          severity: row.severity || 'warning',
          title: row.title,
          description: row.description || '',
          legalBasis: row.legalBasis || '',
          financialRisk: row.financialRisk || '',
          recommendation: row.recommendation || '',
          status: row.status || 'new',
          createdAt: row.createdAt || new Date().toISOString().slice(0, 16),
          assignedTo: row.assignedTo || 'Phòng Pháp chế & Tuân thủ'
        }));
        persistAlerts();
      }
    }
  } catch (err) {
    // Backend offline: hiển thị local
  }
}

// Khởi chạy đồng bộ thời gian thực mỗi 4 giây cho cả nhóm
let reportPollTimer = null;
onMounted(() => {
  syncFromBackend();
  reportPollTimer = setInterval(syncFromBackend, 4000);
});

onUnmounted(() => {
  if (reportPollTimer) clearInterval(reportPollTimer);
});

// Form thêm cảnh báo mới
const newAlert = ref({
  contractId: props.contracts.length > 0 ? props.contracts[0].id : '',
  source: 'compliance',
  severity: 'warning',
  title: '',
  description: '',
  legalBasis: '',
  financialRisk: '',
  recommendation: '',
  assignedTo: 'Phòng Pháp chế & Tuân thủ'
});

// Theo dõi khi contracts tải xong để cập nhật lựa chọn mặc định
watch(() => props.contracts, (newList) => {
  if (newList && newList.length > 0 && !newAlert.value.contractId) {
    newAlert.value.contractId = newList[0].id;
  }
}, { immediate: true });

// Bộ lọc
const filterSeverity = ref('all');
const filterSource = ref('all');
const filterStatus = ref('all');
const filterContract = ref('all');
const searchQuery = ref('');

// Modal state & Email notification state
const addModalOpen = ref(false);
const autoNotice = ref('');
const isAggregating = ref(false);
const isSendingEmail = ref(false);
const emailStorageKey = 'legalflow-alert-email-v1';
const recipientEmail = ref(localStorage.getItem(emailStorageKey) || '');
const aiSummaryStorageKey = 'legalflow-team-report-ai-v1';

function saveRecipientEmail() {
  try {
    localStorage.setItem(emailStorageKey, recipientEmail.value.trim());
  } catch {}
}

function loadAiDossier() {
  try {
    const raw = localStorage.getItem(aiSummaryStorageKey);
    return raw ? JSON.parse(raw) : { executiveSummary: '', actionPlan30Days: [] };
  } catch {
    return { executiveSummary: '', actionPlan30Days: [] };
  }
}

const initialAi = loadAiDossier();
const aiExecutiveSummary = ref(initialAi.executiveSummary || '');
const aiActionPlan = ref(Array.isArray(initialAi.actionPlan30Days) ? initialAi.actionPlan30Days : []);

// Lưu vào localStorage
function persistAlerts() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(alerts.value));
  } catch (e) {
    console.warn(e);
  }
}

// Cập nhật trạng thái cảnh báo
async function setAlertStatus(alertItem, newStatus) {
  alertItem.status = newStatus;
  persistAlerts();

  // Đồng bộ lên PostgreSQL
  try {
    const targetId = alertItem.id || alertItem.alertId;
    await fetch(`/api/alerts/${encodeURIComponent(targetId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus })
    });
    syncFromBackend();
  } catch (e) {
    // Offline
  }
}

// Xóa cảnh báo
async function deleteAlert(id) {
  if (confirm('Xóa cảnh báo này khỏi hệ thống tổng hợp?')) {
    alerts.value = alerts.value.filter(a => a.id !== id);
    persistAlerts();

    // Đồng bộ lên PostgreSQL
    try {
      await fetch(`/api/alerts/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      syncFromBackend();
    } catch (e) {
      // Offline
    }
  }
}

// Khôi phục danh sách cảnh báo demo
function resetAlerts() {
  if (confirm('Khôi phục danh sách cảnh báo mẫu ban đầu?')) {
    alerts.value = structuredClone(demoAlerts);
    persistAlerts();
    autoNotice.value = 'Đã khôi phục các cảnh báo mẫu ban đầu.';
    setTimeout(() => autoNotice.value = '', 3000);
  }
}

// Tự động tổng hợp cảnh báo & biên soạn báo cáo qua n8n (Gemini AI + PostgreSQL)
async function runAutoAggregate() {
  if (isAggregating.value) return;
  isAggregating.value = true;
  autoNotice.value = 'Đang tổng hợp rủi ro tuân thủ, thời hạn & biên soạn báo cáo AI...';

  let obligationsList = [];
  try {
    const savedObl = localStorage.getItem('legalflow-team-obligations-v1');
    obligationsList = savedObl ? JSON.parse(savedObl) : demoObligations;
  } catch {
    obligationsList = demoObligations;
  }

  const complianceResults = { ...demoEvaluations };
  props.contracts.forEach(c => {
    try {
      const saved = localStorage.getItem(`compliance_eval_${c.id}`);
      if (saved) complianceResults[c.id] = JSON.parse(saved);
    } catch {}
  });

  let generated = [];
  let usedN8n = false;
  let mailResult = null;

  try {
    const res = await callN8nWebhook('wf12-alert-ingestion', {
      contracts: props.contracts,
      obligations: obligationsList,
      complianceResults,
      today: props.today,
      recipientEmail: recipientEmail.value.trim() || undefined,
      sendEmail: false
    });
    if (res && Array.isArray(res.alerts)) {
      generated = res.alerts;
      usedN8n = true;
      mailResult = res.emailNotification || null;
      if (res.executiveSummary || Array.isArray(res.actionPlan30Days)) {
        aiExecutiveSummary.value = res.executiveSummary || '';
        aiActionPlan.value = Array.isArray(res.actionPlan30Days) ? res.actionPlan30Days : [];
        localStorage.setItem(aiSummaryStorageKey, JSON.stringify({
          executiveSummary: aiExecutiveSummary.value,
          actionPlan30Days: aiActionPlan.value
        }));
      }
    } else {
      throw new Error('Phản hồi hệ thống tổng hợp chưa hợp lệ');
    }
  } catch (err) {
    generated = autoAggregateAlertsFromWorkflows(props.contracts, obligationsList, complianceResults);
    autoNotice.value = `Chế độ tổng hợp cục bộ (${err.message}).`;
  } finally {
    let addedCount = 0;
    generated.forEach(item => {
      const exists = alerts.value.some(
        a => a.contractId === item.contractId && a.title.toLowerCase() === String(item.title || '').toLowerCase()
      );
      if (!exists) {
        alerts.value.unshift(item);
        addedCount++;
      }
    });

    persistAlerts();
    isAggregating.value = false;
    syncFromBackend();

    if (usedN8n) {
      const mailSuffix = mailResult?.sent ? ` Đã gửi Email cảnh báo tới ${mailResult.recipient}.` : '';
      autoNotice.value = addedCount > 0
        ? `Hệ thống AI đã tổng hợp thêm ${addedCount} cảnh báo & cập nhật Báo cáo điều hành!${mailSuffix}`
        : `Đã đồng bộ ${generated.length} sự vụ & cập nhật Báo cáo điều hành!${mailSuffix}`;
    } else if (addedCount > 0) {
      autoNotice.value = `Đã tổng hợp cục bộ thêm ${addedCount} cảnh báo mới từ kiểm tra tuân thủ và thời hạn!`;
    } else {
      autoNotice.value = 'Đã quét xong: Toàn bộ rủi ro và mốc hạn hiện tại đã được đồng bộ đầy đủ vào bảng cảnh báo!';
    }
    setTimeout(() => autoNotice.value = '', 7000);
  }
}

// Gửi Email cảnh báo khẩn & hạn gia hạn qua n8n
async function sendCriticalEmailAlert() {
  const email = recipientEmail.value.trim();
  if (!email) {
    autoNotice.value = 'Vui lòng nhập Email người nhận trước khi gửi cảnh báo.';
    setTimeout(() => autoNotice.value = '', 5000);
    return;
  }
  saveRecipientEmail();

  let obligationsList = [];
  try {
    const savedObl = localStorage.getItem('legalflow-team-obligations-v1');
    obligationsList = savedObl ? JSON.parse(savedObl) : demoObligations;
  } catch {
    obligationsList = demoObligations;
  }

  const complianceResults = { ...demoEvaluations };
  props.contracts.forEach(c => {
    try {
      const saved = localStorage.getItem(`compliance_eval_${c.id}`);
      if (saved) complianceResults[c.id] = JSON.parse(saved);
    } catch {}
  });

  isSendingEmail.value = true;
  autoNotice.value = `Đang gửi Email tổng hợp cảnh báo khẩn tới ${email}...`;

  try {
    const res = await callN8nWebhook('wf12-alert-ingestion', {
      source: 'manual_email_alert',
      sendEmail: true,
      recipientEmail: email,
      contracts: props.contracts,
      obligations: obligationsList,
      complianceResults,
      today: props.today
    });
    const mailInfo = res?.emailNotification;
    if (mailInfo?.sent) {
      autoNotice.value = `Đã gửi Email cảnh báo khẩn & nhắc gia hạn thành công tới ${email}!`;
    } else {
      autoNotice.value = `Đã xử lý cảnh báo trên n8n. (${mailInfo?.reason || 'Cần cấu hình thông tin SMTP trong n8n để gửi Email ra ngoài'}).`;
    }
    syncFromBackend();
  } catch (err) {
    autoNotice.value = `Không gửi được Email qua n8n (${err.message}). Hãy kiểm tra workflow cảnh báo đã Active trên n8n chưa.`;
  } finally {
    isSendingEmail.value = false;
    setTimeout(() => autoNotice.value = '', 8000);
  }
}

function downloadAlertsCsv() {
  const header = ['Ma', 'HopDong', 'DoiTac', 'Nguon', 'MucDo', 'TieuDe', 'CanCuPhapLy', 'RuiRoTaiChinh', 'KhuyenNghi', 'PhanCong', 'TrangThai'];
  const rows = alerts.value.map(a => [
    a.id,
    a.contractTitle,
    a.partner,
    a.source,
    a.severity,
    a.title,
    a.legalBasis,
    a.financialRisk,
    a.recommendation,
    a.assignedTo,
    a.status
  ].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));

  downloadTextFile(
    `bao-cao-canh-bao-${props.today}.csv`,
    '\uFEFF' + [header.join(','), ...rows].join('\n'),
    'text/csv;charset=utf-8'
  );
  autoNotice.value = 'Đã tải xuống báo cáo cảnh báo (.CSV)!';
  setTimeout(() => autoNotice.value = '', 4000);
}

// Thêm cảnh báo mới thủ công
async function submitNewAlert() {
  if (!newAlert.value.title.trim()) return;

  const contract = props.contracts.find(c => c.id === newAlert.value.contractId);
  const nextId = `ALT-${String(alerts.value.length + 1).padStart(3, '0')}`;
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);

  const item = {
    id: nextId,
    contractId: newAlert.value.contractId,
    contractTitle: contract ? contract.title : 'Hợp đồng ngoài danh mục',
    partner: contract ? contract.partner : 'Đối tác',
    source: newAlert.value.source,
    severity: newAlert.value.severity,
    title: newAlert.value.title.trim(),
    description: newAlert.value.description.trim(),
    legalBasis: newAlert.value.legalBasis.trim() || 'Quy chuẩn tuân thủ hợp đồng',
    financialRisk: newAlert.value.financialRisk.trim() || 'Chưa xác định',
    recommendation: newAlert.value.recommendation.trim() || 'Cần phối hợp rà soát nội bộ',
    status: 'new',
    createdAt: nowStr,
    assignedTo: newAlert.value.assignedTo.trim() || 'Phòng Pháp chế & Tuân thủ'
  };

  alerts.value.unshift(item);
  persistAlerts();
  addModalOpen.value = false;

  // Lưu lên PostgreSQL
  try {
    const res = await fetch('/api/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        alertId: item.id,
        contractId: item.contractId,
        source: item.source,
        severity: item.severity,
        title: item.title,
        financialRisk: item.financialRisk,
        legalBasis: item.legalBasis,
        recommendation: item.recommendation,
        assignedTo: item.assignedTo,
        status: item.status
      })
    });
    if (res.ok) {
      const saved = await res.json();
      if (saved && saved.alertId) item.id = saved.alertId;
      persistAlerts();
      syncFromBackend();
    }
  } catch (e) {
    // Offline
  }

  newAlert.value = {
    contractId: props.contracts.length > 0 ? props.contracts[0].id : '',
    source: 'compliance',
    severity: 'warning',
    title: '',
    description: '',
    legalBasis: '',
    financialRisk: '',
    recommendation: '',
    assignedTo: 'Phòng Pháp chế & Tuân thủ'
  };

  autoNotice.value = `Đã tạo thành công cảnh báo ${item.id}!`;
  setTimeout(() => autoNotice.value = '', 4000);
}

// Thống kê chỉ số cho báo cáo
const summary = computed(() => {
  return calculateExecutiveSummary(props.contracts, alerts.value);
});

// Lọc danh sách cảnh báo
const filteredAlerts = computed(() => {
  return alerts.value.filter(a => {
    if (filterSeverity.value !== 'all' && a.severity !== filterSeverity.value) return false;
    if (filterSource.value !== 'all' && a.source !== filterSource.value) return false;
    if (filterStatus.value !== 'all' && a.status !== filterStatus.value) return false;
    if (filterContract.value !== 'all') {
      const matchC = a.contractId === filterContract.value ||
        (filterContract.value === 'demo-1' && a.contractId === 'HD-2026-001') ||
        (filterContract.value === 'demo-2' && a.contractId === 'HD-2026-002') ||
        (filterContract.value === 'demo-3' && a.contractId === 'HD-2026-003');
      if (!matchC) return false;
    }

    if (searchQuery.value.trim()) {
      const q = searchQuery.value.toLowerCase();
      const matchTitle = a.title.toLowerCase().includes(q);
      const matchDesc = a.description.toLowerCase().includes(q);
      const matchContract = (a.contractTitle || '').toLowerCase().includes(q);
      const matchPartner = (a.partner || '').toLowerCase().includes(q);
      const matchLegal = (a.legalBasis || '').toLowerCase().includes(q);
      if (!matchTitle && !matchDesc && !matchContract && !matchPartner && !matchLegal) return false;
    }
    return true;
  });
});

// In báo cáo (Window.print)
function printReport() {
  window.print();
}
</script>

<template>
  <div class="reports-page">
    <!-- Header giới thiệu Cảnh báo & Báo cáo -->
    <section class="panel wf-intro-panel no-print">
      <div class="section-head">
        <div>
          <div class="wf-badge-tag">
            <span class="wf-code">CẢNH BÁO</span>
            <span>TRUNG TÂM RỦI RO & BÁO CÁO ĐIỀU HÀNH</span>
          </div>
          <h2>Tổng hợp cảnh báo và báo cáo rủi ro hợp đồng</h2>
          <p class="muted">
            Tập hợp các phát hiện rủi ro tuân thủ, sự cố quá hạn tiến độ và biến động pháp luật thành bảng cảnh báo tập trung và báo cáo điều hành toàn diện.
          </p>
        </div>
        <div class="wf-actions">
          <button class="button secondary" @click="runAutoAggregate" :disabled="isAggregating">
            <Sparkles :size="16" /> {{ isAggregating ? 'Đang tổng hợp AI...' : 'Tự động tổng hợp rủi ro' }}
          </button>
          <button
            class="button"
            :class="activeTab === 'report' ? 'primary' : 'secondary'"
            @click="activeTab = activeTab === 'report' ? 'alerts' : 'report'"
          >
            <FileText :size="16" /> {{ activeTab === 'report' ? 'Xem trung tâm cảnh báo' : 'Xem Báo cáo điều hành' }}
          </button>
        </div>
      </div>

      <!-- Thanh gửi Email cảnh báo khẩn -->
      <div class="email-alert-bar">
        <div class="email-input-group">
          <Mail :size="15" />
          <input
            v-model="recipientEmail"
            type="email"
            placeholder="Nhập email nhận cảnh báo khẩn & báo cáo rủi ro (vd: giamdoc@congty.vn)"
            @blur="saveRecipientEmail"
          />
        </div>
        <button
          class="button secondary small-btn"
          :disabled="isSendingEmail"
          @click="sendCriticalEmailAlert"
        >
          <Mail :size="14" /> {{ isSendingEmail ? 'Đang gửi Email...' : 'Gửi Email cảnh báo khẩn' }}
        </button>
      </div>

      <!-- Banner thông báo khi Auto-aggregate -->
      <div v-if="autoNotice" class="auto-scan-banner">
        <Sparkles :size="16" />
        <span>{{ autoNotice }}</span>
      </div>

      <!-- KPI thẻ tổng kết cảnh báo -->
      <div class="reports-kpi-grid">
        <div class="kpi-card" :style="{ borderColor: summary.healthColor }">
          <div class="kpi-header">
            <span>ĐỘ AN TOÀN DANH MỤC</span>
            <ShieldAlert :size="19" :style="{ color: summary.healthColor }" />
          </div>
          <div class="kpi-value" :style="{ color: summary.healthColor }">{{ summary.healthScore }}%</div>
          <div class="kpi-desc font-semibold" :style="{ color: summary.healthColor }">{{ summary.healthStatus }}</div>
        </div>

        <div class="kpi-card has-critical">
          <div class="kpi-header">
            <span>CẢNH BÁO KHẨN CẤP</span>
            <AlertOctagon :size="19" class="text-danger" />
          </div>
          <div class="kpi-value text-danger">{{ summary.criticalCount }}</div>
          <div class="kpi-desc">Vi phạm trần luật định hoặc quá hạn nghĩa vụ trọng yếu</div>
        </div>

        <div class="kpi-card has-warning">
          <div class="kpi-header">
            <span>CẦN LƯU Ý / RÀ SOÁT</span>
            <AlertTriangle :size="19" class="text-warning" />
          </div>
          <div class="kpi-value text-warning">{{ summary.warningCount }}</div>
          <div class="kpi-desc">Sắp đến hạn trong 7 ngày hoặc điều khoản chưa tối ưu</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-header">
            <span>ĐÃ XỬ LÝ / KHẮC PHỤC</span>
            <CheckCircle2 :size="19" class="text-success" />
          </div>
          <div class="kpi-value text-success">{{ summary.resolvedCount }} <small>/ {{ summary.totalAlerts }}</small></div>
          <div class="kpi-desc">Cảnh báo đã được giải quyết hoặc ký phụ lục điều chỉnh</div>
        </div>
      </div>

      <!-- Tab chuyển đổi chế độ xem -->
      <div class="tab-switcher">
        <button
          class="tab-btn"
          :class="{ active: activeTab === 'alerts' }"
          @click="activeTab = 'alerts'"
        >
          <ShieldAlert :size="16" />
          Trung tâm cảnh báo ({{ alerts.length }})
        </button>
        <button
          class="tab-btn"
          :class="{ active: activeTab === 'report' }"
          @click="activeTab = 'report'"
        >
          <FileText :size="16" />
          Báo cáo điều hành pháp chế (Executive Dossier)
        </button>
      </div>
    </section>

    <!-- ==================== VIEW 1: TRUNG TÂM CẢNH BÁO ==================== -->
    <div v-if="activeTab === 'alerts'" class="alerts-view">
      <!-- Toolbar lọc -->
      <div class="controls-bar panel">
        <div class="filter-row-top">
          <label class="search">
            <Search :size="17" />
            <input v-model="searchQuery" placeholder="Tìm cảnh báo, hợp đồng, đối tác, căn cứ pháp lý..." />
          </label>

          <!-- Lọc mức độ nghiêm trọng -->
          <select v-model="filterSeverity" class="filter-select">
            <option value="all">Tất cả mức độ</option>
            <option value="critical">Khẩn cấp ({{ alerts.filter(a => a.severity === 'critical').length }})</option>
            <option value="warning">Cảnh báo ({{ alerts.filter(a => a.severity === 'warning').length }})</option>
            <option value="info">Nhắc nhở ({{ alerts.filter(a => a.severity === 'info').length }})</option>
          </select>

          <!-- Lọc nguồn cảnh báo -->
          <select v-model="filterSource" class="filter-select">
            <option value="all">Tất cả nguồn</option>
            <option v-for="s in alertSources" :key="s.id" :value="s.id">
              {{ s.name }}
            </option>
          </select>

          <!-- Lọc trạng thái -->
          <select v-model="filterStatus" class="filter-select">
            <option value="all">Tất cả trạng thái</option>
            <option value="new">Mới phát hiện</option>
            <option value="in_progress">Đang xử lý</option>
            <option value="resolved">Đã khắc phục</option>
          </select>

          <button class="button secondary small-btn" @click="addModalOpen = true">
            <Plus :size="15" /> Tạo cảnh báo mới
          </button>

          <button class="icon-button" title="Khôi phục dữ liệu mẫu" @click="resetAlerts">
            <RotateCcw :size="17" />
          </button>
        </div>
      </div>

      <!-- Danh sách thẻ cảnh báo -->
      <div class="alerts-list">
        <div v-if="!filteredAlerts.length" class="panel empty-state">
          <CheckCircle2 :size="36" class="text-success" />
          <h3>Không có cảnh báo nào trong điều kiện lọc</h3>
          <p class="muted">Tất cả hợp đồng đang ở trạng thái an toàn hoặc chưa phát hiện rủi ro mới.</p>
        </div>

        <article
          v-for="alt in filteredAlerts"
          :key="alt.id"
          class="panel alert-card"
          :class="{
            'sev-critical': alt.severity === 'critical',
            'sev-warning': alt.severity === 'warning',
            'sev-info': alt.severity === 'info',
            'is-resolved': alt.status === 'resolved'
          }"
        >
          <div class="alert-card-top">
            <div class="alert-meta-tags">
              <span class="alert-id">{{ alt.id }}</span>

              <!-- Badge mức độ nghiêm trọng -->
              <span
                class="severity-badge"
                :style="{
                  color: alertSeverities.find(s => s.id === alt.severity)?.color,
                  backgroundColor: alertSeverities.find(s => s.id === alt.severity)?.bg
                }"
              >
                <AlertOctagon v-if="alt.severity === 'critical'" :size="13" />
                <AlertTriangle v-else-if="alt.severity === 'warning'" :size="13" />
                <Info v-else :size="13" />
                <b>{{ alertSeverities.find(s => s.id === alt.severity)?.name }}</b>
              </span>

              <!-- Badge nguồn phát hiện -->
              <span
                class="source-badge"
                :style="{ color: alertSources.find(s => s.id === alt.source)?.color }"
              >
                {{ alertSources.find(s => s.id === alt.source)?.name }}
              </span>

              <!-- Badge trạng thái giải quyết -->
              <span class="status-tag" :class="'status-' + alt.status">
                {{ alt.status === 'new' ? 'Mới phát hiện' : (alt.status === 'in_progress' ? 'Đang xử lý' : 'Đã giải quyết') }}
              </span>
            </div>

            <div class="alert-time">
              <small>{{ alt.createdAt }}</small>
            </div>
          </div>

          <h3 class="alert-title">{{ alt.title }}</h3>
          <p class="alert-desc">{{ alt.description }}</p>

          <div class="alert-info-grid">
            <div class="info-row">
              <span class="info-lbl"><Building2 :size="13" /> Hợp đồng liên quan:</span>
              <span class="info-val"><b>{{ alt.contractTitle }}</b> ({{ alt.partner }})</span>
            </div>

            <div class="info-row">
              <span class="info-lbl"><FileText :size="13" /> Căn cứ pháp lý:</span>
              <span class="info-val text-law">{{ alt.legalBasis }}</span>
            </div>

            <div v-if="alt.financialRisk" class="info-row">
              <span class="info-lbl"><DollarSign :size="13" /> Rủi ro tài chính:</span>
              <span class="info-val text-risk font-semibold">{{ alt.financialRisk }}</span>
            </div>

            <div class="info-row">
              <span class="info-lbl"><User :size="13" /> Phân công xử lý:</span>
              <span class="info-val">{{ alt.assignedTo }}</span>
            </div>
          </div>

          <!-- Khuyến nghị giải pháp -->
          <div class="recommendation-box">
            <b>Đề xuất giải pháp khắc phục:</b> {{ alt.recommendation }}
          </div>

          <!-- Footer hành động -->
          <div class="alert-card-footer">
            <div class="footer-status-actions">
              <span class="muted-label">Chuyển trạng thái:</span>
              <button
                class="btn-status-toggle"
                :class="{ active: alt.status === 'new' }"
                @click="setAlertStatus(alt, 'new')"
              >
                Mới
              </button>
              <button
                class="btn-status-toggle"
                :class="{ active: alt.status === 'in_progress' }"
                @click="setAlertStatus(alt, 'in_progress')"
              >
                Đang xử lý
              </button>
              <button
                class="btn-status-toggle btn-resolve"
                :class="{ active: alt.status === 'resolved' }"
                @click="setAlertStatus(alt, 'resolved')"
              >
                <CheckCircle2 :size="13" /> Đã khắc phục
              </button>
            </div>

            <button class="icon-button text-danger" title="Xóa cảnh báo" @click="deleteAlert(alt.id)">
              <Trash2 :size="15" />
            </button>
          </div>
        </article>
      </div>
    </div>

    <!-- ==================== VIEW 2: BÁO CÁO ĐIỀU HÀNH PHÁP CHẾ ==================== -->
    <div v-else-if="activeTab === 'report'" class="executive-report-view">
      <div class="report-toolbar no-print">
        <button class="button primary" @click="printReport">
          <Printer :size="16" /> In báo cáo / Xuất PDF
        </button>
        <button class="button secondary" @click="downloadAlertsCsv">
          <Download :size="16" /> Tải dữ liệu báo cáo (.CSV)
        </button>
      </div>

      <!-- Bản in văn bản báo cáo chính thức -->
      <article class="panel dossier-document">
        <div class="dossier-header">
          <div class="header-left">
            <div class="org-name">LEGALFLOW ENTERPRISE SYSTEM</div>
            <div class="sub-org">PHÒNG PHÁP CHẾ & QUẢN TRỊ RỦI RO HỢP ĐỒNG</div>
            <div class="doc-code">Số: 12/BC-PC/2026</div>
          </div>
          <div class="header-right">
            <div><b>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</b></div>
            <div><i>Độc lập – Tự do – Hạnh phúc</i></div>
            <div class="doc-date">Hà Nội, ngày {{ today.split('-')[2] }} tháng {{ today.split('-')[1] }} năm {{ today.split('-')[0] }}</div>
          </div>
        </div>

        <div class="dossier-title-block">
          <h1 class="dossier-title">BÁO CÁO ĐIỀU HÀNH TỔNG HỢP</h1>
          <h2 class="dossier-subtitle">RÀ SOÁT RỦI RO PHÁP LÝ & TIẾN ĐỘ THỜI HẠN DANH MỤC HỢP ĐỒNG</h2>
          <div class="dossier-meta">
            <span><b>Người lập báo cáo:</b> Bộ phận Pháp chế & Quản lý Tuân thủ</span>
            <span><b>Kính gửi:</b> Ban Giám đốc & Hội đồng Quản trị</span>
          </div>
        </div>

        <!-- Phần I: Tổng quan sức khỏe danh mục -->
        <section class="dossier-section">
          <h3 class="section-heading">I. TỔNG QUAN SỨC KHỎE PHÁP LÝ DANH MỤC HỢP ĐỒNG</h3>
          <p class="dossier-p">
            {{ aiExecutiveSummary || 'Căn cứ kết quả đối chiếu dữ liệu tự động từ hệ thống rà soát checklist tuân thủ và hệ thống giám sát tiến độ thời hạn & nghĩa vụ, Phòng Pháp chế tổng hợp hiện trạng danh mục hợp đồng đang có hiệu lực như sau:' }}
          </p>

          <div class="dossier-summary-box">
            <div class="sum-item">
              <span class="sum-lbl">Tổng số hợp đồng:</span>
              <span class="sum-num">{{ summary.totalContracts }}</span>
            </div>
            <div class="sum-item">
              <span class="sum-lbl">Chỉ số an toàn danh mục:</span>
              <span class="sum-num" :style="{ color: summary.healthColor }">{{ summary.healthScore }} / 100</span>
            </div>
            <div class="sum-item">
              <span class="sum-lbl">Vụ việc khẩn cấp (Critical):</span>
              <span class="sum-num text-danger">{{ summary.criticalCount }}</span>
            </div>
            <div class="sum-item">
              <span class="sum-lbl">Hợp đồng cần lưu ý (Warning):</span>
              <span class="sum-num text-warning">{{ summary.warningCount }}</span>
            </div>
          </div>
        </section>

        <!-- Phần II: Danh sách các vụ việc rủi ro trọng điểm -->
        <section class="dossier-section">
          <h3 class="section-heading">II. CÁC ĐIỂM NÓNG RỦI RO CẦN XỬ LÝ KHẨN CẤP</h3>
          <p class="dossier-p">
            Danh sách các hợp đồng ghi nhận vi phạm trần luật định hoặc quá hạn nghĩa vụ có khả năng gây thiệt hại tài chính hoặc tranh chấp pháp lý:
          </p>

          <table class="dossier-table">
            <thead>
              <tr>
                <th style="width: 80px;">MÃ SỰ VIỆC</th>
                <th>HỢP ĐỒNG & ĐỐI TÁC</th>
                <th>RỦI RO PHÁT HIỆN</th>
                <th>CĂN CỨ PHÁP LÝ</th>
                <th>THIỆT HẠI ƯỚC TÍNH</th>
                <th>TRẠNG THÁI</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="a in alerts.filter(x => x.severity === 'critical' || x.severity === 'warning')" :key="a.id">
                <td><b>{{ a.id }}</b></td>
                <td>
                  <b>{{ a.contractTitle }}</b><br>
                  <small>{{ a.partner }}</small>
                </td>
                <td>
                  <span :class="a.severity === 'critical' ? 'text-danger font-bold' : 'text-warning font-semibold'">
                    {{ a.title }}
                  </span>
                  <div class="table-rec"><i>Đề xuất:</i> {{ a.recommendation }}</div>
                </td>
                <td><small>{{ a.legalBasis }}</small></td>
                <td class="text-risk font-bold">{{ a.financialRisk || '—' }}</td>
                <td>
                  <span class="status-tag" :class="'status-' + a.status">
                    {{ a.status === 'new' ? 'Mới' : (a.status === 'in_progress' ? 'Đang xử lý' : 'Đã xong') }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        <!-- Phần III: Kế hoạch hành động kiến nghị Ban Giám đốc -->
        <section class="dossier-section">
          <h3 class="section-heading">III. ĐỀ XUẤT KẾ HOẠCH HÀNH ĐỘNG TRONG 30 NGÀY TỚI</h3>
          <ol v-if="aiActionPlan.length" class="action-plan-list">
            <li v-for="(plan, idx) in aiActionPlan" :key="idx">
              <b>{{ plan.title }}:</b> {{ plan.detail }}
            </li>
          </ol>
          <ol v-else class="action-plan-list">
            <li>
              <b>Đàm phán sửa đổi điều khoản phạt vi phạm (Hợp đồng Alpha):</b> Khẩn trương làm việc với Công ty CP Công nghệ Alpha để ký Phụ lục sửa đổi mức phạt hợp đồng từ 10% xuống 8% theo đúng Điều 301 Luật Thương mại 2005.
            </li>
            <li>
              <b>Giải ngân thanh toán chậm (Hợp đồng Mạng VN):</b> Đôn đốc Phòng Kế toán giải quyết dứt điểm khoản phí dịch vụ 25.000.000 VNĐ đang quá hạn nhằm tránh phát sinh lãi phạt chậm trả và duy trì SLA bảo trì mạng.
            </li>
            <li>
              <b>Quyết định tái ký / chấm dứt trước hạn 01/12/2026:</b> Ban Mua sắm và Khối Công nghệ cần hoàn tất đánh giá chất lượng dịch vụ bảo trì hạ tầng trước 20/11/2026 để kịp gửi công văn thông báo, tránh bị tự động gia hạn hợp đồng cả năm 2027.
            </li>
            <li>
              <b>Chuẩn hóa cơ chế cảnh báo tự động:</b> Duy trì luồng dữ liệu liên thông giữa kiểm tra tuân thủ, giám sát hạn nghĩa vụ và trung tâm báo cáo để gửi thông báo tự động qua Email trước 07 ngày đối với mọi mốc hạn.
            </li>
          </ol>
        </section>

        <!-- Chữ ký người lập báo cáo -->
        <div class="dossier-signatures">
          <div class="sig-block">
            <b>PHÊ DUYỆT BAN GIÁM ĐỐC</b><br>
            <small>(Ký và ghi rõ họ tên)</small>
          </div>
          <div class="sig-block">
            <b>NGƯỜI LẬP BÁO CÁO</b><br>
            <div class="sig-space"></div>
            <b>Phòng Pháp chế & Tuân thủ</b><br>
            <small>Bộ phận Quản lý Tuân thủ & Giám sát Rủi ro</small>
          </div>
        </div>
      </article>
    </div>

    <!-- Modal tạo cảnh báo mới -->
    <Teleport to="body">
      <div v-if="addModalOpen" class="modal-backdrop" @click.self="addModalOpen = false">
        <div class="modal">
          <div class="section-head">
            <div>
              <span class="eyebrow">TRUNG TÂM CẢNH BÁO RỦI RO</span>
              <h2>Tạo cảnh báo rủi ro mới</h2>
            </div>
            <button class="icon-button" @click="addModalOpen = false">✕</button>
          </div>

          <form @submit.prevent="submitNewAlert">
            <label>
              <span>Hợp đồng liên quan:</span>
              <select v-model="newAlert.contractId" required>
                <option v-for="c in contracts" :key="c.id" :value="c.id">
                  {{ c.title }} ({{ c.partner }})
                </option>
              </select>
            </label>

            <label>
              <span>Tiêu đề cảnh báo:</span>
              <input v-model="newAlert.title" required placeholder="Ví dụ: Thiếu điều khoản bồi thường thiệt hại thực tế..." />
            </label>

            <div class="form-grid">
              <label>
                <span>Mức độ nghiêm trọng:</span>
                <select v-model="newAlert.severity">
                  <option v-for="s in alertSeverities" :key="s.id" :value="s.id">
                    {{ s.name }} — {{ s.desc }}
                  </option>
                </select>
              </label>

              <label>
                <span>Nguồn phát hiện:</span>
                <select v-model="newAlert.source">
                  <option v-for="src in alertSources" :key="src.id" :value="src.id">
                    {{ src.name }}
                  </option>
                </select>
              </label>
            </div>

            <label>
              <span>Căn cứ pháp lý / Điều khoản:</span>
              <input v-model="newAlert.legalBasis" placeholder="Ví dụ: Điều 302 Luật Thương mại 2005..." />
            </label>

            <label>
              <span>Mô tả chi tiết rủi ro:</span>
              <textarea v-model="newAlert.description" rows="2" placeholder="Giải thích hậu quả pháp lý hoặc nguy cơ tranh chấp..."></textarea>
            </label>

            <div class="form-grid">
              <label>
                <span>Thiệt hại / Rủi ro tài chính:</span>
                <input v-model="newAlert.financialRisk" placeholder="Ví dụ: 50.000.000 VNĐ hoặc Vô hiệu điều khoản" />
              </label>

              <label>
                <span>Người phụ trách xử lý:</span>
                <input v-model="newAlert.assignedTo" placeholder="Ví dụ: Phòng Pháp chế & Tuân thủ..." />
              </label>
            </div>

            <label>
              <span>Đề xuất giải pháp khắc phục:</span>
              <textarea v-model="newAlert.recommendation" rows="2" placeholder="Biện pháp xử lý: Ký phụ lục, gửi công văn, thanh toán ngay..."></textarea>
            </label>

            <div class="form-actions">
              <button type="button" class="button secondary" @click="addModalOpen = false">Hủy</button>
              <button type="submit" class="button primary">Lưu cảnh báo</button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.reports-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.wf-intro-panel {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-left: 4px solid #b37728;
}

.wf-badge-tag {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: rgba(245, 158, 11, 0.12);
  color: #fbbf24;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 700;
  margin-bottom: 8px;
}

.wf-code {
  background: rgba(245, 158, 11, 0.25);
  color: white;
  padding: 2px 6px;
  border-radius: 4px;
}

.wf-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.email-alert-bar {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 14px;
  padding: 10px 12px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid var(--color-border);
  border-radius: 8px;
}

.email-input-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 240px;
  color: var(--color-text-muted);
}

.email-input-group input {
  flex: 1;
  background: transparent;
  border: 0;
  color: var(--color-text-main);
  font-size: 12px;
  outline: none;
}

.auto-scan-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  background: rgba(59, 130, 246, 0.12);
  border: 1px solid rgba(59, 130, 246, 0.25);
  color: #93c5fd;
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 12px;
  margin-bottom: 16px;
  animation: fadeIn 0.3s ease;
}

.reports-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 15px;
  margin-top: 18px;
}

.kpi-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.kpi-card.has-critical {
  border-color: rgba(239, 68, 68, 0.4);
  background: rgba(239, 68, 68, 0.12);
}

.kpi-card.has-warning {
  border-color: rgba(245, 158, 11, 0.4);
  background: rgba(245, 158, 11, 0.12);
}

.kpi-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 10px;
  font-weight: 600;
  color: #7b889b;
  letter-spacing: 0.5px;
}

.kpi-value {
  font-size: 26px;
  font-weight: 700;
  line-height: 1.2;
}

.kpi-value small {
  font-size: 14px;
  color: #8b98aa;
  font-weight: 500;
  display: inline;
}

.kpi-desc {
  font-size: 10px;
  color: #8592a6;
  line-height: 1.4;
}

.font-semibold { font-weight: 600; }
.font-bold { font-weight: 700; }

.tab-switcher {
  display: flex;
  gap: 10px;
  border-top: 1px solid #edf1f7;
  padding-top: 14px;
  margin-top: 16px;
}

.tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 16px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: rgba(255, 255, 255, 0.05);
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 500;
  transition: all 0.2s ease;
}

.tab-btn.active {
  background: #2864dd;
  color: white;
  border-color: #2864dd;
  font-weight: 600;
}

/* Controls bar */
.controls-bar {
  margin-bottom: 14px;
}

.filter-row-top {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
}

.filter-row-top .search {
  flex: 1;
  min-width: 240px;
}

.filter-select {
  font-size: 11px;
}

.small-btn {
  padding: 6px 12px;
  min-height: 36px;
}

/* Alert cards */
.alerts-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.alert-card {
  border-left: 4px solid #cbd5e1;
  transition: all 0.2s ease;
}

.alert-card.sev-critical {
  border-left-color: #e11d48;
}

.alert-card.sev-warning {
  border-left-color: #d97706;
}

.alert-card.sev-info {
  border-left-color: #2563eb;
}

.alert-card.is-resolved {
  opacity: 0.82;
  background: var(--color-surface);
  border-left-color: #34d399;
}

.alert-card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 10px;
}

.alert-meta-tags {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.alert-id {
  font-size: 10px;
  font-weight: 700;
  background: rgba(255, 255, 255, 0.06);
  color: #38bdf8;
  padding: 2px 6px;
  border-radius: 4px;
}

.severity-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  padding: 4px 10px;
  border-radius: 6px;
  font-weight: 700;
  border: 1px solid currentColor;
}

.severity-badge b {
  color: inherit !important;
  font-weight: 700 !important;
}

.source-badge {
  font-size: 10.5px;
  background: rgba(255, 255, 255, 0.08) !important;
  border: 1px solid rgba(255, 255, 255, 0.12) !important;
  padding: 3px 8px;
  border-radius: 6px;
  font-weight: 600;
}

.status-tag {
  font-size: 10px;
  padding: 3px 8px;
  border-radius: 6px;
  font-weight: 600;
}

.status-new {
  background: rgba(239, 68, 68, 0.18) !important;
  color: #fca5a5 !important;
  border: 1px solid rgba(239, 68, 68, 0.35) !important;
}

.status-in_progress {
  background: rgba(56, 189, 248, 0.18) !important;
  color: #38bdf8 !important;
  border: 1px solid rgba(56, 189, 248, 0.35) !important;
}

.status-resolved {
  background: rgba(16, 185, 129, 0.18) !important;
  color: #34d399 !important;
  border: 1px solid rgba(16, 185, 129, 0.35) !important;
}

.alert-time {
  font-size: 11px;
  color: #94a3b8 !important;
}

.alert-title {
  font-size: 15px;
  font-weight: 600;
  color: #f8fafc !important;
  margin: 0 0 6px;
}

.alert-desc {
  font-size: 12.5px;
  color: #cbd5e1 !important;
  line-height: 1.6;
  margin: 0 0 12px;
}

.alert-info-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 10px 16px;
  background: rgba(255, 255, 255, 0.03) !important;
  border: 1px solid var(--color-border);
  padding: 12px 14px;
  border-radius: 8px;
  font-size: 11px;
  margin-bottom: 12px;
}

.info-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.info-lbl {
  display: flex;
  align-items: center;
  gap: 5px;
  color: #94a3b8 !important;
  font-size: 11px;
}

.info-val {
  color: #f8fafc !important;
  font-size: 12px;
}

.info-val b {
  color: #ffffff !important;
}

.text-law { color: #38bdf8 !important; font-weight: 600; }
.text-risk { color: #fca5a5 !important; }

.recommendation-box {
  background: rgba(245, 158, 11, 0.12) !important;
  border-left: 3px solid #fbbf24 !important;
  padding: 10px 14px !important;
  border-radius: 0 8px 8px 0;
  font-size: 12px;
  color: #fde68a !important;
  margin-bottom: 12px;
  line-height: 1.6;
}

.recommendation-box b {
  color: #fbbf24 !important;
}

.alert-card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-top: 1px solid var(--color-border);
  padding-top: 12px;
  font-size: 11px;
}

.footer-status-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.muted-label {
  font-size: 11px;
  color: #94a3b8 !important;
}

.btn-status-toggle {
  background: rgba(255, 255, 255, 0.08) !important;
  border: 1px solid rgba(255, 255, 255, 0.16) !important;
  border-radius: 6px;
  padding: 5px 12px;
  font-size: 11px;
  font-weight: 500;
  color: #f1f5f9 !important;
  cursor: pointer;
  transition: all 0.2s ease;
}

.btn-status-toggle:hover {
  background: rgba(255, 255, 255, 0.18) !important;
  color: #ffffff !important;
}

.btn-status-toggle.active {
  background: var(--color-primary) !important;
  color: #ffffff !important;
  border-color: var(--color-primary) !important;
  font-weight: 600;
  box-shadow: 0 0 10px var(--color-primary-glow) !important;
}

.btn-status-toggle.btn-resolve.active {
  background: #10b981 !important;
  border-color: #34d399 !important;
  box-shadow: 0 0 10px rgba(16, 185, 129, 0.3) !important;
}

/* Dossier Document (Executive Report) */
.report-toolbar {
  display: flex;
  gap: 12px;
  margin-bottom: 16px;
}

.dossier-document {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  padding: 40px 50px;
  border-radius: 12px;
  box-shadow: var(--shadow-md);
  font-family: inherit;
  color: var(--color-text-main);
}

.dossier-header {
  display: flex;
  justify-content: space-between;
  border-bottom: 2px solid #1e293b;
  padding-bottom: 16px;
  margin-bottom: 24px;
}

.org-name {
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.5px;
  color: #0f172a;
}

.sub-org {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-muted);
}

.doc-code {
  font-size: 10px;
  color: #64748b;
  margin-top: 4px;
}

.header-right {
  text-align: center;
  font-size: 11px;
}

.doc-date {
  font-size: 10px;
  margin-top: 6px;
}

.dossier-title-block {
  text-align: center;
  margin: 30px 0;
}

.dossier-title {
  font-size: 22px;
  font-weight: 800;
  color: #0f172a;
  margin-bottom: 4px;
}

.dossier-subtitle {
  font-size: 13px;
  font-weight: 600;
  color: #2864dd;
  letter-spacing: 0.3px;
  margin-bottom: 16px;
}

.dossier-meta {
  display: flex;
  justify-content: center;
  gap: 25px;
  font-size: 11px;
  color: var(--color-text-muted);
  background: var(--color-surface);
  padding: 8px 16px;
  border-radius: 6px;
  display: inline-flex;
}

.dossier-section {
  margin-bottom: 28px;
}

.section-heading {
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
  border-left: 3px solid #2864dd;
  padding-left: 10px;
  margin-bottom: 12px;
}

.dossier-p {
  font-size: 12px;
  line-height: 1.8;
  color: #334155;
  margin-bottom: 14px;
}

.dossier-summary-box {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  padding: 16px;
  margin-bottom: 16px;
}

.sum-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sum-lbl {
  font-size: 10px;
  color: #64748b;
}

.sum-num {
  font-size: 20px;
  font-weight: 700;
}

.dossier-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11px;
  margin-top: 10px;
}

.dossier-table th {
  background: rgba(255, 255, 255, 0.05);
  color: var(--color-text-main);
  font-weight: 600;
  padding: 10px;
  text-align: left;
  border: 1px solid #cbd5e1;
}

.dossier-table td {
  padding: 10px;
  border: 1px solid var(--color-border);
  vertical-align: top;
  line-height: 1.5;
}

.table-rec {
  margin-top: 4px;
  font-size: 10px;
  color: #38bdf8;
}

.action-plan-list {
  padding-left: 20px;
  font-size: 12px;
  line-height: 1.9;
  color: #334155;
}

.dossier-signatures {
  display: flex;
  justify-content: space-between;
  margin-top: 40px;
  padding-top: 20px;
}

.sig-block {
  text-align: center;
  font-size: 11px;
  min-width: 200px;
}

.sig-space {
  height: 60px;
}

.text-danger { color: #e11d48; }
.text-warning { color: #d97706; }
.text-success { color: #34d399; }

.empty-state {
  text-align: center;
  padding: 40px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

@media print {
  .no-print, .sidebar, .topbar, footer {
    display: none !important;
  }
  main {
    margin-left: 0 !important;
    width: 100% !important;
  }
  .dossier-document {
    box-shadow: none;
    padding: 0;
  }
}

@media (max-width: 900px) {
  .reports-kpi-grid, .dossier-summary-box {
    grid-template-columns: repeat(2, 1fr);
  }
  .dossier-document {
    padding: 24px;
  }
}

@media (max-width: 600px) {
  .reports-kpi-grid, .dossier-summary-box {
    grid-template-columns: 1fr;
  }
  .dossier-header {
    flex-direction: column;
    gap: 12px;
  }
}
</style>
