<script setup>
import { computed, ref } from 'vue';
import { parseDocument } from '../utils/documentParser.js';

const emit = defineEmits(['contract-saved']);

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

const contractTitle = ref('');
const contractPartner = ref('');
const contractType = ref('Dịch vụ');
const contractId = ref('');
const savedContractId = ref('');
const openedContract = ref(null);
const contractError = ref('');
const pendingAction = ref('');

const isSupportedFile = computed(() => {
  const ext = extension(selectedFile.value?.name ?? '');
  return ALLOWED_EXTENSIONS.includes(ext);
});
const isBusy = computed(() => Boolean(pendingAction.value));

const numberedLines = computed(() =>
  hasRead.value ? splitLines(documentText.value) : []
);

const openedLines = computed(() =>
  openedContract.value ? splitLines(openedContract.value.content) : []
);

// Tách theo kiểu xuống dòng Windows, Linux hoặc CR; giữ cả dòng trống.
function splitLines(text) {
  return text.split(/\r\n|\n|\r/);
}

function formatNumberedLines(lines) {
  return lines.map((text, index) => `${index + 1} | ${text}`).join('\n');
}

function extension(name) {
  const dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1
    ? name.slice(dot + 1).toUpperCase()
    : '';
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
}

function selectFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  resetReading();
  selectedFile.value = null;
  errorMessage.value = '';
  contractError.value = '';

  if (!ALLOWED_EXTENSIONS.includes(extension(file.name))) {
    errorMessage.value = 'Chỉ hỗ trợ file TXT, DOCX hoặc PDF.';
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

async function requestContract(url, options) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => null);

  if (!response.ok || !data) {
    throw new Error(
      data?.error || `Không nhận được dữ liệu từ API (HTTP ${response.status}).`
    );
  }

  return data;
}

async function saveContract() {
  if (isBusy.value || !hasRead.value || savedContractId.value) return;

  pendingAction.value = 'save';
  contractError.value = '';

  try {
    const data = await requestContract('/api/contracts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: contractTitle.value.trim(),
        partner: contractPartner.value.trim(),
        type: contractType.value,
        // Gửi nguyên nội dung đã đọc để giữ khoảng trắng và xuống dòng.
        content: documentText.value,
      }),
    });

    if (typeof data.id !== 'string' || !data.id) {
      throw new Error('API không trả mã hợp đồng.');
    }

    savedContractId.value = data.id;
    contractId.value = data.id;

    try {
      const storageKey = 'legalflow-team-demo-v1';
      const raw = localStorage.getItem(storageKey);
      const list = raw ? JSON.parse(raw) : [];
      const item = {
        id: data.id,
        title: contractTitle.value.trim(),
        partner: contractPartner.value.trim(),
        type: contractType.value,
        stage: 'draft',
        start: '',
        end: '',
        content: documentText.value,
      };
      const updated = [item, ...(Array.isArray(list) ? list.filter(c => c.id !== data.id) : [])];
      localStorage.setItem(storageKey, JSON.stringify(updated));
    } catch {}

    emit('contract-saved', {
      id: data.id,
      title: contractTitle.value.trim(),
      partner: contractPartner.value.trim(),
      type: contractType.value,
      content: documentText.value,
    });
  } catch (error) {
    contractError.value = error.message;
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
    const data = await requestContract(`/api/contracts/${encodeURIComponent(id)}`, {
      cache: 'no-store',
    });

    if (data.id !== id || typeof data.content !== 'string') {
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
    <span class="eyebrow">WF01 · TIẾP NHẬN TÀI LIỆU</span>
    <h2 id="upload-title">Tiếp nhận và lưu hợp đồng (TXT, DOCX, PDF)</h2>
    <p>Đọc file trên trình duyệt. Khi bấm Lưu hợp đồng, nội dung văn bản sẽ được gửi để lưu vào hệ thống.</p>

    <label for="contract-document">File hợp đồng</label>
    <input
      id="contract-document"
      ref="fileInput"
      type="file"
      accept=".txt,.docx,.pdf"
      :disabled="isReading || isBusy"
      :aria-invalid="Boolean(errorMessage)"
      :aria-describedby="errorMessage ? 'upload-help upload-error' : 'upload-help'"
      @change="selectFile"
    >
    <p id="upload-help" class="upload-help">
      Dung lượng tối đa 10 MiB. Hỗ trợ định dạng: <strong>TXT</strong> (UTF-8), <strong>DOCX</strong> (Word), <strong>PDF</strong>.
    </p>
    <p v-if="errorMessage" id="upload-error" class="upload-error" role="alert">
      {{ errorMessage }}
    </p>

    <div v-if="selectedFile" class="file-details">
      <h3>File đang chọn</h3>
      <dl>
        <dt>Tên file</dt><dd>{{ selectedFile.name }}</dd>
        <dt>Dung lượng</dt><dd>{{ formatSize(selectedFile.size) }}</dd>
        <dt>Phần mở rộng</dt><dd>{{ extension(selectedFile.name) }}</dd>
        <dt>MIME</dt><dd>{{ selectedFile.type || 'Không được cung cấp' }}</dd>
      </dl>

      <div class="file-actions">
        <button
          v-if="isSupportedFile"
          type="button"
          class="button primary"
          :disabled="isReading || isBusy"
          @click="readDocument"
        >
          {{ isReading ? 'Đang đọc…' : `Đọc nội dung ${extension(selectedFile.name)}` }}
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

      <p v-if="!isSupportedFile" class="upload-help">
        Chưa hỗ trợ đọc nội dung {{ extension(selectedFile.name) }}. Hãy chọn file TXT, DOCX hoặc PDF.
      </p>
    </div>

    <p v-if="readError" class="upload-error" role="alert">{{ readError }}</p>

    <section v-if="hasRead" class="text-result" aria-labelledby="text-result-title">
      <h3 id="text-result-title">Nội dung văn bản đã đọc</h3>
      <label for="document-text">Văn bản gốc — chỉ xem</label>
      <textarea id="document-text" :value="documentText" readonly spellcheck="false" rows="10"></textarea>

      <h4>Văn bản có số dòng</h4>
      <p class="upload-help">{{ numberedLines.length }} dòng, kể cả dòng trống.</p>
      <pre>{{ formatNumberedLines(numberedLines) }}</pre>

      <h4>Lưu hợp đồng</h4>
      <form @submit.prevent="saveContract">
        <fieldset :disabled="isBusy || Boolean(savedContractId)">
          <label for="wf01-title">Tiêu đề</label>
          <input id="wf01-title" v-model.trim="contractTitle" required maxlength="255">

          <label for="wf01-partner">Đối tác</label>
          <input id="wf01-partner" v-model.trim="contractPartner" required maxlength="255">

          <label for="wf01-type">Loại hợp đồng</label>
          <select id="wf01-type" v-model="contractType">
            <option v-for="type in CONTRACT_TYPES" :key="type">{{ type }}</option>
          </select>

          <button
            type="submit"
            class="button primary form-button"
            :disabled="!contractTitle || !contractPartner"
          >
            {{ pendingAction === 'save' ? 'Đang lưu…' : 'Lưu hợp đồng' }}
          </button>
        </fieldset>
      </form>

      <p v-if="savedContractId" class="upload-success" role="status">
        Đã lưu. Sao chép mã để mở lại: <code>{{ savedContractId }}</code>
      </p>
    </section>

    <section class="text-result" aria-labelledby="open-contract-title">
      <h3 id="open-contract-title">Mở hợp đồng đã lưu</h3>
      <form @submit.prevent="openContract">
        <label for="wf01-contract-id">Mã hợp đồng</label>
        <input
          id="wf01-contract-id"
          v-model.trim="contractId"
          :disabled="isBusy"
          required
          maxlength="64"
          spellcheck="false"
        >
        <button type="submit" class="button secondary form-button" :disabled="isBusy">
          {{ pendingAction === 'open' ? 'Đang mở…' : 'Mở theo mã' }}
        </button>
      </form>

      <p v-if="contractError" class="upload-error" role="alert">{{ contractError }}</p>

      <article v-if="openedContract" class="file-details">
        <h4>{{ openedContract.title }}</h4>
        <p>{{ openedContract.partner }} · {{ openedContract.type }}</p>
        <p class="upload-help">{{ openedLines.length }} dòng, kể cả dòng trống.</p>
        <pre>{{ formatNumberedLines(openedLines) }}</pre>
      </article>
    </section>
  </section>
</template>

<style scoped>
.upload-step { padding: 24px; max-width: 850px; }
.upload-step h2 { margin: 12px 0; }
.upload-step p { line-height: 1.7; }
.upload-step label { display: block; margin: 16px 0 8px; font-weight: 600; }

.upload-step input,
.upload-step select,
.upload-step textarea {
  box-sizing: border-box;
  width: 100%;
  padding: 12px;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--color-input-bg);
  color: var(--color-text-main);
  font: inherit;
}

.upload-step input[aria-invalid="true"] { border-color: #dc2626; }
.upload-step textarea { resize: vertical; line-height: 1.7; }
.upload-step fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
.upload-step pre {
  max-height: 320px;
  overflow: auto;
  padding: 14px;
  background: rgba(15, 23, 42, 0.65);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  color: #f1f5f9;
}
.upload-step code { overflow-wrap: anywhere; }
.upload-step button:disabled { opacity: 0.6; cursor: not-allowed; }
.upload-help { color: var(--color-text-muted); font-size: 13.5px; }
.upload-error {
  padding: 12px 16px;
  color: #f87171;
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.3);
  border-radius: 10px;
}
.upload-success { color: #34d399; }
.file-details {
  margin-top: 20px;
  padding: 20px;
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
  border-radius: 12px;
}
.file-details dl {
  display: grid;
  grid-template-columns: minmax(100px, 1fr) minmax(0, 2fr);
  gap: 12px;
}
.file-details dt { color: var(--color-text-muted); }
.file-details dd { margin: 0; overflow-wrap: anywhere; color: var(--color-text-main); }
.file-actions { display: flex; flex-wrap: wrap; gap: 12px; }
.form-button { margin-top: 12px; }
.text-result { margin-top: 24px; padding-top: 16px; border-top: 1px solid var(--color-border-subtle); }

@media (max-width: 600px) {
  .file-details dl { grid-template-columns: 1fr; gap: 6px; }
  .file-details dd { margin-bottom: 12px; }
}
</style>