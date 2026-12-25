<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import {
  ArrowLeft, RefreshCw, Edit3, FileText, Layers, Sparkles, ShieldAlert,
  FilePlus2, History, GitCompare, ClipboardCheck, ListChecks, CalendarClock,
  BookOpen, Bell, Play, Plus, Trash2, CheckCircle2, Clock, AlertTriangle, Save, Copy, Check
} from 'lucide-vue-next';
import StatusBadge from '../components/StatusBadge.vue';
import ContractPipelineTracker from '../components/ContractPipelineTracker.vue';
import VersionDiffViewer from '../components/VersionDiffViewer.vue';
import { apiRequest, executeWorkflow, canEditLegal, canEditFinance } from '../utils/apiClient.js';
import {
  statusOf,
  dateLabel,
  dateTimeLabel,
  stageLabel,
  riskLabel,
  riskTone,
  complianceStatusLabel,
  issueCategoryLabel,
  shortRefCode,
  friendlyReviewSource,
} from '../utils/contracts.js';

const props = defineProps({
  contractId: { type: String, required: true },
  initialTab: { type: String, default: 'overview' },
  today: { type: String, default: '' },
});

const emit = defineEmits(['back', 'edit-contract', 'navigate', 'updated', 'notify', 'tab-change']);

const workspace = ref(null);
const criteriaList = ref([]);
const loading = ref(true);
const errorMsg = ref('');
const activeTab = ref('overview');
const busyAction = ref('');
const actionError = ref('');
const actionSuccess = ref('');
const copied = ref(false);

// Editable contract content inside tab "content"
const editingContent = ref(false);
const draftContentText = ref('');
const contentChangeNote = ref('');
const showLineNumbers = ref(true);

// Manual clause creation
const newClause = ref({ clauseNumber: '', clauseTitle: '', clauseContent: '', riskLevel: 'LOW' });
const showClauseForm = ref(false);

// Editable summary
const editingSummaryId = ref(null);
const summaryDraft = ref({ summary: '', classification: '', riskLevel: 'LOW' });

// Version compare selection
const compareV1Id = ref('');
const compareV2Id = ref('');

// Compliance local edits
const complianceEdits = ref({});
const complianceNote = ref('');

// Quick new obligation
const showOblForm = ref(false);
const newObl = ref({ type: 'payment', title: '', dueDate: '', amount: '', clauseRef: '', responsibleParty: 'internal', responsiblePartyName: 'Bên mình' });

// Quick new alert
const showAlertForm = ref(false);
const newAlert = ref({ severity: 'warning', source: 'compliance', title: '', description: '', financialRisk: '', legalBasis: '', recommendation: '', assignedTo: 'Phòng Pháp chế & Tuân thủ' });

// Snapshot version modal inline
const newVersionNote = ref('');

const subTab = ref({
  content_clauses: 'clauses',
  ai_review: 'risks',
  versions: 'compare',
  compliance_laws: 'compliance',
  obligations_alerts: 'obligations',
});

const tabs = [
  { id: 'overview', label: 'Tổng quan', icon: FileText },
  { id: 'content_clauses', label: 'Nội dung & Điều khoản', icon: Layers },
  { id: 'ai_review', label: 'Phân tích AI', icon: ShieldAlert },
  { id: 'versions', label: 'Phiên bản & Mẫu', icon: History },
  { id: 'compliance_laws', label: 'Tuân thủ & Luật', icon: ClipboardCheck },
  { id: 'obligations_alerts', label: 'Nghĩa vụ & Cảnh báo', icon: ListChecks },
];

const TAB_ALIASES = {
  overview: ['overview'],
  content_clauses: ['content_clauses'],
  clauses: ['content_clauses', 'clauses'],
  content: ['content_clauses', 'content'],
  ai_review: ['ai_review'],
  risks: ['ai_review', 'risks'],
  ai_summary: ['ai_review', 'ai_summary'],
  versions: ['versions'],
  compare: ['versions', 'compare'],
  history: ['versions', 'history'],
  drafting: ['versions', 'drafts'],
  drafts: ['versions', 'drafts'],
  compliance_laws: ['compliance_laws'],
  compliance: ['compliance_laws', 'compliance'],
  laws: ['compliance_laws', 'laws'],
  obligations_alerts: ['obligations_alerts'],
  obligations: ['obligations_alerts', 'obligations'],
  deadlines: ['obligations_alerts', 'deadlines'],
  alerts: ['obligations_alerts', 'alerts'],
};

function selectTab(target, notifyParent = true) {
  const mapped = TAB_ALIASES[target];
  if (!mapped) {
    activeTab.value = 'overview';
  } else {
    activeTab.value = mapped[0];
    if (mapped[1]) {
      subTab.value[mapped[0]] = mapped[1];
    }
  }
  if (notifyParent) emit('tab-change', target);
}

function setSubTab(groupId, subId) {
  subTab.value[groupId] = subId;
  emit('tab-change', subId);
}

watch(
  () => props.initialTab,
  (val) => {
    if (val) selectTab(val, false);
  },
  { immediate: true },
);

const contract = computed(() => workspace.value?.contract || null);

const numberedLines = computed(() => {
  const txt = contract.value?.content || '';
  return txt.split(/\r\n|\n|\r/).map((line, i) => ({ number: i + 1, text: line }));
});

const complianceScore = computed(() => {
  const vals = Object.values(complianceEdits.value);
  if (!vals.length) return null;
  const pass = vals.filter((v) => v.status === 'pass').length;
  const warn = vals.filter((v) => v.status === 'warning').length;
  const total = Math.max(criteriaList.value.length, vals.length);
  return Math.round(((pass + warn * 0.5) / total) * 100);
});

const deadlineTimeline = computed(() => {
  const events = [];
  if (contract.value?.start) {
    events.push({ date: contract.value.start, kind: 'contract_start', title: 'Ngày bắt đầu hiệu lực hợp đồng', status: 'info' });
  }
  for (const o of workspace.value?.obligations || []) {
    events.push({ date: o.dueDate, kind: o.type, title: o.title, urgency: o.urgency, status: o.status, amount: o.amount });
  }
  if (contract.value?.end) {
    events.push({ date: contract.value.end, kind: 'contract_end', title: 'Ngày đáo hạn / kết thúc hợp đồng', status: 'warning' });
  }
  return events.sort((a, b) => String(a.date).localeCompare(String(b.date)));
});

function setFeedback(success, err = '') {
  actionSuccess.value = success;
  actionError.value = err;
  if (success) {
    setTimeout(() => {
      if (actionSuccess.value === success) actionSuccess.value = '';
    }, 5000);
  }
}

function handlePipelineRun(actionCode) {
  if (actionCode === 'wf02') return runWF02Clauses();
  if (actionCode === 'wf03') return runWF03Risks();
  if (actionCode === 'wf05') return runWF05Summary();
  if (actionCode === 'wf10') return runWF10Compliance();
  if (actionCode === 'wf11') return runWF11Deadlines();
}

async function loadWorkspace() {
  loading.value = true;
  errorMsg.value = '';
  try {
    const [ws, cr] = await Promise.all([
      apiRequest(`/api/contracts/${encodeURIComponent(props.contractId)}/workspace`),
      apiRequest('/api/compliance/criteria').catch(() => []),
    ]);
    workspace.value = ws;
    criteriaList.value = Array.isArray(cr) ? cr : [];
    draftContentText.value = ws.contract?.content || '';

    const evalMap = {};
    for (const c of ws.compliance?.checks || []) {
      evalMap[c.criteriaId] = {
        status: c.status,
        evidence: c.evidence || '',
        title: c.title,
        category: c.category,
        lawReference: c.lawReference,
      };
    }
    complianceEdits.value = evalMap;
    complianceNote.value = ws.compliance?.generalNote || '';

    if (ws.versions?.length >= 2) {
      compareV2Id.value = ws.versions[0].id;
      compareV1Id.value = ws.versions[1].id;
    } else if (ws.versions?.length === 1) {
      compareV1Id.value = ws.versions[0].id;
      compareV2Id.value = ws.contract?.id || '';
    }
  } catch (err) {
    errorMsg.value = err.message || 'Không tải được dữ liệu không gian hợp đồng.';
  } finally {
    loading.value = false;
  }
}

watch(() => props.contractId, loadWorkspace, { immediate: true });

onMounted(() => {
  // initial handled by watch immediate
});

async function copyContractText() {
  try {
    await navigator.clipboard.writeText(contract.value?.content || '');
    copied.value = true;
    setTimeout(() => { copied.value = false; }, 2000);
  } catch {}
}

async function saveEditedContent() {
  if (!draftContentText.value.trim()) {
    setFeedback('', 'Nội dung hợp đồng không được để trống.');
    return;
  }
  busyAction.value = 'save-content';
  setFeedback('', '');
  try {
    await apiRequest(`/api/contracts/${encodeURIComponent(props.contractId)}`, {
      method: 'PATCH',
      body: {
        content: draftContentText.value,
        changeNote: contentChangeNote.value.trim() || 'Cập nhật nội dung hợp đồng tại Không gian hợp đồng',
      },
    });
    editingContent.value = false;
    contentChangeNote.value = '';
    await loadWorkspace();
    emit('updated');
    setFeedback('Đã lưu nội dung hợp đồng và tạo phiên bản mới.');
  } catch (err) {
    setFeedback('', err.message);
  } finally {
    busyAction.value = '';
  }
}

async function runWF02Clauses() {
  if (!contract.value?.content?.trim()) {
    setFeedback('', 'Hợp đồng chưa có nội dung để trích xuất điều khoản.');
    return;
  }
  busyAction.value = 'wf02';
  setFeedback('', '');
  try {
    const lines = numberedLines.value;
    const res = await executeWorkflow('WF02', {
      contractId: contract.value.id,
      fileName: `${contract.value.title}.txt`,
      lines,
    });
    if (res?.ok === false) throw new Error(res.message || 'Không thể trích xuất điều khoản.');
    if (Array.isArray(res?.clauses) && res.clauses.length && !res.persistedToDb) {
      await apiRequest(`/api/contracts/${encodeURIComponent(contract.value.id)}/clauses`, {
        method: 'POST',
        body: { replaceAll: true, clauses: res.clauses },
      });
    }
    await loadWorkspace();
    selectTab('clauses');
    setFeedback(`Đã bóc tách và lưu ${res?.clauses?.length || 0} điều khoản.`);
  } catch (err) {
    setFeedback('', `Không thể bóc tách điều khoản: ${err.message}`);
  } finally {
    busyAction.value = '';
  }
}

async function addManualClause() {
  if (!newClause.value.clauseTitle.trim() || !newClause.value.clauseContent.trim()) {
    setFeedback('', 'Nhập tiêu đề và nội dung điều khoản.');
    return;
  }
  busyAction.value = 'add-clause';
  setFeedback('', '');
  try {
    await apiRequest(`/api/contracts/${encodeURIComponent(props.contractId)}/clauses`, {
      method: 'POST',
      body: { clauses: [newClause.value] },
    });
    newClause.value = { clauseNumber: '', clauseTitle: '', clauseContent: '', riskLevel: 'LOW' };
    showClauseForm.value = false;
    await loadWorkspace();
    setFeedback('Đã thêm điều khoản mới.');
  } catch (err) {
    setFeedback('', err.message);
  } finally {
    busyAction.value = '';
  }
}

async function deleteClause(clauseId) {
  busyAction.value = `del-clause-${clauseId}`;
  try {
    await apiRequest(`/api/contracts/${encodeURIComponent(props.contractId)}/clauses/${clauseId}`, { method: 'DELETE' });
    await loadWorkspace();
    setFeedback('Đã xóa điều khoản.');
  } catch (err) {
    setFeedback('', err.message);
  } finally {
    busyAction.value = '';
  }
}

async function runWF03Risks() {
  if (!contract.value?.content?.trim()) {
    setFeedback('', 'Hợp đồng chưa có nội dung để rà soát rủi ro.');
    return;
  }
  busyAction.value = 'wf03';
  setFeedback('', '');
  try {
    const res = await executeWorkflow('WF03', {
      contractId: contract.value.id,
      fileName: `${contract.value.title}.txt`,
      lines: numberedLines.value,
    });
    if (res?.ok === false) throw new Error(res.message || 'Không thể phân tích rủi ro.');
    if (!res?.persistedToDb) {
      await apiRequest(`/api/contracts/${encodeURIComponent(contract.value.id)}/risk-reviews`, {
        method: 'POST',
        body: {
          issues: res?.issues || [],
          summary: res?.summary || {},
          modelName: res?.modelName || 'AI',
          notes: res?.warning || 'Kết quả phân tích tự động (cần người dùng kiểm chứng).',
        },
      });
    }
    await loadWorkspace();
    selectTab('risks');
    setFeedback('Đã hoàn tất phân tích rủi ro AI.');
  } catch (err) {
    setFeedback('', `Không thể phân tích rủi ro: ${err.message}`);
  } finally {
    busyAction.value = '';
  }
}

async function runWF05Summary() {
  if (!contract.value?.content?.trim()) {
    setFeedback('', 'Hợp đồng chưa có nội dung để tóm tắt.');
    return;
  }
  busyAction.value = 'wf05';
  setFeedback('', '');
  try {
    const res = await executeWorkflow('WF05', {
      contractId: contract.value.id,
      contractType: contract.value.type,
      content: contract.value.content,
    });
    if (res?.success === false) throw new Error(res.error || 'Không thể tạo bản tóm tắt.');
    await loadWorkspace();
    selectTab('ai_summary');
    setFeedback('Đã hoàn tất tóm tắt nội dung bằng AI.');
  } catch (err) {
    setFeedback('', `Không thể tóm tắt AI: ${err.message}`);
  } finally {
    busyAction.value = '';
  }
}

function startEditSummary(s) {
  editingSummaryId.value = s.id;
  summaryDraft.value = {
    summary: s.summary,
    classification: s.classification || '',
    riskLevel: s.riskLevel || 'LOW',
  };
}

async function saveSummaryEdit(id) {
  busyAction.value = 'edit-summary';
  try {
    await apiRequest(`/api/summaries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: summaryDraft.value,
    });
    editingSummaryId.value = null;
    await loadWorkspace();
    setFeedback('Đã lưu bản hiệu chỉnh phân tích AI.');
  } catch (err) {
    setFeedback('', err.message);
  } finally {
    busyAction.value = '';
  }
}

async function createVersionSnapshot() {
  busyAction.value = 'snapshot';
  try {
    await apiRequest(`/api/contracts/${encodeURIComponent(props.contractId)}/versions`, {
      method: 'POST',
      body: { changeNote: newVersionNote.value.trim() || 'Lưu mốc phiên bản thủ công' },
    });
    newVersionNote.value = '';
    await loadWorkspace();
    setFeedback('Đã lưu phiên bản mới vào lịch sử.');
  } catch (err) {
    setFeedback('', err.message);
  } finally {
    busyAction.value = '';
  }
}

async function runWF06Compare() {
  if (!compareV1Id.value || !compareV2Id.value || compareV1Id.value === compareV2Id.value) {
    setFeedback('', 'Vui lòng chọn 2 phiên bản khác nhau để đối chiếu.');
    return;
  }
  const findContent = (id) => {
    const v = workspace.value?.versions?.find((item) => item.id === id);
    if (v) return v.content;
    if (id === contract.value?.id) return contract.value?.content;
    return '';
  };
  busyAction.value = 'wf06';
  setFeedback('', '');
  try {
    const res = await executeWorkflow('WF06', {
      contractIdV1: compareV1Id.value,
      contractIdV2: compareV2Id.value,
      contentV1: findContent(compareV1Id.value),
      contentV2: findContent(compareV2Id.value),
    });
    if (res?.success === false) throw new Error(res.error || 'Không thể đối chiếu phiên bản.');
    await loadWorkspace();
    setFeedback('Đã hoàn tất đối chiếu 2 phiên bản.');
  } catch (err) {
    setFeedback('', `Không thể đối chiếu phiên bản: ${err.message}`);
  } finally {
    busyAction.value = '';
  }
}

async function runWF10Compliance() {
  busyAction.value = 'wf10';
  setFeedback('', '');
  try {
    const res = await executeWorkflow('WF10', {
      contractId: contract.value.id,
      title: contract.value.title,
      partner: contract.value.partner,
      type: contract.value.type,
      stage: contract.value.stage,
      start: contract.value.start,
      end: contract.value.end,
      content: contract.value.content,
      criteria: criteriaList.value,
    });
    if (!res?.evaluations) throw new Error(res?.message || 'Không nhận được kết quả đánh giá tuân thủ hợp lệ.');
    await loadWorkspace();
    selectTab('compliance');
    setFeedback(`Đã rà soát ${Object.keys(res.evaluations).length} tiêu chí tuân thủ (${res.complianceScore}%).`);
  } catch (err) {
    setFeedback('', `Không thể kiểm tra tuân thủ: ${err.message}`);
  } finally {
    busyAction.value = '';
  }
}

async function saveComplianceManual() {
  busyAction.value = 'save-cmp';
  try {
    await apiRequest(`/api/compliance/${encodeURIComponent(props.contractId)}`, {
      method: 'POST',
      body: {
        evaluations: complianceEdits.value,
        criteria: criteriaList.value,
        generalNote: complianceNote.value,
      },
    });
    await loadWorkspace();
    setFeedback('Đã lưu kết quả đánh giá tuân thủ.');
  } catch (err) {
    setFeedback('', err.message);
  } finally {
    busyAction.value = '';
  }
}

async function runWF11Deadlines() {
  busyAction.value = 'wf11';
  setFeedback('', '');
  try {
    const res = await executeWorkflow('WF11', {
      contracts: [contract.value],
      today: props.today,
    });
    await loadWorkspace();
    selectTab('obligations');
    setFeedback(`Đã đồng bộ ${res?.extractedCount || 0} mốc nghĩa vụ cho hợp đồng.`);
  } catch (err) {
    setFeedback('', `Không thể trích xuất nghĩa vụ: ${err.message}`);
  } finally {
    busyAction.value = '';
  }
}

async function addManualObligation() {
  if (!newObl.value.title.trim() || !newObl.value.dueDate) {
    setFeedback('', 'Nhập tiêu đề và hạn hoàn thành nghĩa vụ.');
    return;
  }
  busyAction.value = 'add-obl';
  try {
    await apiRequest('/api/obligations', {
      method: 'POST',
      body: { ...newObl.value, contractId: props.contractId },
    });
    newObl.value = { type: 'payment', title: '', dueDate: '', amount: '', clauseRef: '', responsibleParty: 'internal', responsiblePartyName: 'Bên mình' };
    showOblForm.value = false;
    await loadWorkspace();
    setFeedback('Đã lưu nghĩa vụ.');
  } catch (err) {
    setFeedback('', err.message);
  } finally {
    busyAction.value = '';
  }
}

async function toggleObligationDone(obl) {
  const nextStatus = obl.status === 'completed' ? 'pending' : 'completed';
  try {
    await apiRequest(`/api/obligations/${obl.id}`, {
      method: 'PATCH',
      body: { status: nextStatus, completedAt: nextStatus === 'completed' ? props.today : null },
    });
    await loadWorkspace();
  } catch (err) {
    setFeedback('', err.message);
  }
}

async function updateLawImpactStatus(lawId, status) {
  try {
    await apiRequest(`/api/laws/${encodeURIComponent(lawId)}/impacts/${encodeURIComponent(props.contractId)}`, {
      method: 'PATCH',
      body: { status },
    });
    await loadWorkspace();
    setFeedback('Đã cập nhật trạng thái xử lý tác động văn bản luật.');
  } catch (err) {
    setFeedback('', err.message);
  }
}

async function createManualAlert() {
  if (!newAlert.value.title.trim()) {
    setFeedback('', 'Nhập tiêu đề cảnh báo.');
    return;
  }
  busyAction.value = 'add-alert';
  try {
    await apiRequest('/api/alerts', {
      method: 'POST',
      body: { ...newAlert.value, contractId: props.contractId },
    });
    newAlert.value = { severity: 'warning', source: 'compliance', title: '', description: '', financialRisk: '', legalBasis: '', recommendation: '', assignedTo: 'Phòng Pháp chế & Tuân thủ' };
    showAlertForm.value = false;
    await loadWorkspace();
    setFeedback('Đã tạo cảnh báo mới.');
  } catch (err) {
    setFeedback('', err.message);
  } finally {
    busyAction.value = '';
  }
}

async function updateAlertStatus(alertItem, nextStatus) {
  try {
    await apiRequest(`/api/alerts/${encodeURIComponent(alertItem.alertId)}`, {
      method: 'PATCH',
      body: { status: nextStatus },
    });
    await loadWorkspace();
  } catch (err) {
    setFeedback('', err.message);
  }
}

function getCritStatus(id) {
  return complianceEdits.value[id]?.status || 'pending';
}

function setCritStatus(c, status) {
  const cur = complianceEdits.value[c.id] || { evidence: '', title: c.title, category: c.categoryId, lawReference: c.lawReference };
  complianceEdits.value[c.id] = { ...cur, status };
}

function setCritEvidence(c, text) {
  const cur = complianceEdits.value[c.id] || { status: 'pending', title: c.title, category: c.categoryId, lawReference: c.lawReference };
  complianceEdits.value[c.id] = { ...cur, evidence: text };
}
</script>

<template>
  <div class="view-animate workspace-shell">
    <!-- Top Workspace Header -->
    <div class="panel workspace-header" style="margin-bottom: 18px;">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 14px;">
        <div>
          <button class="text-button" style="margin-bottom: 8px;" @click="emit('back')">
            <ArrowLeft :size="15" /> Quay lại danh sách hợp đồng
          </button>
          <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
            <h2 style="margin: 0;">{{ contract?.title || 'Đang tải hợp đồng...' }}</h2>
            <StatusBadge v-if="contract" :tone="statusOf(contract, today).tone">
              {{ statusOf(contract, today).label }}
            </StatusBadge>
            <StatusBadge
              v-if="contract"
              :tone="riskTone(contract.riskLevel)"
            >
              Rủi ro: {{ riskLabel(contract.riskLevel) }}
            </StatusBadge>
          </div>
          <p v-if="contract" class="muted" style="margin: 6px 0 0;">
            Đối tác: <b>{{ contract.partner || 'Chưa xác định' }}</b> · Loại: <b>{{ contract.type }}</b>
            <template v-if="contract.contractValue"> · Giá trị: <b>{{ Number(contract.contractValue).toLocaleString('vi-VN') }} {{ contract.currency }}</b></template>
            · <span :title="`Mã tham chiếu: ${contract.id}`" class="ref-code-hint">{{ shortRefCode(contract.id) }}</span>
          </p>
        </div>

        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button class="button secondary" :disabled="loading" @click="loadWorkspace">
            <RefreshCw :size="15" /> Tải lại
          </button>
          <button v-if="canEditLegal && contract" class="button primary" @click="emit('edit-contract', contract)">
            <Edit3 :size="15" /> Sửa thông tin chung
          </button>
        </div>
      </div>

      <ContractPipelineTracker
        v-if="workspace"
        :workspace="workspace"
        :compliance-score="complianceScore"
        :busy-action="busyAction"
        :can-edit-legal="canEditLegal"
        @select-tab="selectTab($event)"
        @run-step="handlePipelineRun"
      />

      <!-- 6 Main Workspace Tabs (Single balanced row) -->
      <div class="workspace-tabs" role="tablist">
        <button
          v-for="t in tabs"
          :key="t.id"
          role="tab"
          :aria-selected="activeTab === t.id"
          class="workspace-tab-btn"
          :class="{ active: activeTab === t.id }"
          @click="selectTab(t.id)"
        >
          <component :is="t.icon" :size="14" />
          <span>{{ t.label }}</span>
        </button>
      </div>
    </div>

    <div v-if="loading" class="panel empty">Đang tải chi tiết hợp đồng...</div>
    <div v-else-if="errorMsg" class="panel form-error" role="alert">
      {{ errorMsg }}
      <button class="button secondary" style="margin-left: 12px;" @click="loadWorkspace">Thử lại</button>
    </div>

    <template v-else-if="workspace">
      <div v-if="actionError" class="form-error" role="alert" style="margin-bottom: 14px;">{{ actionError }}</div>
      <div v-if="actionSuccess" class="form-success" role="status" style="margin-bottom: 14px;">{{ actionSuccess }}</div>

      <!-- TAB 1: TỔNG QUAN -->
      <section v-if="activeTab === 'overview'" class="panel">
        <div class="section-head">
          <div>
            <h3>Tổng quan hồ sơ hợp đồng</h3>
            <p class="muted">Thông tin tổng hợp toàn bộ điều khoản, rủi ro, tuân thủ và nghĩa vụ của hợp đồng.</p>
          </div>
        </div>

        <div class="workspace-kpi-grid" style="margin: 16px 0;">
          <button type="button" class="kpi-card kpi-card-btn" @click="selectTab('clauses')">
            <small>Điều khoản đã bóc tách</small>
            <b>{{ workspace.clauses.length }}</b>
          </button>
          <button type="button" class="kpi-card kpi-card-btn" @click="selectTab('risks')">
            <small>Lượt rà soát rủi ro AI</small>
            <b>{{ workspace.riskReviews.length }}</b>
          </button>
          <button type="button" class="kpi-card kpi-card-btn" @click="selectTab('compliance')">
            <small>Tỷ lệ tuân thủ</small>
            <b>{{ complianceScore !== null ? complianceScore + '%' : 'Chưa chấm' }}</b>
          </button>
          <button type="button" class="kpi-card kpi-card-btn" @click="selectTab('history')">
            <small>Phiên bản lưu trữ</small>
            <b>{{ workspace.versions.length }}</b>
          </button>
          <button type="button" class="kpi-card kpi-card-btn" @click="selectTab('obligations')">
            <small>Nghĩa vụ chờ xử lý</small>
            <b style="color: var(--color-accent-amber);">{{ workspace.obligations.filter(o => o.status === 'pending').length }}</b>
          </button>
          <button type="button" class="kpi-card kpi-card-btn" @click="selectTab('alerts')">
            <small>Cảnh báo đang mở</small>
            <b style="color: var(--color-accent-rose);">{{ workspace.alerts.filter(a => a.status !== 'resolved' && a.status !== 'dismissed').length }}</b>
          </button>
        </div>

        <div class="workspace-meta-grid">
          <div class="meta-box">
            <small>Giai đoạn</small>
            <b>{{ stageLabel(contract.stage) }}</b>
          </div>
          <div class="meta-box">
            <small>Ngày bắt đầu</small>
            <b>{{ dateLabel(contract.start) }}</b>
          </div>
          <div class="meta-box">
            <small>Ngày kết thúc</small>
            <b>{{ dateLabel(contract.end) }}</b>
          </div>
          <div class="meta-box">
            <small>Tài liệu & Luật tác động</small>
            <b>{{ workspace.documents.length }} tệp · {{ workspace.lawImpacts.length }} luật</b>
          </div>
        </div>

        <div v-if="canEditLegal" style="margin-top: 20px; display: flex; gap: 10px; flex-wrap: wrap;">
          <button class="button secondary" :disabled="Boolean(busyAction)" @click="runWF02Clauses">
            <Play :size="14" /> {{ busyAction === 'wf02' ? 'Đang tách điều khoản...' : 'Tách điều khoản tự động' }}
          </button>
          <button class="button secondary" :disabled="Boolean(busyAction)" @click="runWF03Risks">
            <Play :size="14" /> {{ busyAction === 'wf03' ? 'Đang rà soát rủi ro...' : 'Rà soát rủi ro AI' }}
          </button>
          <button class="button secondary" :disabled="Boolean(busyAction)" @click="runWF05Summary">
            <Play :size="14" /> {{ busyAction === 'wf05' ? 'Đang tóm tắt...' : 'Tóm tắt hợp đồng AI' }}
          </button>
          <button class="button secondary" :disabled="Boolean(busyAction)" @click="runWF10Compliance">
            <Play :size="14" /> {{ busyAction === 'wf10' ? 'Đang kiểm tra...' : 'Kiểm tra tuân thủ' }}
          </button>
          <button class="button secondary" :disabled="Boolean(busyAction)" @click="runWF11Deadlines">
            <Play :size="14" /> {{ busyAction === 'wf11' ? 'Đang trích xuất...' : 'Trích xuất nghĩa vụ' }}
          </button>
        </div>
      </section>

      <!-- TAB 2: NỘI DUNG & ĐIỀU KHOẢN -->
      <section v-else-if="activeTab === 'content_clauses'" class="panel">
        <div class="sub-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            :aria-selected="subTab.content_clauses === 'clauses'"
            class="sub-tab-btn"
            :class="{ active: subTab.content_clauses === 'clauses' }"
            @click="setSubTab('content_clauses', 'clauses')"
          >
            <Layers :size="14" /> Điều khoản ({{ workspace.clauses.length }})
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="subTab.content_clauses === 'content'"
            class="sub-tab-btn"
            :class="{ active: subTab.content_clauses === 'content' }"
            @click="setSubTab('content_clauses', 'content')"
          >
            <FileText :size="14" /> Toàn văn hợp đồng ({{ numberedLines.length }} dòng)
          </button>
        </div>

        <template v-if="subTab.content_clauses === 'clauses'">
          <div class="section-head">
            <div>
              <h3>Danh sách điều khoản ({{ workspace.clauses.length }})</h3>
              <p class="muted">Các điều khoản được tách tự động hoặc thêm thủ công để rà soát và dẫn chứng.</p>
            </div>
            <div v-if="canEditLegal" style="display: flex; gap: 8px;">
              <button class="button secondary" @click="showClauseForm = !showClauseForm">
                <Plus :size="15" /> Thêm điều khoản
              </button>
              <button class="button primary" :disabled="busyAction === 'wf02'" @click="runWF02Clauses">
                <Play :size="15" /> {{ busyAction === 'wf02' ? 'Đang bóc tách...' : 'Tách điều khoản' }}
              </button>
            </div>
          </div>

          <form v-if="showClauseForm" class="sub-form" @submit.prevent="addManualClause">
            <div class="form-grid">
              <input v-model="newClause.clauseNumber" placeholder="Số hiệu (vd: Điều 6)" />
              <input v-model="newClause.clauseTitle" required placeholder="Tên điều khoản" />
              <select v-model="newClause.riskLevel">
                <option value="LOW">Rủi ro thấp</option>
                <option value="MEDIUM">Rủi ro trung bình</option>
                <option value="HIGH">Rủi ro cao</option>
              </select>
            </div>
            <textarea v-model="newClause.clauseContent" rows="4" required placeholder="Nội dung nguyên văn điều khoản..."></textarea>
            <div style="display: flex; gap: 8px;">
              <button type="submit" class="button primary" :disabled="busyAction === 'add-clause'">Lưu điều khoản</button>
              <button type="button" class="button secondary" @click="showClauseForm = false">Đóng</button>
            </div>
          </form>

          <div v-if="!workspace.clauses.length" class="empty">Chưa có điều khoản nào được trích xuất. Bấm "Tách điều khoản" hoặc thêm thủ công.</div>
          <div v-else class="stack-list" style="margin-top: 14px;">
            <article v-for="cl in workspace.clauses" :key="cl.id" class="sub-card">
              <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px;">
                <div>
                  <b>{{ cl.clauseNumber ? `${cl.clauseNumber} — ` : '' }}{{ cl.clauseTitle }}</b>
                  <small v-if="cl.startLine">Dòng {{ cl.startLine }}–{{ cl.endLine || cl.startLine }}</small>
                </div>
                <div style="display: flex; align-items: center; gap: 8px;">
                  <StatusBadge :tone="riskTone(cl.riskLevel)">
                    {{ riskLabel(cl.riskLevel) }}
                  </StatusBadge>
                  <button v-if="canEditLegal" class="icon-button" title="Xóa điều khoản" @click="deleteClause(cl.id)">
                    <Trash2 :size="15" />
                  </button>
                </div>
              </div>
              <p style="margin: 8px 0 0; white-space: pre-wrap;">{{ cl.clauseContent }}</p>
            </article>
          </div>
        </template>

        <template v-else>
          <div class="section-head">
            <div>
              <h3>Toàn văn nội dung hợp đồng</h3>
              <p class="muted">{{ numberedLines.length }} dòng · Chỉnh sửa trực tiếp sẽ tự động tạo phiên bản mới trong lịch sử.</p>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              <button class="button secondary" @click="showLineNumbers = !showLineNumbers">
                {{ showLineNumbers ? 'Ẩn số dòng' : 'Hiện số dòng' }}
              </button>
              <button class="button secondary" @click="copyContractText">
                <component :is="copied ? Check : Copy" :size="15" /> {{ copied ? 'Đã chép' : 'Sao chép' }}
              </button>
              <button v-if="canEditLegal && !editingContent" class="button primary" @click="editingContent = true">
                <Edit3 :size="15" /> Chỉnh sửa văn bản
              </button>
            </div>
          </div>

          <div v-if="editingContent" style="display: grid; gap: 12px; margin-top: 14px;">
            <textarea v-model="draftContentText" rows="16" style="width: 100%; font-family: monospace;"></textarea>
            <input v-model="contentChangeNote" placeholder="Ghi chú thay đổi phiên bản (vd: Sửa mức phạt vi phạm về 8%)" />
            <div style="display: flex; gap: 10px;">
              <button class="button primary" :disabled="busyAction === 'save-content'" @click="saveEditedContent">
                <Save :size="15" /> {{ busyAction === 'save-content' ? 'Đang lưu...' : 'Lưu & tạo phiên bản mới' }}
              </button>
              <button class="button secondary" @click="editingContent = false; draftContentText = contract.content">Hủy</button>
            </div>
          </div>
          <div v-else class="code-lines-box">
            <div v-for="l in numberedLines" :key="l.number" class="code-line-row">
              <span v-if="showLineNumbers" class="line-no">{{ l.number }}</span>
              <span class="line-txt">{{ l.text || ' ' }}</span>
            </div>
          </div>
        </template>
      </section>

      <!-- TAB 3: PHÂN TÍCH & RỦI RO AI -->
      <section v-else-if="activeTab === 'ai_review'" class="panel">
        <div class="sub-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            :aria-selected="subTab.ai_review === 'risks'"
            class="sub-tab-btn"
            :class="{ active: subTab.ai_review === 'risks' }"
            @click="setSubTab('ai_review', 'risks')"
          >
            <ShieldAlert :size="14" /> Rà soát rủi ro ({{ workspace.riskReviews.length }})
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="subTab.ai_review === 'ai_summary'"
            class="sub-tab-btn"
            :class="{ active: subTab.ai_review === 'ai_summary' }"
            @click="setSubTab('ai_review', 'ai_summary')"
          >
            <Sparkles :size="14" /> Tóm tắt & Phân loại ({{ workspace.summaries.length }})
          </button>
        </div>

        <template v-if="subTab.ai_review === 'risks'">
          <div class="section-head">
            <div>
              <h3>Đánh giá rủi ro hợp đồng</h3>
              <p class="muted">Phát hiện mâu thuẫn số liệu, điều khoản bất lợi và trích dẫn nguyên văn dòng để kiểm chứng.</p>
            </div>
            <button v-if="canEditLegal" class="button primary" :disabled="busyAction === 'wf03'" @click="runWF03Risks">
              <ShieldAlert :size="15" /> {{ busyAction === 'wf03' ? 'Đang rà soát rủi ro...' : 'Rà soát rủi ro AI' }}
            </button>
          </div>

          <div v-if="!workspace.riskReviews.length" class="empty">Chưa có lượt rà soát rủi ro nào cho hợp đồng này.</div>
          <div v-else class="stack-list" style="margin-top: 14px;">
            <article v-for="rev in workspace.riskReviews" :key="rev.id" class="sub-card">
              <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                <div>
                  <b>Lượt rà soát {{ shortRefCode(rev.id) }}</b>
                  <small>{{ friendlyReviewSource(rev.reviewedBy) }} · {{ dateTimeLabel(rev.createdAt) }}</small>
                </div>
                <StatusBadge :tone="riskTone(rev.overallRisk)">
                  Tổng thể: {{ riskLabel(rev.overallRisk) }}
                </StatusBadge>
              </div>
              <p v-if="rev.notes" class="muted" style="margin-top: 6px;">{{ rev.notes }}</p>
              <div v-if="!rev.issues?.length" class="muted" style="margin-top: 8px;">Không phát hiện vấn đề rủi ro trong lượt rà soát này.</div>
              <div v-else style="display: grid; gap: 8px; margin-top: 10px;">
                <div v-for="(iss, idx) in rev.issues" :key="idx" class="issue-row">
                  <div style="display: flex; justify-content: space-between; gap: 8px; align-items: center;">
                    <b>{{ issueCategoryLabel(iss.category) }} · Dòng {{ iss.start_line || iss.clauseId || '—' }}</b>
                    <StatusBadge :tone="riskTone(iss.severity)">
                      {{ riskLabel(iss.severity) }}
                    </StatusBadge>
                  </div>
                  <div v-if="iss.evidence" style="font-size: 12px; margin-top: 4px;"><code>{{ iss.evidence }}</code></div>
                  <p style="margin: 4px 0 0;">{{ iss.message || iss.title }}</p>
                  <small v-if="iss.recommendation" style="display: block; margin-top: 4px;">Khuyến nghị: {{ iss.recommendation }}</small>
                </div>
              </div>
            </article>
          </div>
        </template>

        <template v-else>
          <div class="section-head">
            <div>
              <h3>Phân tích & Tóm tắt AI</h3>
              <p class="muted">Kết quả AI hỗ trợ đọc nhanh các điều khoản trọng yếu, bạn có thể hiệu chỉnh và lưu lại.</p>
            </div>
            <button v-if="canEditLegal" class="button primary" :disabled="busyAction === 'wf05'" @click="runWF05Summary">
              <Sparkles :size="15" /> {{ busyAction === 'wf05' ? 'Đang tóm tắt AI...' : 'Tóm tắt hợp đồng' }}
            </button>
          </div>

          <div v-if="!workspace.summaries.length" class="empty">Chưa có bản phân tích tóm tắt AI nào cho hợp đồng này.</div>
          <div v-else class="stack-list" style="margin-top: 14px;">
            <article v-for="s in workspace.summaries" :key="s.id" class="sub-card">
              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                <div>
                  <b>{{ s.classification || 'Phân tích hợp đồng' }}</b>
                  <small>Tạo lúc: {{ dateTimeLabel(s.createdAt) }}</small>
                </div>
                <div style="display: flex; gap: 8px; align-items: center;">
                  <StatusBadge :tone="riskTone(s.riskLevel)">
                    Rủi ro: {{ riskLabel(s.riskLevel) }}
                  </StatusBadge>
                  <button v-if="canEditLegal && editingSummaryId !== s.id" class="button secondary" @click="startEditSummary(s)">
                    <Edit3 :size="14" /> Kiểm tra & Chỉnh sửa
                  </button>
                </div>
              </div>

              <div v-if="editingSummaryId === s.id" style="display: grid; gap: 10px; margin-top: 12px;">
                <input v-model="summaryDraft.classification" placeholder="Phân loại hợp đồng" />
                <select v-model="summaryDraft.riskLevel">
                  <option value="LOW">Thấp</option>
                  <option value="MEDIUM">Trung bình</option>
                  <option value="HIGH">Cao</option>
                </select>
                <textarea v-model="summaryDraft.summary" rows="5"></textarea>
                <div style="display: flex; gap: 8px;">
                  <button class="button primary" @click="saveSummaryEdit(s.id)">Lưu kết quả hiệu chỉnh</button>
                  <button class="button secondary" @click="editingSummaryId = null">Hủy</button>
                </div>
              </div>
              <div v-else style="margin-top: 10px;">
                <p style="white-space: pre-wrap;">{{ s.summary }}</p>
                <div v-if="s.keyPoints" class="summary-details-grid">
                  <div v-if="s.keyPoints.parties" class="summary-detail-item">
                    <small>Các bên tham gia</small>
                    <p>{{ s.keyPoints.parties }}</p>
                  </div>
                  <div v-if="s.keyPoints.value_payment" class="summary-detail-item">
                    <small>Giá trị & Thanh toán</small>
                    <p>{{ s.keyPoints.value_payment }}</p>
                  </div>
                  <div v-if="s.keyPoints.duration_termination" class="summary-detail-item">
                    <small>Thời hạn & Chấm dứt</small>
                    <p>{{ s.keyPoints.duration_termination }}</p>
                  </div>
                  <div v-if="s.keyPoints.obligations?.length" class="summary-detail-item">
                    <small>Nghĩa vụ các bên</small>
                    <ul>
                      <li v-for="(ob, oi) in s.keyPoints.obligations" :key="oi">{{ ob }}</li>
                    </ul>
                  </div>
                  <div v-if="s.keyPoints.notable_points?.length" class="summary-detail-item">
                    <small>Điểm cần lưu ý</small>
                    <ul>
                      <li v-for="(pt, pi) in s.keyPoints.notable_points" :key="pi">{{ pt }}</li>
                    </ul>
                  </div>
                  <div v-if="s.keyPoints.missing_information?.length" class="summary-detail-item">
                    <small>Thông tin còn thiếu</small>
                    <ul>
                      <li v-for="(ms, mi) in s.keyPoints.missing_information" :key="mi">{{ ms }}</li>
                    </ul>
                  </div>
                </div>
                <div v-if="s.tags?.length" style="display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px;">
                  <span v-for="tg in s.tags" :key="tg" class="pill-tag">{{ tg }}</span>
                </div>
              </div>
            </article>
          </div>
        </template>
      </section>

      <!-- TAB 4: PHIÊN BẢN & SOẠN THẢO -->
      <section v-else-if="activeTab === 'versions'" class="panel">
        <div class="sub-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            :aria-selected="subTab.versions === 'compare'"
            class="sub-tab-btn"
            :class="{ active: subTab.versions === 'compare' }"
            @click="setSubTab('versions', 'compare')"
          >
            <GitCompare :size="14" /> So sánh phiên bản ({{ workspace.comparisons.length }})
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="subTab.versions === 'history'"
            class="sub-tab-btn"
            :class="{ active: subTab.versions === 'history' }"
            @click="setSubTab('versions', 'history')"
          >
            <History :size="14" /> Lịch sử ({{ workspace.versions.length }})
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="subTab.versions === 'drafts'"
            class="sub-tab-btn"
            :class="{ active: subTab.versions === 'drafts' }"
            @click="setSubTab('versions', 'drafts')"
          >
            <FilePlus2 :size="14" /> Soạn thảo liên kết ({{ workspace.drafts.length }})
          </button>
        </div>

        <template v-if="subTab.versions === 'compare'">
          <div class="section-head">
            <div>
              <h3>So sánh phiên bản hợp đồng</h3>
              <p class="muted">Chọn 2 phiên bản để đối chiếu điều khoản thêm, xóa, sửa và đánh giá tác động rủi ro.</p>
            </div>
          </div>

          <div v-if="workspace.versions.length >= 1 && canEditLegal" class="sub-form" style="margin-top: 12px;">
            <div class="form-grid">
              <label>Phiên bản V1 (Gốc)
                <select v-model="compareV1Id">
                  <option v-for="v in workspace.versions" :key="v.id" :value="v.id">v{{ v.versionNumber }} ({{ v.changeNote }})</option>
                </select>
              </label>
              <label>Phiên bản V2 (Mới)
                <select v-model="compareV2Id">
                  <option :value="contract.id">Bản hiện tại ({{ contract.title }})</option>
                  <option v-for="v in workspace.versions" :key="v.id" :value="v.id">v{{ v.versionNumber }} ({{ v.changeNote }})</option>
                </select>
              </label>
            </div>
            <button class="button primary" :disabled="busyAction === 'wf06'" @click="runWF06Compare">
              <GitCompare :size="15" /> {{ busyAction === 'wf06' ? 'Đang đối chiếu...' : 'So sánh 2 phiên bản' }}
            </button>
          </div>

          <div v-if="!workspace.comparisons.length" class="empty" style="margin-top: 12px;">Chưa có lịch sử đối chiếu phiên bản cho hợp đồng này.</div>
          <div v-else class="stack-list" style="margin-top: 14px;">
            <article v-for="comp in workspace.comparisons" :key="comp.id" class="sub-card">
              <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                <b>Đối chiếu {{ shortRefCode(comp.id) }}</b>
                <StatusBadge :tone="riskTone(comp.riskImpact)">
                  Tác động: {{ riskLabel(comp.riskImpact) }}
                </StatusBadge>
              </div>
              <p style="margin-top: 8px;">{{ comp.summaryChanges }}</p>
              <VersionDiffViewer :comparison="comp" />
            </article>
          </div>
        </template>

        <template v-else-if="subTab.versions === 'history'">
          <div class="section-head">
            <div>
              <h3>Lịch sử phiên bản ({{ workspace.versions.length }})</h3>
              <p class="muted">Mỗi lần lưu sửa nội dung hợp đồng, hệ thống tự động tạo bản lưu lịch sử phiên bản mới.</p>
            </div>
            <div v-if="canEditLegal" style="display: flex; gap: 8px; flex-wrap: wrap;">
              <input v-model="newVersionNote" placeholder="Ghi chú phiên bản..." style="width: 220px;" />
              <button class="button primary" :disabled="busyAction === 'snapshot'" @click="createVersionSnapshot">
                <Plus :size="15" /> Lưu phiên bản
              </button>
            </div>
          </div>

          <div v-if="!workspace.versions.length" class="empty">Chưa có lịch sử phiên bản. Bấm "Lưu phiên bản" để tạo mốc v1.</div>
          <div v-else class="stack-list" style="margin-top: 14px;">
            <article v-for="v in workspace.versions" :key="v.id" class="sub-card">
              <div style="display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
                <b>Phiên bản v{{ v.versionNumber }} — {{ v.title }}</b>
                <small>{{ v.changedBy }} · {{ dateTimeLabel(v.createdAt) }}</small>
              </div>
              <p class="muted" style="margin: 4px 0;">Ghi chú: {{ v.changeNote }}</p>
              <details>
                <summary style="cursor: pointer; font-size: 12.5px;">Xem nội dung văn bản v{{ v.versionNumber }}</summary>
                <pre class="version-pre">{{ v.content }}</pre>
              </details>
            </article>
          </div>
        </template>

        <template v-else>
          <div class="section-head">
            <div>
              <h3>Không gian soạn thảo liên kết</h3>
              <p class="muted">Các bản nháp gắn với hợp đồng này hoặc mở Soạn thảo & Phân tích để soạn hợp đồng mới từ mẫu chuẩn.</p>
            </div>
            <button class="button primary" @click="emit('navigate', 'studio')">
              <FilePlus2 :size="15" /> Mở Soạn thảo & Phân tích
            </button>
          </div>

          <div v-if="!workspace.drafts.length" class="empty">Không có bản nháp phụ lục/hợp đồng liên kết riêng cho hợp đồng này.</div>
          <div v-else class="stack-list" style="margin-top: 14px;">
            <article v-for="d in workspace.drafts" :key="d.id" class="sub-card">
              <b>{{ d.title || shortRefCode(d.id) }} ({{ d.contractType }})</b>
              <small>Bên A: {{ d.partyA }} · Bên B: {{ d.partyB }} · Trạng thái: {{ stageLabel(d.status) }}</small>
              <p style="margin-top: 8px; white-space: pre-wrap;">{{ d.previewContent?.slice(0, 400) }}...</p>
            </article>
          </div>
        </template>
      </section>

      <!-- TAB 5: TUÂN THỦ & PHÁP LUẬT -->
      <section v-else-if="activeTab === 'compliance_laws'" class="panel">
        <div class="sub-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            :aria-selected="subTab.compliance_laws === 'compliance'"
            class="sub-tab-btn"
            :class="{ active: subTab.compliance_laws === 'compliance' }"
            @click="setSubTab('compliance_laws', 'compliance')"
          >
            <ClipboardCheck :size="14" /> Checklist tuân thủ
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="subTab.compliance_laws === 'laws'"
            class="sub-tab-btn"
            :class="{ active: subTab.compliance_laws === 'laws' }"
            @click="setSubTab('compliance_laws', 'laws')"
          >
            <BookOpen :size="14" /> Văn bản pháp luật ({{ workspace.lawImpacts.length }})
          </button>
        </div>

        <template v-if="subTab.compliance_laws === 'compliance'">
          <div class="section-head">
            <div>
              <h3>Kiểm tra tuân thủ pháp lý</h3>
              <p class="muted">Điểm hiện tại: <b>{{ complianceScore !== null ? complianceScore + '%' : 'Chưa chấm' }}</b> · Kết quả được lưu trực tiếp vào hồ sơ hợp đồng.</p>
            </div>
            <div v-if="canEditLegal" style="display: flex; gap: 8px;">
              <button class="button secondary" :disabled="busyAction === 'save-cmp'" @click="saveComplianceManual">
                <Save :size="15" /> Lưu đánh giá
              </button>
              <button class="button primary" :disabled="busyAction === 'wf10'" @click="runWF10Compliance">
                <Play :size="15" /> {{ busyAction === 'wf10' ? 'Đang kiểm tra...' : 'Kiểm tra tự động AI' }}
              </button>
            </div>
          </div>

          <div class="stack-list" style="margin-top: 14px;">
            <div v-for="c in criteriaList" :key="c.id" class="sub-card">
              <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                <div>
                  <b>[{{ c.id }}] {{ c.title }}</b>
                  <small>{{ c.lawReference }}</small>
                </div>
                <div class="status-pill-group">
                  <button
                    v-for="st in ['pass', 'warning', 'fail', 'pending']"
                    :key="st"
                    type="button"
                    :disabled="!canEditLegal"
                    class="pill-choice"
                    :class="{ selected: getCritStatus(c.id) === st, [st]: true }"
                    @click="setCritStatus(c, st)"
                  >
                    {{ complianceStatusLabel(st) }}
                  </button>
                </div>
              </div>
              <input
                :disabled="!canEditLegal"
                :value="complianceEdits[c.id]?.evidence || ''"
                placeholder="Ghi chú dẫn chứng / cơ sở đánh giá..."
                style="width: 100%; margin-top: 8px;"
                @input="setCritEvidence(c, $event.target.value)"
              />
            </div>
          </div>

          <div style="margin-top: 14px;">
            <label>Ghi chú đánh giá tổng hợp</label>
            <textarea v-model="complianceNote" :disabled="!canEditLegal" rows="3" style="width: 100%; margin-top: 6px;"></textarea>
          </div>
        </template>

        <template v-else>
          <div class="section-head">
            <div>
              <h3>Văn bản pháp luật tác động</h3>
              <p class="muted">Kết quả sàng lọc tự động đối chiếu quy định mới — bạn nên kiểm tra lại trước khi chỉnh sửa phụ lục.</p>
            </div>
            <button class="button secondary" @click="emit('navigate', 'laws')">Mở Kho Văn bản Luật</button>
          </div>

          <div v-if="!workspace.lawImpacts.length" class="empty">Chưa ghi nhận văn bản pháp luật nào ảnh hưởng tới hợp đồng này.</div>
          <div v-else class="stack-list" style="margin-top: 14px;">
            <article v-for="imp in workspace.lawImpacts" :key="imp.lawId" class="sub-card">
              <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                <div>
                  <b>{{ imp.lawCode }} — {{ imp.lawTitle }}</b>
                  <small v-if="imp.matchedClause">Điều khoản đối chiếu: {{ imp.matchedClause }}</small>
                </div>
                <div style="display: flex; gap: 8px; align-items: center;">
                  <StatusBadge :tone="riskTone(imp.riskLevel)">
                    {{ riskLabel(imp.riskLevel) }}
                  </StatusBadge>
                  <select
                    v-if="canEditLegal"
                    :value="imp.status"
                    @change="updateLawImpactStatus(imp.lawId, $event.target.value)"
                  >
                    <option value="PENDING_REVIEW">Chờ rà soát</option>
                    <option value="ADDENDUM_DRAFTED">Đã soạn phụ lục</option>
                    <option value="RESOLVED">Đã xử lý</option>
                  </select>
                </div>
              </div>
              <p style="margin: 8px 0 0;">{{ imp.impactAssessment }}</p>
              <small v-if="imp.actionRequired">Hành động khuyến nghị: {{ imp.actionRequired }}</small>
            </article>
          </div>
        </template>
      </section>

      <!-- TAB 6: NGHĨA VỤ & CẢNH BÁO -->
      <section v-else-if="activeTab === 'obligations_alerts'" class="panel">
        <div class="sub-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            :aria-selected="subTab.obligations_alerts === 'obligations'"
            class="sub-tab-btn"
            :class="{ active: subTab.obligations_alerts === 'obligations' }"
            @click="setSubTab('obligations_alerts', 'obligations')"
          >
            <ListChecks :size="14" /> Nghĩa vụ ({{ workspace.obligations.length }})
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="subTab.obligations_alerts === 'deadlines'"
            class="sub-tab-btn"
            :class="{ active: subTab.obligations_alerts === 'deadlines' }"
            @click="setSubTab('obligations_alerts', 'deadlines')"
          >
            <CalendarClock :size="14" /> Dòng thời gian
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="subTab.obligations_alerts === 'alerts'"
            class="sub-tab-btn"
            :class="{ active: subTab.obligations_alerts === 'alerts' }"
            @click="setSubTab('obligations_alerts', 'alerts')"
          >
            <Bell :size="14" /> Cảnh báo ({{ workspace.alerts.length }})
          </button>
        </div>

        <template v-if="subTab.obligations_alerts === 'obligations'">
          <div class="section-head">
            <div>
              <h3>Nghĩa vụ hợp đồng ({{ workspace.obligations.length }})</h3>
              <p class="muted">Theo dõi thanh toán, bàn giao, bảo hành, gia hạn và đánh dấu hoàn thành.</p>
            </div>
            <div v-if="canEditFinance" style="display: flex; gap: 8px;">
              <button class="button secondary" @click="showOblForm = !showOblForm">
                <Plus :size="15" /> Thêm nghĩa vụ
              </button>
              <button v-if="canEditLegal" class="button primary" :disabled="busyAction === 'wf11'" @click="runWF11Deadlines">
                <Play :size="15" /> {{ busyAction === 'wf11' ? 'Đang trích xuất...' : 'Trích xuất nghĩa vụ' }}
              </button>
            </div>
          </div>

          <form v-if="showOblForm" class="sub-form" @submit.prevent="addManualObligation">
            <div class="form-grid">
              <select v-model="newObl.type">
                <option value="payment">Thanh toán</option>
                <option value="deliverable">Bàn giao</option>
                <option value="renewal">Gia hạn</option>
                <option value="warranty">Bảo hành</option>
                <option value="compliance">Tuân thủ</option>
              </select>
              <input v-model="newObl.title" required placeholder="Tên nghĩa vụ" />
              <input v-model="newObl.dueDate" type="date" required />
              <input v-model="newObl.amount" placeholder="Giá trị tiền (nếu có)" />
            </div>
            <button type="submit" class="button primary" :disabled="busyAction === 'add-obl'">Lưu nghĩa vụ</button>
          </form>

          <div v-if="!workspace.obligations.length" class="empty">Hợp đồng chưa có mốc nghĩa vụ nào.</div>
          <div v-else class="stack-list" style="margin-top: 14px;">
            <article v-for="o in workspace.obligations" :key="o.id" class="sub-card">
              <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                <div>
                  <b>{{ o.title }}</b>
                  <small>Hạn: {{ dateLabel(o.dueDate) }} · Phụ trách: {{ o.responsiblePartyName || o.responsibleParty }} {{ o.amount ? `· ${o.amount}` : '' }}</small>
                </div>
                <div style="display: flex; gap: 8px; align-items: center;">
                  <StatusBadge :tone="o.status === 'completed' ? 'success' : o.urgency === 'overdue' ? 'danger' : 'warning'">
                    {{ o.status === 'completed' ? 'Hoàn thành' : (o.urgency === 'overdue' ? 'Quá hạn' : o.urgency === 'upcoming' ? 'Sắp tới hạn' : 'Đang theo dõi') }}
                  </StatusBadge>
                  <button v-if="canEditFinance" class="button secondary" @click="toggleObligationDone(o)">
                    <CheckCircle2 :size="14" /> {{ o.status === 'completed' ? 'Mở lại' : 'Hoàn thành' }}
                  </button>
                </div>
              </div>
            </article>
          </div>
        </template>

        <template v-else-if="subTab.obligations_alerts === 'deadlines'">
          <div class="section-head">
            <div>
              <h3>Dòng thời gian & Thời hạn hiệu lực</h3>
              <p class="muted">Từ ngày ký hiệu lực đến toàn bộ mốc nghĩa vụ và ngày đáo hạn hợp đồng.</p>
            </div>
          </div>
          <div v-if="!deadlineTimeline.length" class="empty">Chưa có mốc ngày tháng nào được thiết lập cho hợp đồng này.</div>
          <div v-else class="timeline-list" style="margin-top: 14px;">
            <div v-for="(ev, idx) in deadlineTimeline" :key="idx" class="timeline-row">
              <span class="timeline-date">{{ dateLabel(ev.date) }}</span>
              <div class="timeline-body">
                <b>{{ ev.title }}</b>
                <small v-if="ev.amount">Giá trị: {{ ev.amount }}</small>
              </div>
              <StatusBadge :tone="ev.status === 'completed' ? 'success' : ev.urgency === 'overdue' ? 'danger' : 'neutral'">
                {{ ev.status === 'completed' ? 'Đã xong' : (ev.urgency === 'overdue' ? 'Quá hạn' : ev.urgency === 'upcoming' ? 'Sắp tới hạn' : (ev.kind === 'contract_start' ? 'Hiệu lực' : ev.kind === 'contract_end' ? 'Đáo hạn' : 'Mốc theo dõi')) }}
              </StatusBadge>
            </div>
          </div>
        </template>

        <template v-else>
          <div class="section-head">
            <div>
              <h3>Cảnh báo pháp lý & Vận hành ({{ workspace.alerts.length }})</h3>
              <p class="muted">Bao gồm mô tả chi tiết, rủi ro tài chính, căn cứ pháp lý và trạng thái xử lý.</p>
            </div>
            <button v-if="canEditFinance" class="button secondary" @click="showAlertForm = !showAlertForm">
              <Plus :size="15" /> Tạo cảnh báo
            </button>
          </div>

          <form v-if="showAlertForm" class="sub-form" @submit.prevent="createManualAlert">
            <div class="form-grid">
              <select v-model="newAlert.severity">
                <option value="critical">Khẩn cấp</option>
                <option value="warning">Cảnh báo</option>
                <option value="info">Thông tin</option>
              </select>
              <input v-model="newAlert.title" required placeholder="Tiêu đề cảnh báo" />
            </div>
            <textarea v-model="newAlert.description" rows="2" placeholder="Mô tả chi tiết cảnh báo..."></textarea>
            <div class="form-grid">
              <input v-model="newAlert.financialRisk" placeholder="Rủi ro tài chính" />
              <input v-model="newAlert.assignedTo" placeholder="Người/bộ phận xử lý" />
            </div>
            <button type="submit" class="button primary" :disabled="busyAction === 'add-alert'">Lưu cảnh báo</button>
          </form>

          <div v-if="!workspace.alerts.length" class="empty">Không có cảnh báo nào gắn với hợp đồng này.</div>
          <div v-else class="stack-list" style="margin-top: 14px;">
            <article v-for="al in workspace.alerts" :key="al.alertId" class="sub-card">
              <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                <div>
                  <StatusBadge :tone="al.severity === 'critical' ? 'danger' : al.severity === 'warning' ? 'warning' : 'info'">
                    {{ al.severity === 'critical' ? 'Khẩn cấp' : al.severity === 'warning' ? 'Cảnh báo' : 'Thông tin' }}
                  </StatusBadge>
                  <b style="margin-left: 8px;">{{ al.title }}</b>
                  <small>Phụ trách: {{ al.assignedTo }} · {{ dateTimeLabel(al.createdAt) }}</small>
                </div>
                <select
                  v-if="canEditFinance"
                  :value="al.status"
                  @change="updateAlertStatus(al, $event.target.value)"
                >
                  <option value="new">Mới</option>
                  <option value="in_progress">Đang xử lý</option>
                  <option value="resolved">Đã xử lý</option>
                  <option value="dismissed">Đã bỏ qua</option>
                </select>
              </div>
              <p v-if="al.description" style="margin: 8px 0 0;">{{ al.description }}</p>
              <small v-if="al.financialRisk" style="display: block; margin-top: 4px;">Rủi ro tài chính: {{ al.financialRisk }}</small>
              <small v-if="al.recommendation" style="display: block; margin-top: 2px;">Khuyến nghị: {{ al.recommendation }}</small>
            </article>
          </div>
        </template>
      </section>
    </template>
  </div>
</template>

<style scoped>
.ref-code-hint {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
}

.workspace-kpi-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.kpi-card-btn {
  text-align: left;
  cursor: pointer;
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition: border-color 0.15s ease, transform 0.15s ease;
}

.kpi-card-btn:hover {
  border-color: var(--color-primary);
  transform: translateY(-1px);
}

.kpi-card-btn small {
  font-size: 12px;
  color: var(--color-text-muted);
}

.kpi-card-btn b {
  font-size: 22px;
  line-height: 1.2;
}

.sub-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-bottom: 14px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--color-border);
}

.sub-tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-surface-elevated);
  color: var(--color-text-muted);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.sub-tab-btn.active {
  background: rgba(59, 130, 246, 0.16);
  border-color: var(--color-primary);
  color: var(--color-text-main);
}

.summary-details-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 12px;
}

.summary-detail-item {
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-bg);
}

.summary-detail-item small {
  display: block;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  color: var(--color-text-muted);
  margin-bottom: 4px;
}

.summary-detail-item p,
.summary-detail-item ul {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
}

.summary-detail-item ul {
  padding-left: 18px;
}

@media (max-width: 900px) {
  .workspace-kpi-grid,
  .summary-details-grid {
    grid-template-columns: 1fr;
  }
}
</style>
