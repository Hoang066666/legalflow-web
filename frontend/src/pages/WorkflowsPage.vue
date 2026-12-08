<script setup>
import { ref, computed, onMounted } from 'vue';
import {
  GitBranch, Play, RefreshCw, ArrowUpRight, CheckCircle2, XCircle,
  Clock3, AlertTriangle, Server, History, X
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

function openRunner(wf) {
  runnerWf.value = wf;
  runnerPayload.value = JSON.stringify(SAMPLE_PAYLOADS[wf.code] || {}, null, 2);
  runResult.value = null;
  runError.value = '';
}

async function executeSelectedWorkflow() {
  if (!runnerWf.value) return;
  runError.value = '';
  runResult.value = null;

  let parsed = {};
  try {
    parsed = JSON.parse(runnerPayload.value || '{}');
  } catch {
    runError.value = 'JSON đầu vào không hợp lệ. Vui lòng kiểm tra lại cú pháp.';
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

        <label style="display: block; margin-top: 10px;">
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
