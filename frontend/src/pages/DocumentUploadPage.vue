<script setup>
import { ref } from 'vue';

// Dữ liệu thay đổi sẽ tự cập nhật lên giao diện.
const selectedFile = ref(null);
const fileInput = ref(null);
const errorMessage = ref('');

// Giới hạn 10 MiB, tính bằng byte.
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['TXT', 'DOCX', 'PDF'];

function selectFile(event) {
  const file = event.target.files?.[0];

  // Hủy hộp chọn thì giữ nguyên lựa chọn trước đó.
  if (!file) return;

  // Xóa trạng thái cũ trước khi kiểm tra file mới.
  selectedFile.value = null;
  errorMessage.value = '';

  const fileExtension = extension(file.name);

  if (!ALLOWED_EXTENSIONS.includes(fileExtension)) {
    errorMessage.value = 'Chỉ hỗ trợ file TXT, DOCX hoặc PDF.';
  } else if (file.size === 0) {
    errorMessage.value = 'File đang rỗng. Hãy chọn file có nội dung.';
  } else if (file.size > MAX_FILE_SIZE) {
    errorMessage.value =
      'File vượt giới hạn 10 MiB. Hãy chọn file nhỏ hơn.';
  }

  // Có lỗi thì bỏ file và dừng xử lý.
  if (errorMessage.value) {
    event.target.value = '';
    return;
  }

  // Chỉ nhận file vượt qua các kiểm tra ban đầu.
  selectedFile.value = file;
}

function clearFile() {
  selectedFile.value = null;
  errorMessage.value = '';

  // Cho phép chọn lại chính file vừa bỏ.
  if (fileInput.value) {
    fileInput.value.value = '';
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
    <span class="eyebrow">WF01 · BƯỚC 2</span>

    <h2 id="upload-title">Chọn và kiểm tra tài liệu hợp đồng</h2>

    <p>
      Chọn một file trên máy để kiểm tra phần mở rộng và dung lượng.
      Bước này chưa đọc nội dung, chưa gửi file lên máy chủ
      và chưa lưu file.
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
      Chấp nhận TXT, DOCX hoặc PDF, dung lượng tối đa 10 MiB.
      File phải có dung lượng lớn hơn 0 byte.
      Kiểm tra phần mở rộng chưa xác thực nội dung thật của file.
    </p>

    <p
      v-if="errorMessage"
      id="upload-error"
      class="upload-error"
      role="alert"
    >
      {{ errorMessage }}
    </p>

    <div aria-live="polite">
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
          <dd>
            {{ selectedFile.type || 'Không được cung cấp' }}
          </dd>
        </dl>

        <p class="upload-success">
          Đạt kiểm tra phần mở rộng và dung lượng · chưa tải lên
        </p>

        <button
          type="button"
          class="button secondary"
          @click="clearFile"
        >
          Bỏ chọn file
        </button>
      </div>

      <p v-else class="upload-help">
        Chưa có tài liệu được nhận.
      </p>
    </div>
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

.upload-step input {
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