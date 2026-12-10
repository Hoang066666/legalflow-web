<script setup>
import { computed, ref } from 'vue';
import { AlertCircle, CheckCircle2, Circle, LoaderCircle } from 'lucide-vue-next';
import { parseDocument } from '../utils/documentParser.js';
import { apiRequest, executeWorkflow, canEditLegal } from '../utils/apiClient.js';

const props = defineProps({
  contracts: { type: Array, default: () => [] },
});

const emit = defineEmits(['contract-saved', 'open-workspace']);

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['TXT', 'DOCX', 'PDF'];
const CONTRACT_TYPES = ['Dịch vụ', 'Thương mại', 'Dân sự', 'Lao động'];

const selectedFile = ref(null);
const fileInput = ref(null);
const errorMessage = ref('');
const readError = ref('');
const documentText = ref('');
const isReading = ref(false);
const hasRead = ref(false);

const saveMode = ref('new'); // 'new' | 'link'
const targetLinkId = ref('');
const contractTitle = ref('');
const contractPartner = ref('');
const contractType = ref('Dịch vụ');
const contractId = ref('');
const savedContractId = ref('');
const openedContract = ref(null);
const contractError = ref('');
const workflowNotice = ref('');
const workflowError = ref('');
const pendingAction = ref('');
const workflowStatus = ref({ WF01: 'idle', WF02: 'idle' });

const isSupportedFile = computed(() => {
  const ext = extension(selectedFile.value?.name ?? '');
  return ALLOWED_EXTENSIONS.includes(ext);
});
const isBusy = computed(() => Boolean(pendingAction.value));

const numberedLines = computed(() => (hasRead.value ? splitLines(documentText.value) : []));
const openedLines = computed(() => (openedContract.value ? splitLines(openedContract.value.content) : []));
const intakeSteps = computed(() => {
  const isSaved = Boolean(savedContractId.value);
  return [
    { id: 'file', title: 'Chọn tài liệu', complete: Boolean(selectedFile.value), busy: false, failed: false },
    { id: 'read', title: 'Đọc nội dung', complete: hasRead.value, busy: isReading.value, failed: Boolean(readError.value) },
    { id: 'save', title: 'Lưu & liên kết hợp đồng', complete: isSaved, busy: pendingAction.value === 'save', failed: Boolean(contractError.value) },
    { id: 'wf01', title: 'Tiếp nhận WF01', complete: workflowStatus.value.WF01 === 'success', busy: pendingAction.value === 'wf01', failed: workflowStatus.value.WF01 === 'failed' },
    { id: 'wf02', title: 'Bóc tách WF02', complete: workflowStatus.value.WF02 === 'success', busy: pendingAction.value === 'wf02', failed: workflowStatus.value.WF02 === 'failed' },
  ];
});
const intakeCompletedCount = computed(() => intakeSteps.value.filter((step) => step.complete).length);
const nextIntakeStep = computed(() => intakeSteps.value.find((step) => !step.complete) || null);

function splitLines(text) {
  return String(text || '').split(/\r\n|\n|\r/);
}

function formatNumberedLines(lines) {
  return lines.map((text, index) => `${index + 1} | ${text}`).join('\n');
}

function extension(name) {
  const dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toUpperCase() : '';
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

function resetReading() {
  documentText.value = '';
  readError.value = '';
  hasRead.value = false;
  savedContractId.value = '';
  workflowNotice.value = '';
  workflowError.value = '';
  workflowStatus.value = { WF01: 'idle', WF02: 'idle' };
}

function selectFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  resetReading();
  selectedFile.value = null;
  errorMessage.value = '';
  contractError.value = '';

  if (!ALLOWED_EXTENSIONS.includes(extension(file.name))) {
    errorMessage.value = 'Định dạng không được hỗ trợ. Vui lòng chọn file TXT, DOCX hoặc PDF.';
  } else if (file.size === 0) {
    errorMessage.value = 'File đang rỗng. Hãy chọn file có nội dung.';
  } else if (file.size > MAX_FILE_SIZE) {
    errorMessage.value = 'File vượt giới hạn 10 MiB.';
  }

  if (errorMessage.value) {
    event.target.value = '';
    return;
  }

  selectedFile.value = file;
  contractTitle.value = file.name.slice(0, file.name.lastIndexOf('.')).slice(0, 255);
  contractPartner.value = '';
  contractType.value = 'Dịch vụ';
  if (!targetLinkId.value && props.contracts.length) {
    targetLinkId.value = props.contracts[0].id;
  }
}

function clearFile() {
  resetReading();
  selectedFile.value = null;
  errorMessage.value = '';
  contractError.value = '';
  if (fileInput.value) fileInput.value.value = '';
}

async function readDocument() {
  const file = selectedFile.value;
  if (!file || !isSupportedFile.value || isReading.value || isBusy.value) return;

  resetReading();
  isReading.value = true;

  try {
    const text = await parseDocument(file);
    if (!text || !text.trim()) {
      readError.value = 'File rỗng hoặc không trích xuất được nội dung văn bản.';
      return;
    }
    documentText.value = text;
    hasRead.value = true;
  } catch (error) {
    readError.value = error.message || 'Không đọc được file. Hãy kiểm tra định dạng và chọn lại.';
  } finally {
    isReading.value = false;
  }
}

async function saveContractAndDocument() {
  if (isBusy.value || !hasRead.value || !selectedFile.value) return;
  if (!canEditLegal.value) {
    contractError.value = 'Vai trò hiện tại chỉ được xem, không thể lưu tài liệu mới.';
    return;
  }

  pendingAction.value = 'save';
  contractError.value = '';
  workflowNotice.value = '';

  try {
    let finalContractId = targetLinkId.value;
    let savedContractObj = null;

    if (saveMode.value === 'new') {
      savedContractObj = await apiRequest('/api/contracts', {
        method: 'POST',
        body: {
          title: contractTitle.value.trim(),
          partner: contractPartner.value.trim(),
          type: contractType.value,
          content: documentText.value,
          changeNote: `Tiếp nhận từ tệp ${selectedFile.value.name}`,
        },
      });
      finalContractId = savedContractObj.id;
    }

    if (!finalContractId) {
      throw new Error('Chưa xác định hợp đồng đích để liên kết tài liệu.');
    }

    await apiRequest(`/api/contracts/${encodeURIComponent(finalContractId)}/documents`, {
      method: 'POST',
      body: {
        fileName: selectedFile.value.name,
        fileExt: extension(selectedFile.value.name),
        mimeType: selectedFile.value.type || 'application/octet-stream',
        fileSize: selectedFile.value.size,
        lineCount: numberedLines.value.length,
        extractedText: documentText.value,
      },
    });

    savedContractId.value = finalContractId;
    contractId.value = finalContractId;
    emit('contract-saved', savedContractObj || { id: finalContractId, title: selectedFile.value.name });
  } catch (error) {
    contractError.value = error.message;
  } finally {
    pendingAction.value = '';
  }
}

async function runWF01() {
  if (!hasRead.value || !selectedFile.value) return;
  pendingAction.value = 'wf01';
  workflowNotice.value = '';
  workflowError.value = '';
  workflowStatus.value.WF01 = 'idle';
  try {
    const res = await executeWorkflow('WF01', {
      contractId: savedContractId.value || undefined,
      fileName: selectedFile.value.name,
      text: documentText.value,
    });
    if (res?.ok === false) throw new Error(res.message || 'WF01 thất bại.');
    workflowStatus.value.WF01 = 'success';
    workflowNotice.value = `WF01 tiếp nhận thành công: ${res?.lineCount || numberedLines.value.length} dòng (${res?.byteCount || 0} bytes).`;
  } catch (err) {
    workflowStatus.value.WF01 = 'failed';
    workflowError.value = `Lỗi chạy WF01 trên n8n: ${err.message}`;
  } finally {
    pendingAction.value = '';
  }
}

async function runWF02Clauses() {
  if (!hasRead.value || !selectedFile.value) return;
  pendingAction.value = 'wf02';
  workflowNotice.value = '';
  workflowError.value = '';
  workflowStatus.value.WF02 = 'idle';
  try {
    const lines = numberedLines.value.map((text, idx) => ({ number: idx + 1, text }));
    const res = await executeWorkflow('WF02', {
      contractId: savedContractId.value || undefined,
      fileName: selectedFile.value.name,
      lines,
    });
    if (res?.ok === false) throw new Error(res.message || 'WF02 thất bại.');
    const count = res?.clauseCount ?? (res?.clauses?.length || 0);
    if (savedContractId.value && Array.isArray(res?.clauses) && res.clauses.length && !res.persistedToDb) {
      await apiRequest(`/api/contracts/${encodeURIComponent(savedContractId.value)}/clauses`, {
        method: 'POST',
        body: { replaceAll: true, clauses: res.clauses },
      });
    }
    workflowStatus.value.WF02 = 'success';
    workflowNotice.value = `WF02 đã trích xuất ${count} điều khoản${savedContractId.value ? ' và lưu vào PostgreSQL.' : '.'}`;
  } catch (err) {
    workflowStatus.value.WF02 = 'failed';
    workflowError.value = `Lỗi chạy WF02 trên n8n: ${err.message}`;
  } finally {
    pendingAction.value = '';
  }
}

async function openContract() {
  const id = contractId.value.trim();
  if (isBusy.value || !id) return;

  pendingAction.value = 'open';
  contractError.value = '';
  openedContract.value = null;

  try {
    const data = await apiRequest(`/api/contracts/${encodeURIComponent(id)}`);
    if (!data?.id || typeof data.content !== 'string') {
      throw new Error('API không trả nội dung hợp đồng hợp lệ.');
    }
    openedContract.value = data;
  } catch (error) {
    contractError.value = error.message;
  } finally {
    pendingAction.value = '';
  }
}
</script>

<template>
  <section class="panel upload-step" aria-labelledby="upload-title">
    <span class="eyebrow">WF01 – WF02 · TIẾP NHẬN TÀI LIỆU & TRÍCH XUẤT ĐIỀU KHOẢN</span>
    <h2 id="upload-title">Tiếp nhận tài liệu hợp đồng (TXT, DOCX, PDF)</h2>
    <p class="muted">
      Kiểm tra định dạng và dung lượng tệp, trích xuất nội dung văn bản đánh số dòng, lưu vào PostgreSQL (<code>contracts</code> &amp; <code>contract_documents</code>) và chạy WF01/WF02.
    </p>

    <section class="intake-progress" aria-label="Tiến độ tiếp nhận tài liệu">
      <div class="intake-progress-heading">
        <div>
          <span class="eyebrow">LUỒNG TIẾP NHẬN</span>
          <h3>{{ intakeCompletedCount }}/5 bước hoàn tất</h3>
        </div>
        <p v-if="nextIntakeStep" class="muted">
          {{ nextIntakeStep.failed ? 'Cần thử lại: ' : 'Bước tiếp theo: ' }}<b>{{ nextIntakeStep.title }}</b>
        </p>
        <p v-else class="intake-complete-note">Đã chạy xong các bước tiếp nhận</p>
      </div>
      <ol class="intake-progress-steps">
        <li
          v-for="(step, index) in intakeSteps"
          :key="step.id"
          class="intake-progress-step"
          :class="{ complete: step.complete, current: nextIntakeStep?.id === step.id, failed: step.failed }"
        >
          <span class="intake-step-icon">
            <LoaderCircle v-if="step.busy" :size="17" class="intake-spin" />
            <AlertCircle v-else-if="step.failed" :size="17" />
            <CheckCircle2 v-else-if="step.complete" :size="17" />
            <Circle v-else :size="17" />
          </span>
          <span class="intake-step-index">0{{ index + 1 }}</span>
          <b>{{ step.title }}</b>
        </li>
      </ol>
    </section>

    <label for="contract-document">File hợp đồng</label>
    <input
      id="contract-document"
      ref="fileInput"
      type="file"
      accept=".txt,.docx,.pdf"
      :disabled="isReading || isBusy"
      :aria-invalid="Boolean(errorMessage)"
      @change="selectFile"
    >
    <p id="upload-help" class="upload-help">
      Dung lượng tối đa 10 MiB. Hỗ trợ định dạng: <strong>TXT</strong> (UTF-8), <strong>DOCX</strong> (Word), <strong>PDF</strong> (văn bản chọn lọc).
    </p>
    <p v-if="errorMessage" class="form-error" role="alert">{{ errorMessage }}</p>

    <div v-if="selectedFile" class="file-details">
      <h3>File đang chọn</h3>
      <dl>
        <dt>Tên file</dt><dd>{{ selectedFile.name }}</dd>
        <dt>Dung lượng</dt><dd>{{ formatSize(selectedFile.size) }}</dd>
        <dt>Phần mở rộng</dt><dd>{{ extension(selectedFile.name) }}</dd>
      </dl>

      <div class="file-actions">
        <button
          v-if="isSupportedFile"
          type="button"
          class="button primary"
          :disabled="isReading || isBusy"
          @click="readDocument"
        >
          {{ isReading ? 'Đang trích xuất...' : `Đọc nội dung ${extension(selectedFile.name)}` }}
        </button>
        <button
          type="button"
          class="button secondary"
          :disabled="isReading || isBusy"
          @click="clearFile"
        >
          Bỏ chọn file
        </button>
      </div>
    </div>

    <p v-if="readError" class="form-error" role="alert">{{ readError }}</p>

    <section v-if="hasRead" class="text-result" aria-labelledby="text-result-title">
      <h3 id="text-result-title">Nội dung văn bản đã trích xuất</h3>
      <p class="upload-help">{{ numberedLines.length }} dòng (giữ nguyên dòng trống làm tọa độ bằng chứng).</p>
      <pre>{{ formatNumberedLines(numberedLines) }}</pre>

      <h4>Lưu tài liệu & Liên kết hợp đồng trên PostgreSQL</h4>
      <div v-if="canEditLegal">
        <div class="tabs" style="margin-bottom: 12px;">
          <button type="button" :class="{ selected: saveMode === 'new' }" @click="saveMode = 'new'">
            Tạo hợp đồng mới từ tệp này
          </button>
          <button type="button" :class="{ selected: saveMode === 'link' }" @click="saveMode = 'link'">
            Đính kèm vào hợp đồng đã có
          </button>
        </div>

        <form @submit.prevent="saveContractAndDocument">
          <fieldset :disabled="isBusy || Boolean(savedContractId)">
            <template v-if="saveMode === 'new'">
              <label for="wf01-title">Tiêu đề hợp đồng</label>
              <input id="wf01-title" v-model.trim="contractTitle" required maxlength="255">

              <label for="wf01-partner">Đối tác</label>
              <input id="wf01-partner" v-model.trim="contractPartner" required maxlength="255" placeholder="Nhập tên công ty / đối tác">

              <label for="wf01-type">Loại hợp đồng</label>
              <select id="wf01-type" v-model="contractType">
                <option v-for="type in CONTRACT_TYPES" :key="type">{{ type }}</option>
              </select>
            </template>

            <template v-else>
              <label for="wf01-link-id">Chọn hợp đồng cần đính kèm tài liệu</label>
              <select id="wf01-link-id" v-model="targetLinkId" required>
                <option v-if="!contracts.length" disabled value="">Kho chưa có hợp đồng</option>
                <option v-for="c in contracts" :key="c.id" :value="c.id">{{ c.title }} ({{ c.partner }})</option>
              </select>
            </template>

            <button
              type="submit"
              class="button primary form-button"
              :disabled="saveMode === 'new' ? (!contractTitle || !contractPartner) : !targetLinkId"
            >
              {{ pendingAction === 'save' ? 'Đang lưu PostgreSQL...' : 'Lưu tài liệu & hợp đồng' }}
            </button>
          </fieldset>
        </form>

        <div v-if="savedContractId" class="form-success" role="status" style="margin-top: 12px;">
          Đã lưu thành công! Mã hợp đồng: <code>{{ savedContractId }}</code>
          <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px;">
            <button type="button" class="button primary" @click="emit('open-workspace', savedContractId)">
              Mở Không gian Hợp đồng (13 phân hệ)
            </button>
            <button type="button" class="button secondary" :disabled="isBusy" @click="runWF01">
              {{ pendingAction === 'wf01' ? 'Đang chạy WF01...' : 'Chạy WF01 n8n' }}
            </button>
            <button type="button" class="button secondary" :disabled="isBusy" @click="runWF02Clauses">
              {{ pendingAction === 'wf02' ? 'Đang chạy WF02...' : 'Chạy WF02 Bóc tách điều khoản' }}
            </button>
          </div>
        </div>
      </div>

      <p v-if="workflowNotice" class="form-success" role="status" style="margin-top: 10px;">{{ workflowNotice }}</p>
      <p v-if="workflowError" class="form-error" role="alert" style="margin-top: 10px;">{{ workflowError }}</p>
      <p v-if="contractError" class="form-error" role="alert" style="margin-top: 10px;">{{ contractError }}</p>
    </section>

    <section class="text-result" aria-labelledby="open-contract-title">
      <h3 id="open-contract-title">Tra cứu nhanh theo mã hợp đồng</h3>
      <form style="display: flex; gap: 10px; flex-wrap: wrap; align-items: end;" @submit.prevent="openContract">
        <div style="flex: 1; min-width: 240px;">
          <label for="wf01-contract-id" style="margin-top: 0;">Mã hợp đồng</label>
          <input id="wf01-contract-id" v-model.trim="contractId" :disabled="isBusy" required maxlength="64" placeholder="vd: demo-1">
        </div>
        <button type="submit" class="button secondary" :disabled="isBusy">
          {{ pendingAction === 'open' ? 'Đang mở...' : 'Tải từ PostgreSQL' }}
        </button>
      </form>

      <article v-if="openedContract" class="file-details">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
          <div>
            <h4 style="margin: 0;">{{ openedContract.title }}</h4>
            <p class="muted" style="margin: 4px 0 0;">{{ openedContract.partner }} · {{ openedContract.type }} · {{ openedLines.length }} dòng</p>
          </div>
          <button class="button primary" @click="emit('open-workspace', openedContract.id)">Mở Không gian Hợp đồng</button>
        </div>
        <pre style="margin-top: 12px;">{{ formatNumberedLines(openedLines) }}</pre>
      </article>
    </section>
  </section>
</template>

<style scoped>
.upload-step { padding: 24px; max-width: 920px; }
.intake-progress {
  margin: 20px 0 24px;
  padding: 16px;
  border: 1px solid var(--color-border);
  border-radius: 12px;
  background: linear-gradient(135deg, rgba(91, 145, 117, 0.1), transparent 62%), var(--color-surface-elevated);
}
.intake-progress-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.intake-progress-heading h3 {
  margin: 3px 0 0;
  font-size: 15px;
}
.intake-progress-heading p {
  margin: 0;
  font-size: 11px;
}
.intake-complete-note { color: #43a27d; font-weight: 700; }
.intake-progress-steps {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
}
.intake-progress-step {
  display: grid;
  grid-template-columns: 20px 1fr;
  align-items: center;
  gap: 3px 7px;
  min-width: 0;
  padding: 9px;
  border: 1px solid var(--color-border);
  border-radius: 9px;
  color: var(--color-text-muted);
  background: var(--color-surface);
  font-size: 10px;
}
.intake-progress-step b {
  grid-column: 2;
  line-height: 1.35;
}
.intake-step-icon {
  grid-row: span 2;
  color: var(--color-text-subtle);
}
.intake-step-index { color: var(--color-text-subtle); font-size: 9px; }
.intake-progress-step.complete {
  border-color: rgba(67, 162, 125, 0.55);
  color: var(--color-text-main);
}
.intake-progress-step.complete .intake-step-icon { color: #43a27d; }
.intake-progress-step.current {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-primary) 25%, transparent);
}
.intake-progress-step.failed,
.intake-progress-step.failed .intake-step-icon { color: #ef7373; }
.intake-spin { animation: intake-spin 1s linear infinite; }
@keyframes intake-spin { to { transform: rotate(360deg); } }
@media (max-width: 760px) {
  .intake-progress-steps { grid-template-columns: 1fr; }
}
.upload-step label { display: block; margin: 14px 0 6px; font-weight: 600; }
.upload-step input,
.upload-step select,
.upload-step textarea {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--color-input-bg);
  color: var(--color-text-main);
}
.upload-step fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
.upload-step pre {
  max-height: 300px;
  overflow: auto;
  padding: 14px;
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  color: var(--color-text-main);
  font-size: 12.5px;
}
.upload-help { color: var(--color-text-muted); font-size: 13px; margin-top: 6px; }
.file-details {
  margin-top: 16px;
  padding: 16px;
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
  border-radius: 12px;
}
.file-details dl { display: grid; grid-template-columns: 140px 1fr; gap: 8px; }
.file-details dt { color: var(--color-text-muted); }
.file-details dd { margin: 0; color: var(--color-text-main); }
.file-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 12px; }
.form-button { margin-top: 14px; }
.text-result { margin-top: 22px; padding-top: 16px; border-top: 1px solid var(--color-border); }
</style>
