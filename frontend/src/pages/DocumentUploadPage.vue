<script setup>
import { computed, ref } from 'vue';

const selectedFile = ref(null);
const fileInput = ref(null);
const errorMessage = ref('');
const readError = ref('');
const documentText = ref('');
const isReading = ref(false);
const hasRead = ref(false);
const numberedLines = computed(() => {
  if (!hasRead.value) return [];

  return documentText.value.split(/\r\n|\n|\r/).map((text, index) => ({
    number: index + 1,
    text
  }));
});

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['TXT', 'DOCX', 'PDF'];

// Mỗi lần đổi hoặc bỏ file sẽ tăng số phiên.
// Kết quả đọc của phiên cũ sẽ không được hiển thị.
let readVersion = 0;

const isTxt = computed(() =>
  selectedFile.value
    ? extension(selectedFile.value.name) === 'TXT'
    : false
);

function resetReading() {
  readVersion += 1;
  documentText.value = '';
  readError.value = '';
  isReading.value = false;
  hasRead.value = false;
}

function selectFile(event) {
  const file = event.target.files?.[0];

  if (!file) return;

  resetReading();
  selectedFile.value = null;
  errorMessage.value = '';

  const fileExtension = extension(file.name);

  if (!ALLOWED_EXTENSIONS.includes(fileExtension)) {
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
}

function clearFile() {
  resetReading();
  selectedFile.value = null;
  errorMessage.value = '';

  if (fileInput.value) {
    fileInput.value.value = '';
  }
}

// async cho phép dùng await để chờ thao tác đọc file.
async function readTxt() {
  const file = selectedFile.value;

  if (!file || !isTxt.value || isReading.value) return;

  const currentVersion = ++readVersion;

  isReading.value = true;
  readError.value = '';
  documentText.value = '';
  hasRead.value = false;

  try {
    // Đọc byte trên máy, không gửi file lên mạng.
    const buffer = await file.arrayBuffer();

    if (currentVersion !== readVersion) return;

    // fatal: true để báo lỗi khi dữ liệu không phải UTF-8 hợp lệ.
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const text = decoder.decode(buffer);

    // Một số file nhị phân có thể bị đổi đuôi thành TXT.
    // Đây chỉ là kiểm tra sơ bộ, không phải xác thực toàn diện.
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(text)) {
      readError.value =
        'File chứa ký tự điều khiển không phù hợp văn bản TXT.';
      return;
    }

    if (!text.trim()) {
      readError.value =
        'File chỉ chứa khoảng trắng hoặc xuống dòng, chưa có nội dung.';
      return;
    }

    // Giữ nguyên nội dung đã giải mã, không trim khi lưu kết quả.
    documentText.value = text;
    hasRead.value = true;
  } catch (error) {
    if (currentVersion !== readVersion) return;

    readError.value = error instanceof TypeError
      ? 'Không giải mã được UTF-8. Hãy lưu lại file TXT với mã hóa UTF-8.'
      : 'Không đọc được file. Hãy kiểm tra file và chọn lại.';
  } finally {
    if (currentVersion === readVersion) {
      isReading.value = false;
    }
  }
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KiB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

function extension(name) {
  const dot = name.lastIndexOf('.');

  return dot > 0 && dot < name.length - 1
    ? name.slice(dot + 1).toUpperCase()
    : 'Không có phần mở rộng';
}
</script>

<template>
  <section
    class="panel upload-step"
    aria-labelledby="upload-title"
  >
    <span class="eyebrow">WF01 · BƯỚC 3</span>

    <h2 id="upload-title">Tiếp nhận và đọc tài liệu TXT</h2>

    <p>
      Kiểm tra file và đọc nội dung TXT UTF-8 ngay trên trình duyệt.
      File và văn bản chưa được gửi lên máy chủ hoặc lưu lâu dài.
      Tải lại trang sẽ xóa lựa chọn và kết quả đọc.
    </p>

    <label for="contract-document">File hợp đồng</label>

    <input
      id="contract-document"
      ref="fileInput"
      type="file"
      accept=".txt,.docx,.pdf"
      :aria-invalid="errorMessage ? 'true' : 'false'"
      :aria-describedby="
        errorMessage ? 'upload-help upload-error' : 'upload-help'
      "
      @change="selectFile"
    >

    <p id="upload-help" class="upload-help">
      Nhận phần mở rộng TXT, DOCX hoặc PDF, tối đa 10 MiB,
      dung lượng lớn hơn 0 byte. Bước này chỉ đọc nội dung TXT UTF-8;
      DOCX và PDF sẽ được bổ sung sau.
    </p>

    <p
      v-if="errorMessage"
      id="upload-error"
      class="upload-error"
      role="alert"
    >
      {{ errorMessage }}
    </p>

    <div v-if="selectedFile" class="file-details">
      <h3>File đang chọn</h3>

      <dl>
        <dt>Tên file</dt>
        <dd>{{ selectedFile.name }}</dd>

        <dt>Dung lượng</dt>
        <dd>{{ formatSize(selectedFile.size) }}</dd>

        <dt>Phần mở rộng</dt>
        <dd>{{ extension(selectedFile.name) }}</dd>

        <dt>MIME do trình duyệt cung cấp</dt>
        <dd>{{ selectedFile.type || 'Không được cung cấp' }}</dd>
      </dl>

      <p class="upload-success">
        Đạt kiểm tra phần mở rộng và dung lượng · chưa tải lên
      </p>

      <div class="file-actions">
        <button
          v-if="isTxt"
          type="button"
          class="button primary"
          :disabled="isReading"
          @click="readTxt"
        >
          {{ isReading ? 'Đang đọc…' : 'Đọc nội dung TXT' }}
        </button>

        <button
          type="button"
          class="button secondary"
          @click="clearFile"
        >
          Bỏ chọn file
        </button>
      </div>

      <p v-if="!isTxt" class="upload-help">
        Đã chọn file {{ extension(selectedFile.name) }}.
        Chức năng đọc định dạng này chưa được triển khai.
      </p>
    </div>

    <p v-else class="upload-help">
      Chưa có tài liệu được nhận.
    </p>

    <p v-if="isReading" role="status">
      Đang đọc nội dung file…
    </p>

    <p v-if="readError" class="upload-error" role="alert">
      {{ readError }}
    </p>

    <section
      v-if="hasRead"
      class="text-result"
      aria-labelledby="text-result-title"
    >
      <h3 id="text-result-title">Nội dung TXT đã đọc</h3>

      <p class="upload-success" role="status">
        Đã đọc xong {{ selectedFile.name }}.
      </p>

      <label for="document-text">Văn bản gốc — chỉ xem</label>

      <textarea
        id="document-text"
        :value="documentText"
        readonly
        spellcheck="false"
        rows="16"
      ></textarea>

     <h4>Văn bản có số dòng</h4>
<p class="upload-help">{{ numberedLines.length }} dòng, kể cả dòng trống.</p>
<pre style="max-height: 320px; overflow: auto;">{{ numberedLines.map(line => `${line.number} | ${line.text}`).join('\n') }}</pre>
    </section>
  </section>
</template>

<style scoped>
.upload-step {
  padding: 24px;
  max-width: 850px;
}

.upload-step h2 {
  margin: 12px 0;
}

.upload-step p {
  line-height: 1.7;
}

.upload-step label {
  display: block;
  margin: 24px 0 10px;
  font-weight: 600;
}

.upload-step input,
.upload-step textarea {
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  padding: 14px;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
}

.upload-step input[aria-invalid="true"] {
  border-color: #dc2626;
}

.upload-step textarea {
  resize: vertical;
  min-height: 240px;
  font: inherit;
  line-height: 1.7;
  color: #0f172a;
  background: #fff;
}

.upload-help {
  color: #64748b;
  font-size: 14px;
}

.upload-error {
  padding: 12px 16px;
  color: #991b1b;
  background: #fef2f2;
  border: 1px solid #fecaca;
  border-radius: 10px;
}

.upload-success {
  color: #166534;
  font-weight: 500;
}

.file-details {
  margin-top: 20px;
  padding: 20px;
  background: #f1f5f9;
  border-radius: 12px;
}

.file-details dl {
  display: grid;
  grid-template-columns: minmax(100px, 1fr) minmax(0, 2fr);
  gap: 12px;
}

.file-details dt {
  color: #64748b;
}

.file-details dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.file-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.file-actions button:disabled {
  opacity: 0.6;
  cursor: wait;
}

.text-result {
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid #e2e8f0;
}

@media (max-width: 600px) {
  .file-details dl {
    grid-template-columns: 1fr;
    gap: 6px;
  }

  .file-details dd {
    margin-bottom: 12px;
  }
}
</style>