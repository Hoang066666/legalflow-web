<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import {
  GitBranch, Play, RefreshCw, ArrowUpRight, CheckCircle2, XCircle,
  Clock3, AlertTriangle, Server, History, X, Code2
} from 'lucide-vue-next';
import StatusBadge from '../components/StatusBadge.vue';
import { apiRequest, executeWorkflow, canEditFinance } from '../utils/apiClient.js';

const emit = defineEmits(['navigate']);

const catalog = ref({ n8n: { online: false }, workflows: [], recentRuns: [], note: '' });
const loading = ref(true);
const errorMsg = ref('');
const phaseFilter = ref(0); // 0 = all, 1..4
const activeTab = ref('hub'); // 'hub' | 'history'

// Runner Drawer / Modal state
const runnerWf = ref(null);
const runnerPayload = ref('{}');
const runningCode = ref('');
const runResult = ref(null);
const runError = ref('');
const showRawJson = ref(false);
const runnerContracts = ref([]);
const runnerDeclarations = ref([]);
const runnerTemplates = ref([]);
const runnerCriteria = ref([]);
const runnerContextLoading = ref(false);
const runnerLaws = ref([]);
const legalSearchQuery = ref('');
const legalSearchResults = ref([]);
const legalSearchLoading = ref(false);
const runnerContextError = ref('');
const runnerForm = ref({
  fileName: '',
  documentText: '',
  contractId: '',
  contractType: 'SERVICE',
  templateId: '',
  partyA: '',
  partyB: '',
  contractValue: '',
  startDate: new Date().toISOString().slice(0, 10),
  endDate: '',
  scopeText: '',
  paymentTerms: '',
  customNotes: '',
  summaryContent: '',
  compareMode: 'contracts',
  contractIdV1: '',
  contractIdV2: '',
  customV1: '',
  customV2: '',
  apiDocId: '',
  lawId: '',
  scope: 'all',
  source: 'manual_sync',
  declarationId: 'all',
  today: new Date().toISOString().slice(0, 10),
  sendEmail: false,
  recipientEmail: '',
});

const guidedWorkflowCodes = new Set([
  'WF01', 'WF02', 'WF03', 'WF04', 'WF05', 'WF06', 'WF07',
  'WF08', 'WF09', 'WF10', 'WF11', 'WF12', 'WF14',
]);
const isGuidedWorkflow = computed(() =>
  guidedWorkflowCodes.has(runnerWf.value?.code || ''),
);

async function loadCatalog() {
  loading.value = true;
  errorMsg.value = '';
  try {
    catalog.value = await apiRequest('/api/workflows/catalog');
  } catch (err) {
    errorMsg.value = err.message || 'Không tải được danh mục quy trình từ backend.';
  } finally {
    loading.value = false;
  }
}

function handleRunnerKeydown(event) {
  if (event.key === 'Escape' && runnerWf.value && !runningCode.value) {
    runnerWf.value = null;
  }
}

onMounted(() => {
  loadCatalog();
  window.addEventListener('keydown', handleRunnerKeydown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleRunnerKeydown);
});

const filteredWorkflows = computed(() =>
  (catalog.value.workflows || []).filter((w) => !phaseFilter.value || w.phase === phaseFilter.value),
);

async function loadRunnerContext(code) {
  runnerContextLoading.value = true;
  runnerContextError.value = '';
  runnerContracts.value = [];
  runnerDeclarations.value = [];
  runnerLaws.value = [];
  runnerTemplates.value = [];
  runnerCriteria.value = [];
  try {
    const needsContracts = ['WF01', 'WF02', 'WF03', 'WF05', 'WF06', 'WF10', 'WF11', 'WF12'].includes(code);
    const needsDeclarations = code === 'WF14';
    const needsLaws = ['WF08', 'WF09'].includes(code);
    const needsTemplates = code === 'WF04';
    const needsCriteria = code === 'WF10';
    const [contracts, declarations, laws, templates, criteria] = await Promise.all([
      needsContracts ? apiRequest('/api/contracts') : Promise.resolve([]),
      needsDeclarations ? apiRequest('/api/declarations') : Promise.resolve([]),
      needsLaws ? apiRequest('/api/laws') : Promise.resolve([]),
      needsTemplates ? apiRequest('/api/templates') : Promise.resolve([]),
      needsCriteria ? apiRequest('/api/compliance/criteria') : Promise.resolve([]),
    ]);
    if (!Array.isArray(contracts) || !Array.isArray(declarations) || !Array.isArray(laws) || !Array.isArray(templates) || !Array.isArray(criteria)) {
      throw new Error('Backend trả về dữ liệu danh mục không đúng định dạng.');
    }
    runnerContracts.value = contracts;
    runnerDeclarations.value = declarations;
    runnerLaws.value = laws;
    runnerTemplates.value = templates;
    runnerCriteria.value = criteria;
    runnerForm.value.contractId = code === 'WF01' ? '' : (contracts[0]?.id || '');
    runnerForm.value.contractIdV1 = contracts[0]?.id || '';
    runnerForm.value.contractIdV2 = contracts[1]?.id || contracts[0]?.id || '';
    runnerForm.value.lawId = laws[0]?.id || '';
    const firstApprovedTemplate = templates.find((item) => item.status === 'APPROVED');
    const serviceTemplate = templates.find((item) => item.status === 'APPROVED' && item.contractType === runnerForm.value.contractType);
    const defaultTemplate = serviceTemplate || firstApprovedTemplate;
    if (defaultTemplate) {
      runnerForm.value.contractType = defaultTemplate.contractType;
      runnerForm.value.templateId = defaultTemplate.id;
    }
  } catch (err) {
    runnerContextError.value = `Không tải được dữ liệu cần cho biểu mẫu: ${err.message}`;
  } finally {
    runnerContextLoading.value = false;
  }
}

function contractLines(contract) {
  return String(contract?.content || '')
    .split(/\r\n|\n|\r/)
    .map((text, index) => ({ number: index + 1, text }));
}

function buildGuidedPayload() {
  const code = runnerWf.value?.code;
  const f = runnerForm.value;
  const contract = runnerContracts.value.find((item) => item.id === f.contractId);
  const contractV1 = runnerContracts.value.find((item) => item.id === f.contractIdV1);
  const contractV2 = runnerContracts.value.find((item) => item.id === f.contractIdV2);
  const template = runnerTemplates.value.find((item) => item.id === f.templateId && item.status === 'APPROVED' && item.contractType === f.contractType)
    || runnerTemplates.value.find((item) => item.status === 'APPROVED' && item.contractType === f.contractType);
  if (code === 'WF10') {
    const criteria = runnerCriteria.value.length ? runnerCriteria.value : undefined;
    return contract
      ? { contractId: contract.id, title: contract.title, partner: contract.partner, type: contract.type, stage: contract.stage, start: contract.start, end: contract.end, content: contract.content || '', ...(criteria ? { criteria } : {}) }
      : { contractId: f.contractId, ...(criteria ? { criteria } : {}) };
  }
  if (code === 'WF11') {
    const targetContracts = f.scope === 'single' && f.contractId
      ? runnerContracts.value.filter((item) => item.id === f.contractId)
      : runnerContracts.value;
    return {
      contracts: targetContracts,
      today: f.today,
      recipientEmail: f.recipientEmail.trim() || undefined,
    };
  }
  if (code === 'WF12') {
    return {
      source: f.source,
      sendEmail: Boolean(f.sendEmail),
      recipientEmail: f.recipientEmail.trim() || undefined,
      contracts: runnerContracts.value,
      today: f.today,
    };
  }
  if (code === 'WF14') {
    const targetDecs = f.declarationId !== 'all'
      ? runnerDeclarations.value.filter((item) => String(item.declarationCode || item.id) === String(f.declarationId))
      : runnerDeclarations.value.filter((item) => item.status === 'pending' || item.status === 'ready');
    return {
      today: f.today,
      declarationId: f.declarationId !== 'all' ? f.declarationId : null,
      declarations: targetDecs,
      recipientEmail: f.recipientEmail.trim() || undefined,
      sendEmail: Boolean(f.sendEmail),
    };
  }
  if (code === 'WF01') {
    return {
      contractId: f.contractId || undefined,
      fileName: f.fileName.trim(),
      text: f.documentText,
    };
  }
  if (code === 'WF02' || code === 'WF03') {
    return {
      contractId: contract?.id,
      fileName: `${contract?.title || 'hop-dong'}.txt`,
      lines: contractLines(contract),
    };
  }
  if (code === 'WF04') {
    return {
      contractType: f.contractType,
      templateId: template?.id,
      partyA: { name: f.partyA.trim() },
      partyB: { name: f.partyB.trim() },
      startDate: f.startDate,
      endDate: f.endDate || undefined,
      scope: f.scopeText.trim(),
      contractValue: Number(f.contractValue) || 0,
      currency: 'VND',
      paymentTerms: f.paymentTerms.trim(),
      customNotes: f.customNotes.trim(),
    };
  }
  if (code === 'WF05') {
    return {
      contractId: contract?.id || undefined,
      contractType: contract?.type || f.contractType,
      content: contract?.content || f.summaryContent.trim(),
    };
  }
  if (code === 'WF06') {
    return {
      contractIdV1: f.compareMode === 'contracts' ? contractV1?.id : undefined,
      contractIdV2: f.compareMode === 'contracts' ? contractV2?.id : undefined,
      contentV1: f.compareMode === 'contracts' ? (contractV1?.content || '') : f.customV1,
      contentV2: f.compareMode === 'contracts' ? (contractV2?.content || '') : f.customV2,
    };
  }
  if (code === 'WF07') return { apiDocId: f.apiDocId };
  if (code === 'WF08') return { lawId: f.lawId };
  if (code === 'WF09') return { lawId: f.lawId, triggerMode: 'MANUAL_SCAN' };
  return {};
}

function guidedPayloadError() {
  const f = runnerForm.value;
  const code = runnerWf.value?.code;
  const selectedContract = runnerContracts.value.find((item) => item.id === f.contractId);
  if (['WF01'].includes(code) && (!f.fileName.trim() || !f.documentText.trim())) {
    return 'Nhập tên tệp và nội dung tài liệu trước khi chạy.';
  }
  if (['WF02', 'WF03'].includes(code) && (!selectedContract || !selectedContract.content?.trim())) {
    return 'Chọn hợp đồng có nội dung đã lưu trước khi chạy.';
  }
  if (code === 'WF04' && (!f.partyA.trim() || !f.partyB.trim() || !f.startDate || !f.scopeText.trim())) {
    return 'Nhập đầy đủ tên hai bên, ngày bắt đầu và phạm vi công việc.';
  }
  if (code === 'WF04' && !runnerTemplates.value.some((item) => item.status === 'APPROVED' && item.contractType === f.contractType)) {
    return 'Chưa có mẫu hợp đồng đã duyệt cho loại hợp đồng này. Hãy tạo/duyệt mẫu trong Studio trước.';
  }
  if (code === 'WF05' && !selectedContract?.content?.trim() && !f.summaryContent.trim()) {
    return 'Chọn hợp đồng có nội dung hoặc nhập nội dung cần tóm tắt.';
  }
  if (code === 'WF06') {
    const contentV1 = f.compareMode === 'contracts' ? runnerContracts.value.find((item) => item.id === f.contractIdV1)?.content : f.customV1;
    const contentV2 = f.compareMode === 'contracts' ? runnerContracts.value.find((item) => item.id === f.contractIdV2)?.content : f.customV2;
    if (!contentV1?.trim() || !contentV2?.trim()) return 'Chọn hai hợp đồng có nội dung hoặc nhập đủ nội dung V1 và V2.';
  }
  if (code === 'WF07' && !f.apiDocId) return 'Tìm và chọn một văn bản pháp luật trước khi chạy.';
  if (['WF08', 'WF09'].includes(code) && !f.lawId) return 'Chọn văn bản pháp luật trong kho trước khi chạy.';
  if (code === 'WF10' && !selectedContract) return 'Chọn hợp đồng cần kiểm tra tuân thủ.';
  if (code === 'WF11' && f.scope === 'single' && !selectedContract) return 'Chọn hợp đồng cần theo dõi.';
  if (code === 'WF14' && f.declarationId !== 'all' && !runnerDeclarations.value.some((item) => String(item.declarationCode || item.id) === String(f.declarationId))) {
    return 'Chọn tờ khai hợp lệ hoặc chọn tất cả tờ khai chưa nộp.';
  }
  if (['WF11', 'WF12', 'WF14'].includes(code) && f.sendEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.recipientEmail.trim())) {
    return 'Nhập địa chỉ email hợp lệ hoặc tắt tùy chọn gửi email.';
  }
  return '';
}

async function searchLegalDocuments() {
  const query = legalSearchQuery.value.trim();
  if (!query) {
    runError.value = 'Nhập tên hoặc số hiệu văn bản để tìm kiếm.';
    return;
  }
  legalSearchLoading.value = true;
  legalSearchResults.value = [];
  runnerForm.value.apiDocId = '';
  runError.value = '';
  try {
    const response = await apiRequest(`/api/legal-documents?q=${encodeURIComponent(query)}&per_page=5`, { timeoutMs: 65000 });
    if (!Array.isArray(response?.data)) throw new Error('Dữ liệu tìm kiếm văn bản không hợp lệ.');
    legalSearchResults.value = response.data;
  } catch (err) {
    runError.value = `Không tìm được văn bản: ${err.message}`;
  } finally {
    legalSearchLoading.value = false;
  }
}

async function openRunner(wf) {
  runnerWf.value = wf;
  runResult.value = null;
  runError.value = '';
  runnerContextError.value = '';
  showRawJson.value = false;
  legalSearchQuery.value = '';
  legalSearchResults.value = [];
  runnerForm.value = {
    fileName: '',
    documentText: '',
    contractId: '',
    contractType: 'SERVICE',
    templateId: '',
    partyA: '',
    partyB: '',
    contractValue: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: '',
    scopeText: '',
    paymentTerms: '',
    customNotes: '',
    summaryContent: '',
    compareMode: 'contracts',
    contractIdV1: '',
    contractIdV2: '',
    customV1: '',
    customV2: '',
    apiDocId: '',
    lawId: '',
    scope: 'all',
    source: 'manual_sync',
    declarationId: 'all',
    today: new Date().toISOString().slice(0, 10),
    sendEmail: false,
    recipientEmail: (() => { try { return localStorage.getItem('legalflow-alert-email-v1') || ''; } catch { return ''; } })(),
  };

  await loadRunnerContext(wf.code);
  runnerPayload.value = JSON.stringify(buildGuidedPayload(), null, 2);
}

function toggleRawJsonMode() {
  if (!showRawJson.value && isGuidedWorkflow.value) {
    runnerPayload.value = JSON.stringify(buildGuidedPayload(), null, 2);
  }
  showRawJson.value = !showRawJson.value;
}

async function executeSelectedWorkflow() {
  if (!runnerWf.value) return;
  runError.value = '';
  runResult.value = null;

  let parsed = {};
  if (isGuidedWorkflow.value && !showRawJson.value) {
    const validationMessage = guidedPayloadError();
    if (validationMessage) {
      runError.value = validationMessage;
      return;
    }
    parsed = buildGuidedPayload();
    runnerPayload.value = JSON.stringify(parsed, null, 2);
  } else {
    try {
      parsed = JSON.parse(runnerPayload.value || '{}');
    } catch {
      runError.value = 'JSON đầu vào không hợp lệ. Vui lòng kiểm tra lại cú pháp.';
      return;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    runError.value = 'Dữ liệu gửi đi phải là một đối tượng JSON, không phải mảng hoặc giá trị đơn.';
    return;
  }

  runningCode.value = runnerWf.value.code;
  try {
    const data = await executeWorkflow(runnerWf.value.code, parsed, 120000);
    runResult.value = data;
    await loadCatalog();
  } catch (err) {
    runError.value = err.message || 'Thực thi quy trình thất bại.';
    await loadCatalog();
  } finally {
    runningCode.value = '';
  }
}
</script>

<template>
  <div class="view-animate" style="display: grid; gap: 18px;">
    <!-- Top Control Panel -->
    <section class="panel">
      <div class="section-head">
        <div>
          <span class="eyebrow">VẬN HÀNH TỰ ĐỘNG & QUY TRÌNH</span>
          <h2 style="margin: 4px 0;">Giám sát & Thực thi 13 Luồng Nghiệp vụ n8n</h2>
          <p class="muted" style="margin: 0;">
            {{ catalog.note || 'Theo dõi trạng thái, các bước xử lý, kết quả gần nhất và kích hoạt an toàn qua Backend Gateway.' }}
          </p>
        </div>

        <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
          <StatusBadge :tone="catalog.aiEngine?.online ? 'success' : 'warning'">
            <Server :size="13" /> AI Tự huấn luyện: {{ catalog.aiEngine?.online ? 'Trực tuyến' : 'Chưa kết nối' }}
          </StatusBadge>
          <StatusBadge :tone="catalog.n8n?.online ? 'success' : 'neutral'">
            <Server :size="13" /> n8n Engine: {{ catalog.n8n?.online ? 'Trực tuyến' : 'Dự phòng (Chạy AI nội bộ)' }}
          </StatusBadge>
          <button class="button secondary" :disabled="loading" @click="loadCatalog">
            <RefreshCw :size="15" /> Làm mới
          </button>
        </div>
      </div>

      <!-- Tabs & Phase Filters -->
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 16px;">
        <div class="tabs" role="tablist" aria-label="Quản lý quy trình tự động">
          <button role="tab" :aria-selected="activeTab === 'hub'" :class="{ selected: activeTab === 'hub' }" @click="activeTab = 'hub'">
            <GitBranch :size="15" /> Danh mục 13 quy trình
          </button>
          <button role="tab" :aria-selected="activeTab === 'history'" :class="{ selected: activeTab === 'history' }" @click="activeTab = 'history'">
            <History :size="15" /> Lịch sử thực thi ({{ catalog.recentRuns?.length || 0 }})
          </button>
        </div>

        <div v-if="activeTab === 'hub'" style="display: flex; gap: 6px; flex-wrap: wrap;">
          <button
            v-for="p in [
              { id: 0, label: 'Tất cả giai đoạn' },
              { id: 1, label: '1. Tiếp nhận & Rủi ro' },
              { id: 2, label: '2. Soạn thảo & Phiên bản' },
              { id: 3, label: '3. Pháp luật & Tác động' },
              { id: 4, label: '4. Tuân thủ & Kê khai' },
            ]"
            :key="p.id"
            class="pill-choice"
            :class="{ selected: phaseFilter === p.id }"
            @click="phaseFilter = p.id"
          >
            {{ p.label }}
          </button>
        </div>
      </div>
    </section>

    <div v-if="loading && !catalog.workflows?.length" class="panel empty">Đang tải thông tin quy trình từ PostgreSQL & n8n...</div>
    <div v-else-if="errorMsg" class="panel form-error" role="alert">{{ errorMsg }}</div>

    <!-- TAB 1: WORKFLOW CARDS -->
    <section v-else-if="activeTab === 'hub'" class="workflow-hub-grid">
      <article v-for="wf in filteredWorkflows" :key="wf.code" class="panel wf-card">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px;">
          <div>
            <span class="eyebrow">{{ wf.code }} · GIAI ĐOẠN {{ wf.phase }}</span>
            <h3 style="margin: 2px 0 4px;">{{ wf.name }}</h3>
            <small>Phụ trách: {{ wf.owner }} · Webhook: <code>/webhook/{{ wf.webhookPath }}</code></small>
          </div>
          <StatusBadge
            v-if="wf.lastRun"
            :tone="wf.lastRun.status === 'SUCCESS' ? 'success' : wf.lastRun.status === 'FAILED' ? 'danger' : 'warning'"
          >
            {{ wf.lastRun.status === 'SUCCESS' ? 'Hoàn thành' : wf.lastRun.status === 'FAILED' ? 'Thất bại' : 'Đang chạy' }}
          </StatusBadge>
          <StatusBadge v-else tone="neutral">Chưa chạy</StatusBadge>
        </div>

        <p style="margin: 10px 0; font-size: 13px;">{{ wf.purpose }}</p>

        <div class="wf-steps-box">
          <small style="font-weight: 600; margin-bottom: 6px; display: block;">Các bước xử lý:</small>
          <ol style="margin: 0; padding-left: 18px; font-size: 12.5px; color: var(--color-text-muted);">
            <li v-for="st in wf.steps" :key="st">{{ st }}</li>
          </ol>
        </div>

        <div v-if="wf.lastRun" class="wf-last-run" :class="wf.lastRun.status.toLowerCase()">
          <div style="display: flex; justify-content: space-between; font-size: 12px;">
            <span>Lần chạy gần nhất: <b>{{ wf.lastRun.startedAt }}</b> ({{ wf.lastRun.executedBy }})</span>
            <span v-if="wf.lastRun.durationMs">{{ wf.lastRun.durationMs }}ms</span>
          </div>
          <div v-if="wf.lastRun.errorMessage" class="wf-err-msg">
            <AlertTriangle :size="13" /> {{ wf.lastRun.errorMessage }}
          </div>
        </div>

        <div style="display: flex; justify-content: space-between; gap: 8px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--color-border);">
          <button class="button secondary" @click="emit('navigate', wf.page)">
            Mở màn hình nghiệp vụ <ArrowUpRight :size="14" />
          </button>
          <button v-if="canEditFinance" class="button primary" @click="openRunner(wf)">
            <Play :size="14" /> Thực thi ngay
          </button>
        </div>
      </article>
    </section>

    <!-- TAB 2: EXECUTION HISTORY -->
    <section v-else class="panel">
      <h3>Lịch sử chạy quy trình gần đây (<code>workflow_runs</code>)</h3>
      <div v-if="!catalog.recentRuns?.length" class="empty">Chưa có lượt kích hoạt workflow nào được ghi nhận qua cổng hệ thống.</div>
      <div v-else class="table-wrap" style="margin-top: 12px;">
        <table>
          <thead>
            <tr>
              <th>MÃ LUỒNG</th>
              <th>THỜI ĐIỂM</th>
              <th>NGƯỜI CHẠY</th>
              <th>THỜI LƯỢNG</th>
              <th>TRẠNG THÁI</th>
              <th>CHI TIẾT / LỖI</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in catalog.recentRuns" :key="r.id">
              <td><code>{{ r.workflowCode }}</code></td>
              <td>{{ r.startedAt }}</td>
              <td>{{ r.executedBy }}</td>
              <td>{{ r.durationMs ? `${r.durationMs} ms` : '—' }}</td>
              <td>
                <StatusBadge :tone="r.status === 'SUCCESS' ? 'success' : r.status === 'FAILED' ? 'danger' : 'warning'">
                  {{ r.status }}
                </StatusBadge>
              </td>
              <td>
                <span v-if="r.errorMessage" style="color: var(--color-accent-rose); font-size: 12.5px;">{{ r.errorMessage }}</span>
                <details v-else>
                  <summary style="cursor: pointer; font-size: 12px;">Xem JSON kết quả</summary>
                  <pre class="version-pre">{{ JSON.stringify(r.outputSummary, null, 2) }}</pre>
                </details>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Execution Modal -->
    <Teleport to="body">
      <div v-if="runnerWf" class="modal-backdrop" @click.self="!runningCode && (runnerWf = null)">
      <section class="modal" role="dialog" aria-modal="true" style="max-width: 720px;">
        <div class="section-head">
          <div>
            <span class="eyebrow">{{ runnerWf.code }} · THỰC THI QUA BACKEND GATEWAY</span>
            <h2 style="margin: 2px 0;">{{ runnerWf.name }}</h2>
          </div>
          <button class="icon-button" :disabled="Boolean(runningCode)" @click="runnerWf = null"><X :size="18" /></button>
        </div>

        <div v-if="isGuidedWorkflow" style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:8px;flex-wrap:wrap;">
          <small class="muted">
            {{ runnerContextLoading ? 'Đang nạp dữ liệu cần thiết...' : 'Điền thông tin nghiệp vụ; hệ thống sẽ tạo dữ liệu gửi đi.' }}
          </small>
          <button type="button" class="text-button" style="font-size:12px;" @click="toggleRawJsonMode">
            <Code2 :size="14" /> {{ showRawJson ? 'Quay lại biểu mẫu' : 'Xem / sửa JSON nâng cao' }}
          </button>
        </div>

        <p v-if="showRawJson" class="muted" style="margin:8px 0 0;">
          Khi quay lại biểu mẫu, các thay đổi thực hiện trực tiếp trong JSON sẽ không được giữ.
        </p>

        <div v-if="isGuidedWorkflow && !showRawJson" class="sub-form" style="margin-top: 10px;">
          <div v-if="runnerContextError" class="form-error" role="alert">{{ runnerContextError }}</div>
          <p v-if="runnerContextLoading" class="empty">Đang tải dữ liệu từ PostgreSQL...</p>

          <template v-else-if="runnerWf.code === 'WF01'">
            <div class="form-grid">
              <label>
                <span>Tên tài liệu:</span>
                <input v-model="runnerForm.fileName" type="text" placeholder="VD: Hop-dong-dich-vu.pdf" />
              </label>
              <label>
                <span>Liên kết hợp đồng (không bắt buộc):</span>
                <select v-model="runnerForm.contractId">
                  <option value="">Không liên kết</option>
                  <option v-for="c in runnerContracts" :key="c.id" :value="c.id">{{ c.title }} — {{ c.partner }}</option>
                </select>
              </label>
            </div>
            <label>
              <span>Nội dung tài liệu đã trích xuất:</span>
              <textarea v-model="runnerForm.documentText" rows="7" placeholder="Dán nội dung văn bản cần tiếp nhận..."></textarea>
            </label>
          </template>

          <template v-else-if="['WF02', 'WF03'].includes(runnerWf.code)">
            <label>
              <span>Chọn hợp đồng cần {{ runnerWf.code === 'WF02' ? 'bóc tách điều khoản' : 'rà soát rủi ro' }}:</span>
              <select v-model="runnerForm.contractId">
                <option value="">-- Chọn hợp đồng --</option>
                <option v-for="c in runnerContracts" :key="c.id" :value="c.id">{{ c.title }} — {{ c.partner }}</option>
              </select>
            </label>
            <p class="muted" style="margin:4px 0 0;">{{ runnerContracts.find((c) => c.id === runnerForm.contractId)?.content ? 'Nội dung hợp đồng đã có; sẽ gửi theo từng dòng để giữ tọa độ dẫn chứng.' : 'Chọn hợp đồng đã có nội dung trong kho để tiếp tục.' }}</p>
          </template>

          <template v-else-if="runnerWf.code === 'WF04'">
            <div class="form-grid">
              <label>
                <span>Loại hợp đồng:</span>
                <select
                  v-model="runnerForm.contractType"
                  @change="runnerForm.templateId = runnerTemplates.find((item) => item.status === 'APPROVED' && item.contractType === $event.target.value)?.id || ''"
                >
                  <option v-if="!runnerTemplates.some((item) => item.status === 'APPROVED')" value="" disabled>Chưa có mẫu đã duyệt</option>
                  <option
                    v-for="type in [...new Set(runnerTemplates.filter((item) => item.status === 'APPROVED').map((item) => item.contractType))]"
                    :key="type"
                    :value="type"
                  >{{ type }}</option>
                </select>
              </label>
              <label>
                <span>Giá trị (VND):</span>
                <input v-model.number="runnerForm.contractValue" type="number" min="0" placeholder="0" />
              </label>
              <label>
                <span>Mẫu đã duyệt:</span>
                <select v-model="runnerForm.templateId">
                  <option v-if="!runnerTemplates.some((item) => item.status === 'APPROVED' && item.contractType === runnerForm.contractType)" value="" disabled>Chưa có mẫu cho loại này</option>
                  <option
                    v-for="template in runnerTemplates.filter((item) => item.status === 'APPROVED' && item.contractType === runnerForm.contractType)"
                    :key="template.id"
                    :value="template.id"
                  >{{ template.name }} — {{ template.id }}</option>
                </select>
              </label>
              <label>
                <span>Bên A:</span>
                <input v-model="runnerForm.partyA" type="text" placeholder="Tên tổ chức/cá nhân" />
              </label>
              <label>
                <span>Bên B:</span>
                <input v-model="runnerForm.partyB" type="text" placeholder="Tên tổ chức/cá nhân" />
              </label>
              <label>
                <span>Ngày bắt đầu:</span>
                <input v-model="runnerForm.startDate" type="date" />
              </label>
              <label>
                <span>Ngày kết thúc (không bắt buộc):</span>
                <input v-model="runnerForm.endDate" type="date" />
              </label>
            </div>
            <label>
              <span>Phạm vi công việc:</span>
              <textarea v-model="runnerForm.scopeText" rows="3" placeholder="Mô tả dịch vụ, sản phẩm hoặc phạm vi thỏa thuận..."></textarea>
            </label>
            <div class="form-grid">
              <label>
                <span>Điều khoản thanh toán (không bắt buộc):</span>
                <input v-model="runnerForm.paymentTerms" type="text" placeholder="VD: thanh toán theo nghiệm thu" />
              </label>
              <label>
                <span>Ghi chú thêm (không bắt buộc):</span>
                <input v-model="runnerForm.customNotes" type="text" placeholder="Điều khoản cần lưu ý" />
              </label>
            </div>
          </template>

          <template v-else-if="runnerWf.code === 'WF05'">
            <label>
              <span>Chọn hợp đồng có sẵn:</span>
              <select v-model="runnerForm.contractId">
                <option value="">Nhập nội dung thủ công bên dưới</option>
                <option v-for="c in runnerContracts" :key="c.id" :value="c.id">{{ c.title }} — {{ c.partner }}</option>
              </select>
            </label>
            <label v-if="!runnerForm.contractId">
              <span>Nội dung cần tóm tắt:</span>
              <textarea v-model="runnerForm.summaryContent" rows="6" placeholder="Dán nội dung hợp đồng cần tóm tắt..."></textarea>
            </label>
          </template>

          <template v-else-if="runnerWf.code === 'WF06'">
            <label>
              <span>Nguồn hai phiên bản:</span>
              <select v-model="runnerForm.compareMode">
                <option value="contracts">Chọn hai hợp đồng trong hệ thống</option>
                <option value="custom">Nhập nội dung hai phiên bản</option>
              </select>
            </label>
            <div v-if="runnerForm.compareMode === 'contracts'" class="form-grid">
              <label>
                <span>Phiên bản gốc (V1):</span>
                <select v-model="runnerForm.contractIdV1">
                  <option value="">-- Chọn hợp đồng --</option>
                  <option v-for="c in runnerContracts" :key="c.id" :value="c.id">{{ c.title }} — {{ c.partner }}</option>
                </select>
              </label>
              <label>
                <span>Phiên bản mới (V2):</span>
                <select v-model="runnerForm.contractIdV2">
                  <option value="">-- Chọn hợp đồng --</option>
                  <option v-for="c in runnerContracts" :key="c.id" :value="c.id">{{ c.title }} — {{ c.partner }}</option>
                </select>
              </label>
            </div>
            <div v-else class="form-grid">
              <label><span>Nội dung phiên bản gốc (V1):</span><textarea v-model="runnerForm.customV1" rows="6" placeholder="Dán nội dung phiên bản gốc..."></textarea></label>
              <label><span>Nội dung phiên bản mới (V2):</span><textarea v-model="runnerForm.customV2" rows="6" placeholder="Dán nội dung phiên bản mới..."></textarea></label>
            </div>
          </template>

          <template v-else-if="runnerWf.code === 'WF07'">
            <p class="muted" style="margin:0;">Tìm văn bản trên nguồn pháp luật, sau đó chọn kết quả cần nhập vào kho.</p>
            <div class="form-grid">
              <label>
                <span>Từ khóa / số hiệu văn bản:</span>
                <input v-model="legalSearchQuery" type="search" placeholder="VD: Luật Doanh nghiệp 2020" @keyup.enter="searchLegalDocuments" />
              </label>
              <div style="display:flex;align-items:flex-end;">
                <button type="button" class="button secondary" :disabled="legalSearchLoading" @click="searchLegalDocuments">
                  <RefreshCw :size="14" /> {{ legalSearchLoading ? 'Đang tìm...' : 'Tìm văn bản' }}
                </button>
              </div>
            </div>
            <label v-if="legalSearchResults.length">
              <span>Chọn văn bản:</span>
              <select v-model="runnerForm.apiDocId">
                <option value="">-- Chọn kết quả tìm kiếm --</option>
                <option v-for="doc in legalSearchResults" :key="doc.apiId || doc.id" :value="doc.apiId || doc.id">
                  {{ doc.code || 'Chưa có số hiệu' }} — {{ doc.title || doc.name }}{{ doc.isStored ? ' (đã có trong kho)' : '' }}
                </option>
              </select>
            </label>
            <p v-if="runnerForm.apiDocId && legalSearchResults.find((doc) => String(doc.apiId || doc.id) === String(runnerForm.apiDocId))?.isStored" class="muted" style="margin:0;">
              Văn bản đã tồn tại trong kho; workflow sẽ trả thông báo đã lưu thay vì tạo bản trùng.
            </p>
          </template>

          <template v-else-if="['WF08', 'WF09'].includes(runnerWf.code)">
            <label>
              <span>Chọn văn bản pháp luật trong kho:</span>
              <select v-model="runnerForm.lawId">
                <option value="">-- Chọn văn bản --</option>
                <option v-for="law in runnerLaws" :key="law.id" :value="law.id">{{ law.code }} — {{ law.title }}</option>
              </select>
            </label>
            <p class="muted" style="margin:4px 0 0;">
              {{ runnerWf.code === 'WF08' ? 'WF08 tạo/cập nhật bản tóm tắt AI cho văn bản đã chọn.' : 'WF09 đối chiếu văn bản đã chọn với các hợp đồng trong hệ thống.' }}
            </p>
          </template>

          <template v-else-if="runnerWf.code === 'WF10'">
            <label>
              <span>Chọn hợp đồng kiểm tra tuân thủ:</span>
              <select v-model="runnerForm.contractId">
                <option value="">-- Chọn hợp đồng --</option>
                <option v-for="c in runnerContracts" :key="c.id" :value="c.id">{{ c.title }} — {{ c.partner }}</option>
              </select>
            </label>
          </template>

          <template v-else-if="runnerWf.code === 'WF11'">
            <div class="form-grid">
              <label>
                <span>Phạm vi theo dõi:</span>
                <select v-model="runnerForm.scope">
                  <option value="all">Tất cả hợp đồng ({{ runnerContracts.length }})</option>
                  <option value="single">Một hợp đồng cụ thể</option>
                </select>
              </label>
              <label><span>Ngày mốc tham chiếu:</span><input v-model="runnerForm.today" type="date" /></label>
            </div>
            <label v-if="runnerForm.scope === 'single'">
              <span>Hợp đồng:</span>
              <select v-model="runnerForm.contractId">
                <option value="">-- Chọn hợp đồng --</option>
                <option v-for="c in runnerContracts" :key="c.id" :value="c.id">{{ c.title }} — {{ c.partner }}</option>
              </select>
            </label>
            <label><span>Email nhận nhắc hạn (không bắt buộc):</span><input v-model="runnerForm.recipientEmail" type="email" placeholder="phapche@congty.vn" /></label>
          </template>

          <template v-else-if="runnerWf.code === 'WF12'">
            <div class="form-grid">
              <label>
                <span>Nội dung cần tổng hợp:</span>
                <select v-model="runnerForm.source">
                  <option value="manual_sync">Toàn bộ nguồn (WF09/10/11/14)</option>
                  <option value="deadline_reminder">Thời hạn & gia hạn (WF11)</option>
                  <option value="compliance">Tuân thủ (WF10)</option>
                  <option value="law_change">Biến động pháp luật (WF09)</option>
                </select>
              </label>
              <label><span>Ngày tổng hợp:</span><input v-model="runnerForm.today" type="date" /></label>
            </div>
            <label class="runner-checkbox"><input v-model="runnerForm.sendEmail" type="checkbox" /><span>Gửi email cảnh báo qua SMTP</span></label>
            <label v-if="runnerForm.sendEmail"><span>Email người nhận:</span><input v-model="runnerForm.recipientEmail" type="email" placeholder="nguoinhan@congty.vn" /></label>
          </template>

          <template v-else-if="runnerWf.code === 'WF14'">
            <div class="form-grid">
              <label>
                <span>Tờ khai cần kiểm tra:</span>
                <select v-model="runnerForm.declarationId">
                  <option value="all">Tất cả tờ khai chưa nộp ({{ runnerDeclarations.filter((d) => d.status === 'pending' || d.status === 'ready').length }})</option>
                  <option v-for="d in runnerDeclarations" :key="d.declarationCode || d.id" :value="d.declarationCode || d.id">{{ d.declarationCode || d.id }} — {{ d.title }}</option>
                </select>
              </label>
              <label><span>Ngày kiểm tra:</span><input v-model="runnerForm.today" type="date" /></label>
            </div>
            <label class="runner-checkbox"><input v-model="runnerForm.sendEmail" type="checkbox" /><span>Gửi email nhắc hạn kê khai qua WF12</span></label>
            <label v-if="runnerForm.sendEmail"><span>Email người nhận:</span><input v-model="runnerForm.recipientEmail" type="email" placeholder="ketoan@congty.vn" /></label>
          </template>
        </div>

        <label v-else-if="showRawJson" style="display: block; margin-top: 10px;">
          <span>Payload JSON gửi tới <code>/api/workflows/{{ runnerWf.code }}/execute</code></span>
          <textarea v-model="runnerPayload" rows="8" style="width: 100%; font-family: monospace; margin-top: 6px;"></textarea>
        </label>

        <div v-if="runError" class="form-error" role="alert" style="margin-top: 12px;">
          <XCircle :size="15" /> {{ runError }}
        </div>
        <div v-if="runResult" class="form-success" role="status" style="margin-top: 12px;">
          <CheckCircle2 :size="15" /> Thực thi thành công!
          <pre class="version-pre" style="margin-top: 8px; max-height: 240px;">{{ JSON.stringify(runResult, null, 2) }}</pre>
        </div>

        <div class="form-actions" style="margin-top: 16px;">
          <button type="button" class="button secondary" :disabled="Boolean(runningCode)" @click="runnerWf = null">Đóng</button>
          <button type="button" class="button primary" :disabled="Boolean(runningCode) || runnerContextLoading || (Boolean(runnerContextError) && !showRawJson)" @click="executeSelectedWorkflow">
            <Play :size="15" /> {{ runningCode ? 'Đang thực thi...' : `Chạy ${runnerWf.code}` }}
          </button>
        </div>
      </section>
      </div>
    </Teleport>
  </div>
</template>
