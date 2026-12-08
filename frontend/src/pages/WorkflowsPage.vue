<script setup>
import { ref, computed, onMounted } from 'vue';
import {
  GitBranch, Play, RefreshCw, ArrowUpRight, CheckCircle2, XCircle,
  Clock3, AlertTriangle, Server, History, X, Code2
} from 'lucide-vue-next';
import StatusBadge from '../components/StatusBadge.vue';
import Flow2RunnerForm from '../components/Flow2RunnerForm.vue';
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
const runnerContextLoading = ref(false);

const flow4Form = ref({
  contractId: '',
  scope: 'all',
  source: 'manual_sync',
  declarationId: 'all',
  today: new Date().toISOString().slice(0, 10),
  sendEmail: false,
  recipientEmail: '',
});

const isFlow4Workflow = computed(() =>
  ['WF10', 'WF11', 'WF12', 'WF14'].includes(runnerWf.value?.code || ''),
);

const SAMPLE_PAYLOADS = {
  WF01: { fileName: 'hop-dong-mau.txt', text: 'HỢP ĐỒNG DỊCH VỤ\n\nĐiều 1: Phạm vi công việc\nCung cấp phần mềm quản trị.\n\nĐiều 2: Thanh toán 100.000.000 VNĐ.' },
  WF02: {
    fileName: 'hop-dong-mau.txt',
    lines: [
      { number: 1, text: 'HỢP ĐỒNG DỊCH VỤ' },
      { number: 2, text: 'Điều 1. Phạm vi công việc: Cung cấp phần mềm.' },
      { number: 3, text: 'Điều 2. Phạt vi phạm 8% giá trị hợp đồng.' },
    ],
  },
  WF03: {
    contractId: 'demo-1',
    clauses: [
      { clauseId: '1', title: 'Thanh toán', text: 'Thanh toán 144.000.000 VNĐ trước ngày 08/11/2026.' },
      { clauseId: '2', title: 'Phạt vi phạm', text: 'Mức phạt chậm bàn giao là 10% tổng giá trị hợp đồng.' },
    ],
  },
  WF04: {
    contractType: 'SERVICE',
    templateId: 'TPL-SERVICE-01',
    partyA: { name: 'Công ty Cổ phần Công nghệ LegalFlow' },
    partyB: { name: 'Công ty TNHH Giải pháp Số' },
    startDate: '2026-11-15',
    endDate: '2027-01-30',
    scope: 'Thiết kế hệ thống quản trị hợp đồng.',
    contractValue: 150000000,
    currency: 'VND',
  },
  WF05: {
    contractId: 'demo-1',
    contractType: 'SERVICE',
  },
  WF06: {
    contentV1: 'HỢP ĐỒNG V1\nĐiều 1: Giá trị 100.000.000 VNĐ.\nĐiều 2: Phạt vi phạm 5%.',
    contentV2: 'HỢP ĐỒNG V2\nĐiều 1: Giá trị 135.000.000 VNĐ.\nĐiều 2: Phạt vi phạm 12%.',
  },
  WF07: { apiDocId: 'sample-doc-id' },
  WF08: { lawId: 'sample-law-id' },
  WF09: { lawId: 'sample-law-id' },
  WF10: { contractId: 'demo-1' },
  WF11: { contracts: [] },
  WF12: { source: 'manual_sync', sendEmail: false },
  WF14: { declarations: [] },
};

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

onMounted(loadCatalog);

const filteredWorkflows = computed(() =>
  (catalog.value.workflows || []).filter((w) => !phaseFilter.value || w.phase === phaseFilter.value),
);

async function loadRunnerContext() {
  runnerContextLoading.value = true;
  try {
    const [cts, decls] = await Promise.all([
      apiRequest('/api/contracts').catch(() => []),
      apiRequest('/api/declarations').catch(() => []),
    ]);
    runnerContracts.value = Array.isArray(cts) ? cts : [];
    runnerDeclarations.value = Array.isArray(decls) ? decls : [];
    if (!flow4Form.value.contractId && runnerContracts.value.length > 0) {
      flow4Form.value.contractId = runnerContracts.value[0].id;
    }
  } finally {
    runnerContextLoading.value = false;
  }
}

function buildFlow4Payload() {
  const code = runnerWf.value?.code;
  const f = flow4Form.value;
  if (code === 'WF10') {
    const c = runnerContracts.value.find((x) => x.id === f.contractId);
    return c
      ? { contractId: c.id, title: c.title, partner: c.partner, type: c.type, stage: c.stage, start: c.start, end: c.end, content: c.content || '' }
      : { contractId: f.contractId || 'demo-1' };
  }
  if (code === 'WF11') {
    const targetContracts = f.scope === 'single' && f.contractId
      ? runnerContracts.value.filter((x) => x.id === f.contractId)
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
      ? runnerDeclarations.value.filter((d) => String(d.declarationCode || d.id) === String(f.declarationId))
      : runnerDeclarations.value.filter((d) => d.status === 'pending' || d.status === 'ready');
    return {
      today: f.today,
      declarationId: f.declarationId !== 'all' ? f.declarationId : null,
      declarations: targetDecs,
      recipientEmail: f.recipientEmail.trim() || undefined,
      sendEmail: Boolean(f.sendEmail),
    };
  }
  return SAMPLE_PAYLOADS[code] || {};
}

async function openRunner(wf) {
  runnerWf.value = wf;
  runResult.value = null;
  runError.value = '';
  showRawJson.value = !['WF10', 'WF11', 'WF12', 'WF14'].includes(wf.code);
  flow4Form.value = {
    contractId: runnerContracts.value[0]?.id || '',
    scope: 'all',
    source: 'manual_sync',
    declarationId: 'all',
    today: new Date().toISOString().slice(0, 10),
    sendEmail: false,
    recipientEmail: (() => { try { return localStorage.getItem('legalflow-alert-email-v1') || ''; } catch { return ''; } })(),
  };

  if (['WF10', 'WF11', 'WF12', 'WF14'].includes(wf.code)) {
    await loadRunnerContext();
    runnerPayload.value = JSON.stringify(buildFlow4Payload(), null, 2);
  } else {
    runnerPayload.value = JSON.stringify(SAMPLE_PAYLOADS[wf.code] || {}, null, 2);
  }
}

function toggleRawJsonMode() {
  if (!showRawJson.value && isFlow4Workflow.value) {
    runnerPayload.value = JSON.stringify(buildFlow4Payload(), null, 2);
  }
  showRawJson.value = !showRawJson.value;
}

async function executeSelectedWorkflow() {
  if (!runnerWf.value) return;
  runError.value = '';
  runResult.value = null;

  let parsed = {};
  if (isFlow4Workflow.value && !showRawJson.value) {
    parsed = buildFlow4Payload();
    runnerPayload.value = JSON.stringify(parsed, null, 2);
  } else {
    try {
      parsed = JSON.parse(runnerPayload.value || '{}');
    } catch {
      runError.value = 'JSON đầu vào không hợp lệ. Vui lòng kiểm tra lại cú pháp.';
      return;
    }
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
          <span class="eyebrow">TRUNG TÂM QUY TRÌNH NGHIỆP VỤ (PORTAL WORKFLOW)</span>
          <h2 style="margin: 4px 0;">Giám sát & Thực thi 13 Luồng Nghiệp vụ n8n</h2>
          <p class="muted" style="margin: 0;">
            {{ catalog.note || 'Theo dõi trạng thái, các bước xử lý, kết quả gần nhất và kích hoạt an toàn qua Backend Gateway.' }}
          </p>
        </div>

        <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
          <StatusBadge :tone="catalog.n8n?.online ? 'success' : 'danger'">
            <Server :size="13" /> n8n Engine: {{ catalog.n8n?.online ? 'Trực tuyến' : 'Chưa kết nối' }}
          </StatusBadge>
          <button class="button secondary" :disabled="loading" @click="loadCatalog">
            <RefreshCw :size="15" /> Làm mới
          </button>
        </div>
      </div>

      <!-- Tabs & Phase Filters -->
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 16px;">
        <div class="tabs">
          <button :class="{ selected: activeTab === 'hub' }" @click="activeTab = 'hub'">
            <GitBranch :size="15" /> Danh mục 13 quy trình
          </button>
          <button :class="{ selected: activeTab === 'history' }" @click="activeTab = 'history'">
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
    <div v-if="runnerWf" class="modal-backdrop" @click.self="!runningCode && (runnerWf = null)">
      <section class="modal" role="dialog" aria-modal="true" style="max-width: 720px;">
        <div class="section-head">
          <div>
            <span class="eyebrow">{{ runnerWf.code }} · THỰC THI QUA BACKEND GATEWAY</span>
            <h2 style="margin: 2px 0;">{{ runnerWf.name }}</h2>
          </div>
          <button class="icon-button" :disabled="Boolean(runningCode)" @click="runnerWf = null"><X :size="18" /></button>
        </div>

        <div v-if="isFlow4Workflow" style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;">
          <small class="muted">
            {{ runnerContextLoading ? 'Đang nạp dữ liệu thật từ PostgreSQL...' : 'Chọn tham số nghiệp vụ trực quan từ PostgreSQL' }}
          </small>
          <button type="button" class="text-button" style="font-size:12px;" @click="toggleRawJsonMode">
            <Code2 :size="14" /> {{ showRawJson ? 'Quay lại Biểu mẫu thân thiện' : 'Xem / sửa JSON nâng cao' }}
          </button>
        </div>

        <!-- Guided Form cho Luồng 4 (WF10, WF11, WF12, WF14) -->
        <div v-if="isFlow4Workflow && !showRawJson" class="sub-form" style="margin-top: 10px;">
          <template v-if="runnerWf.code === 'WF10'">
            <label>
              <span>Chọn hợp đồng kiểm tra tuân thủ:</span>
              <select v-model="flow4Form.contractId">
                <option v-if="!runnerContracts.length" value="">Chưa có hợp đồng trong PostgreSQL</option>
                <option v-for="c in runnerContracts" :key="c.id" :value="c.id">
                  {{ c.title }} ({{ c.partner }})
                </option>
              </select>
            </label>
          </template>

          <template v-else-if="runnerWf.code === 'WF11'">
            <div class="form-grid">
              <label>
                <span>Phạm vi trích xuất mốc hạn:</span>
                <select v-model="flow4Form.scope">
                  <option value="all">Tất cả hợp đồng ({{ runnerContracts.length }})</option>
                  <option value="single">Chỉ một hợp đồng cụ thể</option>
                </select>
              </label>
              <label>
                <span>Ngày mốc tham chiếu:</span>
                <input v-model="flow4Form.today" type="date" />
              </label>
            </div>
            <label v-if="flow4Form.scope === 'single'">
              <span>Chọn hợp đồng cần bóc tách:</span>
              <select v-model="flow4Form.contractId">
                <option v-for="c in runnerContracts" :key="c.id" :value="c.id">
                  {{ c.title }} ({{ c.partner }})
                </option>
              </select>
            </label>
            <label>
              <span>Email nhận nhắc hạn (tuỳ chọn):</span>
              <input v-model="flow4Form.recipientEmail" type="email" placeholder="vd: phapche@congty.vn" />
            </label>
          </template>

          <template v-else-if="runnerWf.code === 'WF12'">
            <div class="form-grid">
              <label>
                <span>Nguồn tổng hợp cảnh báo:</span>
                <select v-model="flow4Form.source">
                  <option value="manual_sync">Tổng hợp toàn bộ Luồng (WF09/10/11/14)</option>
                  <option value="deadline_reminder">Nhắc hạn & gia hạn (WF11)</option>
                  <option value="compliance">Rà soát tuân thủ (WF10)</option>
                  <option value="law_change">Biến động pháp luật (WF09)</option>
                </select>
              </label>
              <label>
                <span>Ngày tổng hợp báo cáo:</span>
                <input v-model="flow4Form.today" type="date" />
              </label>
            </div>
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
              <input type="checkbox" v-model="flow4Form.sendEmail" style="width:auto;" />
              <span>Gửi Email cảnh báo khẩn qua SMTP n8n</span>
            </label>
            <label v-if="flow4Form.sendEmail">
              <span>Email người nhận cảnh báo:</span>
              <input v-model="flow4Form.recipientEmail" type="email" placeholder="vd: giamdoc@congty.vn" />
            </label>
          </template>

          <template v-else-if="runnerWf.code === 'WF14'">
            <div class="form-grid">
              <label>
                <span>Tờ khai cần kiểm tra trước khi nộp:</span>
                <select v-model="flow4Form.declarationId">
                  <option value="all">Tất cả tờ khai chưa nộp ({{ runnerDeclarations.filter(d => d.status === 'pending' || d.status === 'ready').length }})</option>
                  <option v-for="d in runnerDeclarations" :key="d.declarationCode || d.id" :value="d.declarationCode || d.id">
                    {{ d.declarationCode }} — {{ d.title }}
                  </option>
                </select>
              </label>
              <label>
                <span>Ngày kiểm tra:</span>
                <input v-model="flow4Form.today" type="date" />
              </label>
            </div>
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
              <input type="checkbox" v-model="flow4Form.sendEmail" style="width:auto;" />
              <span>Gửi Email nhắc hạn kê khai (đẩy qua WF12)</span>
            </label>
            <label v-if="flow4Form.sendEmail">
              <span>Email kế toán nhận nhắc hạn:</span>
              <input v-model="flow4Form.recipientEmail" type="email" placeholder="vd: ketoan@congty.vn" />
            </label>
          </template>
        </div>

        <label v-else style="display: block; margin-top: 10px;">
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
          <button type="button" class="button primary" :disabled="Boolean(runningCode)" @click="executeSelectedWorkflow">
            <Play :size="15" /> {{ runningCode ? 'Đang gọi n8n...' : `Chạy ${runnerWf.code}` }}
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
