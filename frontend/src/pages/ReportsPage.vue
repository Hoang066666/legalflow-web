<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import {
  ShieldAlert,
  AlertOctagon,
  AlertTriangle,
  Info,
  CheckCircle2,
  Search,
  Plus,
  Sparkles,
  Printer,
  Download,
  RefreshCw,
  Building2,
  DollarSign,
  FileText,
  User,
  Edit2,
  Trash2,
  Mail,
  FolderOpen,
  GitMerge
} from 'lucide-vue-next';
import ConfirmModal from '../components/ConfirmModal.vue';
import {
  alertSeverities,
  alertSources,
  autoAggregateAlertsFromWorkflows,
  calculateExecutiveSummary
} from '../data/reports.js';
import { apiRequest, executeWorkflow, canEditFinance, authState } from '../utils/apiClient.js';
import { downloadTextFile } from '../utils/n8nClient.js';
import { todayVN } from '../utils/contracts.js';

const props = defineProps({
  contracts: {
    type: Array,
    default: () => []
  },
  today: {
    type: String,
    default: () => todayVN()
  }
});

const emit = defineEmits(['navigate', 'open-contract']);

// PostgreSQL Single Source of Truth
const alerts = ref([]);
const isLoadingAlerts = ref(false);
const alertsError = ref('');
const actionError = ref('');
const aggregateError = ref('');
const activeTab = ref('alerts'); // 'alerts' | 'report'
const backendSummary = ref(null);

// Bộ lọc
const filterSeverity = ref('all');
const filterSource = ref('all');
const filterStatus = ref('all');
const filterContract = ref('all');
const searchQuery = ref('');

// Modal state & Email notification state
const addModalOpen = ref(false);
const isCreatingAlert = ref(false);
const editAlertModalOpen = ref(false);
const isSavingEditAlert = ref(false);
const autoNotice = ref('');
const isAggregating = ref(false);
const isSendingEmail = ref(false);
const emailStorageKey = 'legalflow-alert-email-v1';
const recipientEmail = ref(localStorage.getItem(emailStorageKey) || '');

const aiExecutiveSummary = ref('');
const aiActionPlan = ref([]);

const confirmDeleteState = ref({
  open: false,
  target: null,
  loading: false,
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

// Form chỉnh sửa / gán người xử lý
const editingAlert = ref({
  id: '',
  contractId: '',
  source: 'compliance',
  severity: 'warning',
  title: '',
  description: '',
  legalBasis: '',
  financialRisk: '',
  recommendation: '',
  assignedTo: '',
  status: 'new',
});

watch(() => props.contracts, (newList) => {
  if (newList && newList.length > 0 && !newAlert.value.contractId) {
    newAlert.value.contractId = newList[0].id;
  }
}, { immediate: true });

function saveRecipientEmail() {
  try {
    localStorage.setItem(emailStorageKey, recipientEmail.value.trim());
  } catch {}
}

function mapAlertRow(row) {
  return {
    id: row.alertId || (row.id ? `ALT-${row.id}` : `ALT-${Date.now()}`),
    dbId: row.id,
    contractId: row.contractId || '',
    contractTitle: row.contractTitle || (row.contractId ? 'Hợp đồng' : 'Cảnh báo hệ thống'),
    partner: row.partner || 'Nội bộ',
    source: row.source || 'compliance',
    severity: row.severity || 'warning',
    title: row.title || '',
    description: row.description || '',
    legalBasis: row.legalBasis || '',
    financialRisk: row.financialRisk || '',
    recommendation: row.recommendation || '',
    status: row.status || 'new',
    createdAt: row.createdAt || '',
    assignedTo: row.assignedTo || 'Phòng Pháp chế & Tuân thủ'
  };
}

// Đồng bộ trực tiếp từ PostgreSQL (danh sách rỗng [] cập nhật giao diện về [])
async function syncFromBackend(silent = false) {
  if (!silent) {
    isLoadingAlerts.value = true;
    alertsError.value = '';
  }
  try {
    const [dbRows, summaryRes] = await Promise.all([
      apiRequest('/api/alerts'),
      apiRequest('/api/reports/summary').catch(() => null),
    ]);
    alerts.value = Array.isArray(dbRows) ? dbRows.map(mapAlertRow) : [];
    if (summaryRes && typeof summaryRes.healthScore === 'number') {
      backendSummary.value = summaryRes;
    }
    alertsError.value = '';
  } catch (err) {
    if (!silent) {
      alertsError.value = err.message || 'Không thể tải danh sách cảnh báo.';
    }
  } finally {
    if (!silent) {
      isLoadingAlerts.value = false;
    }
  }
}

let reportPollTimer = null;
onMounted(() => {
  syncFromBackend();
  reportPollTimer = setInterval(() => {
    if (!document.hidden && !isAggregating.value && !isCreatingAlert.value && !isSavingEditAlert.value) {
      syncFromBackend(true);
    }
  }, 8000);
});

onUnmounted(() => {
  if (reportPollTimer) clearInterval(reportPollTimer);
});

// Cập nhật trạng thái cảnh báo trực tiếp lên PostgreSQL
async function setAlertStatus(alertItem, newStatus) {
  if (!canEditFinance.value) return;
  actionError.value = '';
  const prevStatus = alertItem.status;
  alertItem.status = newStatus;

  try {
    const targetId = alertItem.id || alertItem.dbId;
    await apiRequest(`/api/alerts/${encodeURIComponent(targetId)}`, {
      method: 'PATCH',
      body: { status: newStatus }
    });
    await syncFromBackend(true);
  } catch (err) {
    alertItem.status = prevStatus;
    actionError.value = `Không thể cập nhật trạng thái cảnh báo: ${err.message}`;
  }
}

// Mở modal sửa & phân công xử lý cảnh báo
function openEditAlertModal(alt) {
  if (!canEditFinance.value) return;
  actionError.value = '';
  editingAlert.value = {
    id: alt.id || alt.dbId,
    contractId: alt.contractId || '',
    source: alt.source || 'compliance',
    severity: alt.severity || 'warning',
    title: alt.title || '',
    description: alt.description || '',
    legalBasis: alt.legalBasis || '',
    financialRisk: alt.financialRisk || '',
    recommendation: alt.recommendation || '',
    assignedTo: alt.assignedTo || '',
    status: alt.status || 'new',
  };
  editAlertModalOpen.value = true;
}

async function saveEditedAlert() {
  if (!canEditFinance.value || isSavingEditAlert.value || !editingAlert.value.id) return;
  isSavingEditAlert.value = true;
  actionError.value = '';
  try {
    await apiRequest(`/api/alerts/${encodeURIComponent(editingAlert.value.id)}`, {
      method: 'PATCH',
      body: {
        severity: editingAlert.value.severity,
        source: editingAlert.value.source,
        title: editingAlert.value.title.trim(),
        description: editingAlert.value.description.trim(),
        legalBasis: editingAlert.value.legalBasis.trim(),
        financialRisk: editingAlert.value.financialRisk.trim(),
        recommendation: editingAlert.value.recommendation.trim(),
        assignedTo: editingAlert.value.assignedTo.trim(),
        status: editingAlert.value.status,
      }
    });
    editAlertModalOpen.value = false;
    await syncFromBackend(true);
    autoNotice.value = `Đã cập nhật cảnh báo ${editingAlert.value.id}.`;
  } catch (err) {
    actionError.value = `Không thể lưu cập nhật cảnh báo: ${err.message}`;
  } finally {
    isSavingEditAlert.value = false;
  }
}

function promptDeleteAlert(alt) {
  if (!canEditFinance.value) return;
  confirmDeleteState.value = {
    open: true,
    target: alt,
    loading: false,
  };
}

async function confirmDeleteAlert() {
  const target = confirmDeleteState.value.target;
  if (!target || !canEditFinance.value) return;
  confirmDeleteState.value.loading = true;
  actionError.value = '';
  try {
    const targetId = target.id || target.dbId;
    await apiRequest(`/api/alerts/${encodeURIComponent(targetId)}`, {
      method: 'DELETE',
    });
    alerts.value = alerts.value.filter(a => a.id !== target.id);
    confirmDeleteState.value.open = false;
    autoNotice.value = `Đã xóa cảnh báo "${target.title}".`;
    await syncFromBackend(true);
  } catch (err) {
    actionError.value = `Không thể xóa cảnh báo: ${err.message}`;
  } finally {
    confirmDeleteState.value.loading = false;
  }
}

async function loadRealObligationsAndCompliance() {
  const obligationsList = await apiRequest('/api/obligations').catch(() => []);
  const complianceResults = {};
  for (const c of props.contracts.slice(0, 20)) {
    const res = await apiRequest(`/api/compliance/${encodeURIComponent(c.id)}`).catch(() => null);
    if (res && res.evaluations && Object.keys(res.evaluations).length > 0) {
      complianceResults[c.id] = { results: res.evaluations };
    }
  }
  return { obligationsList: Array.isArray(obligationsList) ? obligationsList : [], complianceResults };
}

// Tự động tổng hợp cảnh báo & biên soạn báo cáo AI qua n8n WF12
async function runAutoAggregate() {
  if (isAggregating.value || !canEditFinance.value) return;
  isAggregating.value = true;
  aggregateError.value = '';
  actionError.value = '';
  autoNotice.value = 'Đang tổng hợp dữ liệu rủi ro và cập nhật báo cáo điều hành...';

  try {
    const { obligationsList, complianceResults } = await loadRealObligationsAndCompliance();
    const res = await executeWorkflow('WF12', {
      contracts: props.contracts,
      obligations: obligationsList,
      complianceResults,
      today: props.today,
      recipientEmail: recipientEmail.value.trim() || undefined,
      sendEmail: false
    });

    if (res && Array.isArray(res.alerts)) {
      if (res.executiveSummary || Array.isArray(res.actionPlan30Days)) {
        aiExecutiveSummary.value = res.executiveSummary || '';
        aiActionPlan.value = Array.isArray(res.actionPlan30Days) ? res.actionPlan30Days : [];
      }
      await syncFromBackend(true);
      const mailSuffix = res.emailNotification?.sent ? ` Đã gửi Email tới ${res.emailNotification.recipient}.` : '';
      autoNotice.value = `Đã hoàn tất tổng hợp ${res.alerts.length} cảnh báo & cập nhật Báo cáo điều hành!${mailSuffix}`;
    } else {
      throw new Error('Không nhận được danh sách cảnh báo hợp lệ.');
    }
  } catch (err) {
    autoNotice.value = '';
    aggregateError.value = `Chưa hoàn tất tổng hợp rủi ro tự động: ${err.message}.`;
  } finally {
    isAggregating.value = false;
  }
}

async function runLocalAggregation() {
  if (!canEditFinance.value || isAggregating.value) return;
  isAggregating.value = true;
  aggregateError.value = '';
  actionError.value = '';
  try {
    const { obligationsList, complianceResults } = await loadRealObligationsAndCompliance();
    const generated = autoAggregateAlertsFromWorkflows(props.contracts, obligationsList, complianceResults);
    let addedCount = 0;
    for (const item of generated) {
      const exists = alerts.value.some(
        a => a.contractId === item.contractId && a.title.toLowerCase() === String(item.title || '').toLowerCase()
      );
      if (!exists) {
        await apiRequest('/api/alerts', {
          method: 'POST',
          body: {
            alertId: item.id,
            contractId: item.contractId || null,
            source: item.source,
            severity: item.severity,
            title: item.title,
            description: item.description || '',
            financialRisk: item.financialRisk || '',
            legalBasis: item.legalBasis || '',
            recommendation: item.recommendation || '',
            assignedTo: item.assignedTo || 'Phòng Pháp chế & Tuân thủ',
            status: 'new'
          }
        });
        addedCount++;
      }
    }
    await syncFromBackend(true);
    autoNotice.value = `Đã tổng hợp cục bộ và lưu thêm ${addedCount} cảnh báo mới.`;
  } catch (err) {
    actionError.value = `Lỗi tổng hợp cục bộ: ${err.message}`;
  } finally {
    isAggregating.value = false;
  }
}

// Gửi Email cảnh báo khẩn qua n8n WF12
async function sendCriticalEmailAlert() {
  if (!canEditFinance.value) return;
  const email = recipientEmail.value.trim();
  if (!email) {
    actionError.value = 'Vui lòng nhập Email người nhận trước khi gửi cảnh báo.';
    return;
  }
  saveRecipientEmail();
  actionError.value = '';
  isSendingEmail.value = true;
  autoNotice.value = `Đang gửi Email tổng hợp cảnh báo khẩn tới ${email}...`;

  try {
    const { obligationsList, complianceResults } = await loadRealObligationsAndCompliance();
    const res = await executeWorkflow('WF12', {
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
      autoNotice.value = `Đã gửi Email cảnh báo khẩn thành công tới ${email}!`;
    } else {
      autoNotice.value = `Đã ghi nhận yêu cầu gửi cảnh báo. (${mailInfo?.reason || 'Hệ thống chưa bật cấu hình gửi Email'}).`;
    }
    await syncFromBackend(true);
  } catch (err) {
    autoNotice.value = '';
    actionError.value = `Không gửi được Email cảnh báo: ${err.message}.`;
  } finally {
    isSendingEmail.value = false;
  }
}

function downloadAlertsCsv() {
  const header = ['Ma', 'HopDong', 'DoiTac', 'Nguon', 'MucDo', 'TieuDe', 'MoTa', 'CanCuPhapLy', 'RuiRoTaiChinh', 'KhuyenNghi', 'PhanCong', 'TrangThai'];
  const rows = alerts.value.map(a => [
    a.id,
    a.contractTitle,
    a.partner,
    a.source,
    a.severity,
    a.title,
    a.description || '',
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
}

// Thêm cảnh báo mới thủ công -> BẮT BUỘC gửi description lên POST /api/alerts
async function submitNewAlert() {
  if (!canEditFinance.value || isCreatingAlert.value || !newAlert.value.title.trim()) return;
  isCreatingAlert.value = true;
  actionError.value = '';

  try {
    const saved = await apiRequest('/api/alerts', {
      method: 'POST',
      body: {
        contractId: newAlert.value.contractId || null,
        source: newAlert.value.source,
        severity: newAlert.value.severity,
        title: newAlert.value.title.trim(),
        description: newAlert.value.description.trim(),
        financialRisk: newAlert.value.financialRisk.trim() || 'Chưa xác định',
        legalBasis: newAlert.value.legalBasis.trim() || 'Quy chuẩn tuân thủ hợp đồng',
        recommendation: newAlert.value.recommendation.trim() || 'Cần phối hợp rà soát nội bộ',
        assignedTo: newAlert.value.assignedTo.trim() || 'Phòng Pháp chế & Tuân thủ',
        status: 'new'
      }
    });

    await syncFromBackend(true);
    addModalOpen.value = false;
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
    autoNotice.value = `Đã tạo thành công cảnh báo ${saved?.alertId || ''}!`;
  } catch (err) {
    actionError.value = `Không thể tạo cảnh báo mới: ${err.message}`;
  } finally {
    isCreatingAlert.value = false;
  }
}

const summary = computed(() => {
  const local = calculateExecutiveSummary(props.contracts, alerts.value);
  const srv = backendSummary.value;
  if (!srv || typeof srv.healthScore !== 'number') return local;
  const criticalCount = Number(srv.criticalCount) || 0;
  const warningCount = Number(srv.warningCount) || 0;
  const healthScore = Number(srv.healthScore);
  let healthColor = '#16a34a';
  if (criticalCount > 0 || healthScore < 70) {
    healthColor = '#e11d48';
  } else if (warningCount > 0 || healthScore < 85) {
    healthColor = '#d97706';
  }
  return {
    ...local,
    ...srv,
    healthColor,
  };
});

const liveExecutiveSummary = computed(() => {
  const s = summary.value;
  const liveLead = `Tổng hợp trực tiếp (${s.totalContracts} hợp đồng): điểm sức khỏe pháp lý ${s.healthScore}/100 (${s.healthStatus}) với ${s.criticalCount} cảnh báo khẩn cấp, ${s.warningCount} cảnh báo cần rà soát và ${s.resolvedCount}/${s.totalAlerts} cảnh báo đã xử lý.`;
  const raw = String(aiExecutiveSummary.value || '').trim();
  if (!raw) return liveLead;
  if (/^Danh mục đạt điểm an toàn\s+\d+\s*\/\s*100/i.test(raw)) return liveLead;
  const synced = raw
    .replace(/\b\d{1,3}\s*\/\s*100(?:\s*\([^)]*\))?/g, `${s.healthScore}/100 (${s.healthStatus})`)
    .replace(/\b\d+\s+cảnh báo khẩn cấp\b/gi, `${s.criticalCount} cảnh báo khẩn cấp`)
    .replace(/\b\d+\s+sự vụ khẩn(?: cấp)?\b/gi, `${s.criticalCount} cảnh báo khẩn cấp`)
    .replace(/\b\d+\s+cảnh báo cần (?:rà soát|lưu ý|xử lý)\b/gi, `${s.warningCount} cảnh báo cần rà soát`)
    .replace(/\b\d+\s+nhắc hạn\b/gi, `${s.warningCount} cảnh báo cần rà soát`);
  if (synced.includes(`${s.healthScore}/100`) && synced.includes(`${s.criticalCount} cảnh báo khẩn cấp`)) {
    return synced;
  }
  return `${liveLead} ${synced}`;
});

const FUNNEL_BLUEPRINT = [
  { id: 'law_change', tag: 'Pháp luật', name: 'Biến động Pháp luật', targetPage: 'laws', color: '#10b981' },
  { id: 'compliance', tag: 'Tuân thủ', name: 'Tuân thủ Checklist', targetPage: 'compliance', color: '#f59e0b' },
  { id: 'deadline', tag: 'Thời hạn', name: 'Thời hạn & Nghĩa vụ', targetPage: 'deadlines', color: '#38bdf8' },
  { id: 'declaration', tag: 'Kê khai', name: 'Kê khai Bắt buộc', targetPage: 'declarations', color: '#a78bfa' },
  { id: 'contract_risk', tag: 'Rủi ro HĐ', name: 'Rủi ro Điều khoản', targetPage: 'contracts', color: '#f472b6' },
];

const convergenceSources = computed(() => {
  return FUNNEL_BLUEPRINT.map(src => {
    const items = alerts.value.filter(a => a.source === src.id);
    const openItems = items.filter(a => !['resolved', 'dismissed'].includes(a.status));
    const criticalCount = openItems.filter(a => a.severity === 'critical').length;
    return {
      ...src,
      total: items.length,
      open: openItems.length,
      critical: criticalCount,
    };
  });
});

function toggleFunnelSource(sourceId) {
  filterSource.value = filterSource.value === sourceId ? 'all' : sourceId;
}

const derivedActionPlan = computed(() => {
  if (aiActionPlan.value.length) return aiActionPlan.value;
  return alerts.value
    .filter(a => !['resolved', 'dismissed'].includes(a.status) && (a.severity === 'critical' || a.severity === 'warning'))
    .slice(0, 8)
    .map(a => ({
      title: `[${a.contractTitle}] ${a.title}`,
      detail: a.recommendation || a.description || 'Cần bộ phận phụ trách rà soát và xử lý dứt điểm.'
    }));
});

const filteredAlerts = computed(() => {
  return alerts.value.filter(a => {
    if (filterSeverity.value !== 'all' && a.severity !== filterSeverity.value) return false;
    if (filterSource.value !== 'all' && a.source !== filterSource.value) return false;
    if (filterStatus.value !== 'all' && a.status !== filterStatus.value) return false;
    if (filterContract.value !== 'all' && a.contractId !== filterContract.value) return false;

    if (searchQuery.value.trim()) {
      const q = searchQuery.value.toLowerCase();
      const matchTitle = (a.title || '').toLowerCase().includes(q);
      const matchDesc = (a.description || '').toLowerCase().includes(q);
      const matchContract = (a.contractTitle || '').toLowerCase().includes(q);
      const matchPartner = (a.partner || '').toLowerCase().includes(q);
      const matchLegal = (a.legalBasis || '').toLowerCase().includes(q);
      const matchAssignee = (a.assignedTo || '').toLowerCase().includes(q);
      if (!matchTitle && !matchDesc && !matchContract && !matchPartner && !matchLegal && !matchAssignee) return false;
    }
    return true;
  });
});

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
        <div v-if="canEditFinance" class="wf-actions">
          <button
            class="button primary"
            @click="runAutoAggregate"
            :disabled="isAggregating"
          >
            <Sparkles :size="16" /> {{ isAggregating ? 'Đang tổng hợp AI...' : 'Tổng hợp rủi ro AI' }}
          </button>
        </div>
      </div>

      <!-- Thanh gửi Email cảnh báo khẩn -->
      <div v-if="canEditFinance" class="email-alert-bar">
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
      <p v-else class="muted" style="font-size: 11px; margin: 10px 0 0;">
        Chế độ chỉ xem: tài khoản hiện tại chỉ được xem và không có quyền xử lý hoặc tạo cảnh báo.
      </p>

      <!-- Banner thông báo & Lỗi -->
      <div v-if="autoNotice" class="auto-scan-banner">
        <Sparkles :size="16" />
        <span>{{ autoNotice }}</span>
      </div>
      <div v-if="aggregateError" class="api-error-banner" role="alert">
        <div style="display:flex;align-items:center;gap:8px;flex:1;">
          <AlertTriangle :size="16" />
          <span>{{ aggregateError }}</span>
        </div>
        <button
          v-if="canEditFinance"
          type="button"
          class="button secondary small-btn"
          :disabled="isAggregating"
          @click="runLocalAggregation"
        >
          Tổng hợp quy tắc cục bộ
        </button>
      </div>
      <div v-if="actionError || alertsError" class="api-error-banner" role="alert">
        <span>{{ actionError || alertsError }}</span>
        <button type="button" class="text-button" @click="syncFromBackend()">
          <RefreshCw :size="13" /> Thử lại
        </button>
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
          Báo cáo điều hành pháp chế
        </button>
      </div>
    </section>

    <!-- ==================== VIEW 1: TRUNG TÂM CẢNH BÁO ==================== -->
    <div v-if="activeTab === 'alerts'" class="alerts-view">
      <!-- H2: Phễu Hội tụ Cảnh báo Hợp nhất -->
      <section class="panel convergence-panel">
        <div class="convergence-head">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <GitMerge :size="16" style="color: var(--color-accent-amber);" />
            <b>Tổng hợp cảnh báo theo nguồn</b>
            <small class="muted">Bấm vào từng nguồn để lọc cảnh báo tương ứng</small>
          </div>
          <button
            v-if="filterSource !== 'all'"
            type="button"
            class="text-button"
            @click="filterSource = 'all'"
          >
            Xem tất cả nguồn ({{ alerts.length }})
          </button>
        </div>

        <div class="convergence-grid">
          <button
            v-for="src in convergenceSources"
            :key="src.id"
            type="button"
            class="funnel-tile"
            :class="{ selected: filterSource === src.id, 'has-critical': src.critical > 0 }"
            @click="toggleFunnelSource(src.id)"
          >
            <div class="funnel-tile-top">
              <span class="funnel-wf-code" :style="{ color: src.color, borderColor: src.color }">{{ src.tag }}</span>
              <span v-if="src.critical > 0" class="funnel-crit-pill">{{ src.critical }} khẩn</span>
            </div>
            <div class="funnel-tile-name">{{ src.name }}</div>
            <div class="funnel-tile-metrics">
              <b>{{ src.open }}</b> <span>đang mở / {{ src.total }} tổng</span>
            </div>
          </button>
        </div>
      </section>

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
            <option value="dismissed">Đã bỏ qua</option>
          </select>

          <button
            v-if="canEditFinance"
            class="button secondary small-btn"
            @click="addModalOpen = true"
          >
            <Plus :size="15" /> Tạo cảnh báo mới
          </button>

          <button class="icon-button" title="Làm mới danh sách" @click="syncFromBackend()">
            <RefreshCw :size="17" :class="{ 'spin-icon': isLoadingAlerts }" />
          </button>
        </div>
      </div>

      <!-- Danh sách thẻ cảnh báo -->
      <div class="alerts-list">
        <div v-if="isLoadingAlerts && !alerts.length" class="panel empty-state">
          <RefreshCw :size="26" class="spin-icon" />
          <p class="muted">Đang tải danh sách cảnh báo...</p>
        </div>
        <div v-else-if="!filteredAlerts.length" class="panel empty-state">
          <CheckCircle2 :size="36" class="text-success" />
          <h3>{{ alerts.length ? 'Không có cảnh báo nào trong điều kiện lọc' : 'Chưa có cảnh báo nào' }}</h3>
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
            'is-resolved': alt.status === 'resolved' || alt.status === 'dismissed'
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
                {{ alt.status === 'new' ? 'Mới phát hiện' : (alt.status === 'in_progress' ? 'Đang xử lý' : (alt.status === 'dismissed' ? 'Đã bỏ qua' : 'Đã giải quyết')) }}
              </span>
            </div>

            <div class="alert-time">
              <small>{{ alt.createdAt }}</small>
            </div>
          </div>

          <h3 class="alert-title">{{ alt.title }}</h3>
          <p v-if="alt.description" class="alert-desc">{{ alt.description }}</p>

          <div class="alert-info-grid">
            <div class="info-row">
              <span class="info-lbl"><Building2 :size="13" /> Hợp đồng liên quan:</span>
              <span class="info-val"><b>{{ alt.contractTitle }}</b> ({{ alt.partner }})</span>
            </div>

            <div class="info-row">
              <span class="info-lbl"><FileText :size="13" /> Căn cứ pháp lý:</span>
              <span class="info-val text-law">{{ alt.legalBasis || '—' }}</span>
            </div>

            <div v-if="alt.financialRisk" class="info-row">
              <span class="info-lbl"><DollarSign :size="13" /> Rủi ro tài chính:</span>
              <span class="info-val text-risk font-semibold">{{ alt.financialRisk }}</span>
            </div>

            <div class="info-row">
              <span class="info-lbl"><User :size="13" /> Phân công xử lý:</span>
              <span class="info-val">{{ alt.assignedTo || 'Chưa phân công' }}</span>
            </div>
          </div>

          <!-- Khuyến nghị giải pháp -->
          <div v-if="alt.recommendation" class="recommendation-box">
            <b>Đề xuất giải pháp khắc phục:</b> {{ alt.recommendation }}
          </div>

          <!-- Footer hành động -->
          <div class="alert-card-footer">
            <div class="footer-status-actions">
              <span class="muted-label">Trạng thái:</span>
              <button
                class="btn-status-toggle"
                :class="{ active: alt.status === 'new' }"
                :disabled="!canEditFinance"
                @click="setAlertStatus(alt, 'new')"
              >
                Mới
              </button>
              <button
                class="btn-status-toggle"
                :class="{ active: alt.status === 'in_progress' }"
                :disabled="!canEditFinance"
                @click="setAlertStatus(alt, 'in_progress')"
              >
                Đang xử lý
              </button>
              <button
                class="btn-status-toggle btn-resolve"
                :class="{ active: alt.status === 'resolved' }"
                :disabled="!canEditFinance"
                @click="setAlertStatus(alt, 'resolved')"
              >
                <CheckCircle2 :size="13" /> Đã khắc phục
              </button>
              <button
                class="btn-status-toggle"
                :class="{ active: alt.status === 'dismissed' }"
                :disabled="!canEditFinance"
                @click="setAlertStatus(alt, 'dismissed')"
              >
                Bỏ qua
              </button>
            </div>

            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
              <button
                v-if="alt.contractId"
                type="button"
                class="btn-status-toggle"
                title="Mở chi tiết hợp đồng liên quan"
                @click="emit('open-contract', alt.contractId)"
              >
                <FolderOpen :size="13" /> Mở Hợp đồng
              </button>
              <template v-if="canEditFinance">
                <button class="btn-status-toggle" title="Chỉnh sửa & phân công xử lý" @click="openEditAlertModal(alt)">
                  <Edit2 :size="13" /> Sửa / Giao việc
                </button>
                <button class="icon-button text-danger" title="Xóa cảnh báo" @click="promptDeleteAlert(alt)">
                  <Trash2 :size="15" />
                </button>
              </template>
            </div>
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
            <div class="doc-code">Số: {{ today.split('-')[1] || '01' }}/BC-PC/{{ today.split('-')[0] || '2026' }}</div>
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
            <span><b>Người lập báo cáo:</b> {{ authState.user?.fullName || authState.user?.username || 'Bộ phận Pháp chế & Quản lý Tuân thủ' }}</span>
            <span><b>Kính gửi:</b> Ban Giám đốc & Hội đồng Quản trị</span>
          </div>
        </div>

        <!-- Phần I: Tổng quan sức khỏe danh mục -->
        <section class="dossier-section">
          <h3 class="section-heading">I. TỔNG QUAN SỨC KHỎE PHÁP LÝ DANH MỤC HỢP ĐỒNG</h3>
          <p class="dossier-p">
            {{ liveExecutiveSummary }}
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
              <span class="sum-lbl">Vụ việc khẩn cấp:</span>
              <span class="sum-num text-danger">{{ summary.criticalCount }}</span>
            </div>
            <div class="sum-item">
              <span class="sum-lbl">Hợp đồng cần lưu ý:</span>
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
              <tr v-if="!alerts.filter(x => x.severity === 'critical' || x.severity === 'warning').length">
                <td colspan="6" style="text-align:center;color:var(--color-text-muted);padding:18px;">
                  Không có cảnh báo Khẩn cấp hoặc Cần lưu ý trong cơ sở dữ liệu.
                </td>
              </tr>
              <tr v-for="a in alerts.filter(x => x.severity === 'critical' || x.severity === 'warning')" :key="a.id">
                <td><b>{{ a.id }}</b></td>
                <td>
                  <b>{{ a.contractTitle }}</b><br>
                  <small>{{ a.partner }}</small>
                  <div v-if="a.contractId" class="no-print" style="margin-top: 4px;">
                    <button type="button" class="text-button" style="font-size: 11px; padding: 0;" @click="emit('open-contract', a.contractId)">
                      Mở Hợp đồng →
                    </button>
                  </div>
                </td>
                <td>
                  <span :class="a.severity === 'critical' ? 'text-danger font-bold' : 'text-warning font-semibold'">
                    {{ a.title }}
                  </span>
                  <div v-if="a.recommendation" class="table-rec"><i>Đề xuất:</i> {{ a.recommendation }}</div>
                </td>
                <td><small>{{ a.legalBasis }}</small></td>
                <td class="text-risk font-bold">{{ a.financialRisk || '—' }}</td>
                <td>
                  <span class="status-tag" :class="'status-' + a.status">
                    {{ a.status === 'new' ? 'Mới' : (a.status === 'in_progress' ? 'Đang xử lý' : (a.status === 'dismissed' ? 'Đã bỏ qua' : 'Đã xong')) }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        <!-- Phần III: Kế hoạch hành động từ dữ liệu PostgreSQL -->
        <section class="dossier-section">
          <h3 class="section-heading">III. ĐỀ XUẤT KẾ HOẠCH HÀNH ĐỘNG TRONG 30 NGÀY TỚI</h3>
          <ol v-if="derivedActionPlan.length" class="action-plan-list">
            <li v-for="(plan, idx) in derivedActionPlan" :key="idx">
              <b>{{ plan.title }}:</b> {{ plan.detail }}
            </li>
          </ol>
          <p v-else class="dossier-p">
            Hiện chưa phát sinh cảnh báo tồn đọng cần lập kế hoạch xử lý khẩn cấp trong 30 ngày tới. Tiếp tục duy trì rà soát tuân thủ và thời hạn định kỳ trên LegalFlow.
          </p>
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
              <select v-model="newAlert.contractId">
                <option value="">-- Không gắn hợp đồng cụ thể --</option>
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
              <button type="submit" class="button primary" :disabled="isCreatingAlert">
                {{ isCreatingAlert ? 'Đang lưu...' : 'Lưu cảnh báo' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- Modal chỉnh sửa & phân công xử lý cảnh báo -->
    <Teleport to="body">
      <div v-if="editAlertModalOpen" class="modal-backdrop" @click.self="editAlertModalOpen = false">
        <div class="modal">
          <div class="section-head">
            <div>
              <span class="eyebrow">CẬP NHẬT & PHÂN CÔNG CẢNH BÁO</span>
              <h2>Chỉnh sửa cảnh báo {{ editingAlert.id }}</h2>
            </div>
            <button class="icon-button" @click="editAlertModalOpen = false">✕</button>
          </div>

          <form @submit.prevent="saveEditedAlert">
            <label>
              <span>Tiêu đề cảnh báo:</span>
              <input v-model="editingAlert.title" required />
            </label>

            <div class="form-grid">
              <label>
                <span>Mức độ nghiêm trọng:</span>
                <select v-model="editingAlert.severity">
                  <option v-for="s in alertSeverities" :key="s.id" :value="s.id">
                    {{ s.name }}
                  </option>
                </select>
              </label>

              <label>
                <span>Trạng thái xử lý:</span>
                <select v-model="editingAlert.status">
                  <option value="new">Mới phát hiện</option>
                  <option value="in_progress">Đang xử lý</option>
                  <option value="resolved">Đã khắc phục</option>
                  <option value="dismissed">Đã bỏ qua</option>
                </select>
              </label>
            </div>

            <label>
              <span>Mô tả chi tiết rủi ro:</span>
              <textarea v-model="editingAlert.description" rows="2"></textarea>
            </label>

            <div class="form-grid">
              <label>
                <span>Thiệt hại / Rủi ro tài chính:</span>
                <input v-model="editingAlert.financialRisk" />
              </label>

              <label>
                <span>Người / Bộ phận phụ trách xử lý:</span>
                <input v-model="editingAlert.assignedTo" placeholder="Tên nhân sự hoặc phòng ban..." />
              </label>
            </div>

            <label>
              <span>Căn cứ pháp lý / Điều khoản:</span>
              <input v-model="editingAlert.legalBasis" />
            </label>

            <label>
              <span>Đề xuất giải pháp khắc phục:</span>
              <textarea v-model="editingAlert.recommendation" rows="2"></textarea>
            </label>

            <div class="form-actions">
              <button type="button" class="button secondary" @click="editAlertModalOpen = false">Hủy</button>
              <button type="submit" class="button primary" :disabled="isSavingEditAlert">
                {{ isSavingEditAlert ? 'Đang lưu...' : 'Lưu cập nhật' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <ConfirmModal
      :open="confirmDeleteState.open"
      title="Xóa cảnh báo?"
      :message="confirmDeleteState.target ? `Bạn có chắc muốn xóa cảnh báo '${confirmDeleteState.target.title}'?` : ''"
      confirm-text="Xóa cảnh báo"
      danger
      :loading="confirmDeleteState.loading"
      @confirm="confirmDeleteAlert"
      @cancel="confirmDeleteState.open = false"
    />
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
  background: rgba(245, 158, 11, 0.14);
  color: #d97706;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 700;
  margin-bottom: 8px;
}

.wf-code {
  background: #d97706;
  color: #ffffff;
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
  background: var(--color-surface-elevated);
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
  background: var(--color-primary-light);
  border: 1px solid rgba(59, 130, 246, 0.3);
  color: var(--color-primary);
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 12px;
  margin-top: 12px;
  margin-bottom: 16px;
}

.api-error-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.32);
  color: var(--color-accent-rose);
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 12px;
  margin-top: 12px;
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
  border-top: 1px solid var(--color-border);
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
  background: var(--color-surface-elevated);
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
  background: var(--color-primary-light);
  color: var(--color-primary);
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
  color: inherit;
  font-weight: 700;
}

.source-badge {
  font-size: 10.5px;
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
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
  background: rgba(239, 68, 68, 0.14);
  color: #ef4444;
  border: 1px solid rgba(239, 68, 68, 0.35);
}

.status-in_progress {
  background: rgba(56, 189, 248, 0.14);
  color: var(--color-primary);
  border: 1px solid rgba(56, 189, 248, 0.35);
}

.status-resolved {
  background: rgba(16, 185, 129, 0.14);
  color: #16a34a;
  border: 1px solid rgba(16, 185, 129, 0.35);
}

.status-dismissed {
  background: rgba(148, 163, 184, 0.16);
  color: var(--color-text-muted);
  border: 1px solid rgba(148, 163, 184, 0.35);
}

.alert-time {
  font-size: 11px;
  color: var(--color-text-muted);
}

.alert-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--color-text-main);
  margin: 0 0 6px;
}

.alert-desc {
  font-size: 12.5px;
  color: var(--color-text-muted);
  line-height: 1.6;
  margin: 0 0 12px;
}

.alert-info-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 10px 16px;
  background: var(--color-surface-elevated);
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
  color: var(--color-text-muted);
  font-size: 11px;
}

.info-val {
  color: var(--color-text-main);
  font-size: 12px;
}

.info-val b {
  color: var(--color-text-main);
}

.text-law { color: var(--color-primary); font-weight: 600; }
.text-risk { color: #ef4444; }

.recommendation-box {
  background: rgba(245, 158, 11, 0.12);
  border-left: 3px solid #d97706;
  padding: 10px 14px;
  border-radius: 0 8px 8px 0;
  font-size: 12px;
  color: var(--color-text-main);
  margin-bottom: 12px;
  line-height: 1.6;
}

.recommendation-box b {
  color: #d97706;
}

.alert-card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-top: 1px solid var(--color-border);
  padding-top: 12px;
  font-size: 11px;
  gap: 8px;
  flex-wrap: wrap;
}

.footer-status-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.muted-label {
  font-size: 11px;
  color: var(--color-text-muted);
}

.btn-status-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
  border-radius: 6px;
  padding: 5px 12px;
  font-size: 11px;
  font-weight: 500;
  color: var(--color-text-main);
  cursor: pointer;
  transition: all 0.2s ease;
}

.btn-status-toggle:hover:not(:disabled) {
  background: var(--color-surface-hover);
  border-color: var(--color-border-hover);
}

.btn-status-toggle.active {
  background: var(--color-primary);
  color: #ffffff;
  border-color: var(--color-primary);
  font-weight: 600;
}

.btn-status-toggle.btn-resolve.active {
  background: #10b981;
  border-color: #10b981;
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
  border-bottom: 2px solid var(--color-border);
  padding-bottom: 16px;
  margin-bottom: 24px;
}

.org-name {
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.5px;
  color: var(--color-text-main);
}

.sub-org {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-muted);
}

.doc-code {
  font-size: 10px;
  color: var(--color-text-muted);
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
  color: var(--color-text-main);
  margin-bottom: 4px;
}

.dossier-subtitle {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-primary);
  letter-spacing: 0.3px;
  margin-bottom: 16px;
}

.dossier-meta {
  display: inline-flex;
  justify-content: center;
  gap: 25px;
  font-size: 11px;
  color: var(--color-text-muted);
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
  padding: 8px 16px;
  border-radius: 6px;
}

.dossier-section {
  margin-bottom: 28px;
}

.section-heading {
  font-size: 14px;
  font-weight: 700;
  color: var(--color-text-main);
  border-left: 3px solid var(--color-primary);
  padding-left: 10px;
  margin-bottom: 12px;
}

.dossier-p {
  font-size: 12px;
  line-height: 1.8;
  color: var(--color-text-muted);
  margin-bottom: 14px;
}

.dossier-summary-box {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
  background: var(--color-surface-elevated);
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
  color: var(--color-text-muted);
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
  background: var(--color-surface-elevated);
  color: var(--color-text-main);
  font-weight: 600;
  padding: 10px;
  text-align: left;
  border: 1px solid var(--color-border);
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
  color: var(--color-primary);
}

.action-plan-list {
  padding-left: 20px;
  font-size: 12px;
  line-height: 1.9;
  color: var(--color-text-main);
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

.convergence-panel {
  margin-bottom: 14px;
  border-left: 4px solid var(--color-accent-amber);
}

.convergence-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.convergence-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
}

.funnel-tile {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 12px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--color-surface-elevated);
  color: var(--color-text-main);
  text-align: left;
  cursor: pointer;
  transition: all 0.16s ease;
}

.funnel-tile:hover {
  border-color: var(--color-border-hover);
  transform: translateY(-1px);
}

.funnel-tile.selected {
  border-color: var(--color-primary);
  background: var(--color-primary-light);
  box-shadow: 0 0 0 2px var(--color-primary-glow);
}

.funnel-tile.has-critical:not(.selected) {
  border-color: rgba(239, 68, 68, 0.35);
}

.funnel-tile-top {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.funnel-wf-code {
  font-size: 10px;
  font-weight: 800;
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid currentColor;
}

.funnel-crit-pill {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 999px;
  background: rgba(239, 68, 68, 0.14);
  color: #ef4444;
}

.funnel-tile-name {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-main);
}

.funnel-tile-metrics {
  font-size: 11px;
  color: var(--color-text-muted);
}

.funnel-tile-metrics b {
  font-size: 15px;
  color: var(--color-text-main);
}

@media (max-width: 1100px) {
  .convergence-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .convergence-grid {
    grid-template-columns: 1fr;
  }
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
    background: #ffffff !important;
    color: #0f172a !important;
    border: 0 !important;
    box-shadow: none !important;
    padding: 0 !important;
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
