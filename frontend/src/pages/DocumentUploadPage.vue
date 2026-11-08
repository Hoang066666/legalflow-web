<script setup>
import { ref } from 'vue';

// ref giúp Vue cập nhật màn hình khi người dùng chọn file khác.
const selectedFile = ref(null);
const fileInput = ref(null);

function selectFile(event) {
  // files là danh sách file do trình duyệt cung cấp; chỉ lấy file đầu tiên.
  const file = event.target.files?.[0];
  // Hủy hộp chọn không làm mất file đang chọn trước đó.
  if (file) selectedFile.value = file;
}

function clearFile() {
  selectedFile.value = null;
  // Xóa giá trị input để có thể chọn lại chính file vừa bỏ.
  if (fileInput.value) fileInput.value.value = '';
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function extension(name) {
  const dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1
    ? name.slice(dot + 1).toUpperCase()
    : 'Không có phần mở rộng';
}
</script>

<template>
  <section class="panel upload-step" aria-labelledby="upload-title">
    <span class="eyebrow">WF01 · BƯỚC 1</span>
    <h2 id="upload-title">Chọn tài liệu hợp đồng</h2>
    <p>
      Bắt đầu bằng việc chọn một file trên máy để xem thông tin.
      Bước này chưa đọc nội dung, chưa gửi file lên máy chủ và chưa lưu file.
    </p>

    <label for="contract-document">File hợp đồng</label>
    <input
      id="contract-document"
      ref="fileInput"
      type="file"
      accept=".txt,.docx,.pdf"
      aria-describedby="upload-help"
      @change="selectFile"
    >
    <p id="upload-help" class="upload-help">
      Ưu tiên TXT, DOCX hoặc PDF. Bộ lọc hộp chọn chỉ là gợi ý;
      kiểm tra định dạng và giới hạn dung lượng sẽ được bổ sung ở bước 2.
    </p>

    <div aria-live="polite">
      <div v-if="selectedFile" class="file-details">
        <h3>File đang chọn</h3>
        <dl>
          <dt>Tên file</dt><dd>{{ selectedFile.name }}</dd>
          <dt>Dung lượng</dt><dd>{{ formatSize(selectedFile.size) }}</dd>
          <dt>Phần mở rộng</dt><dd>{{ extension(selectedFile.name) }}</dd>
          <dt>MIME do trình duyệt cung cấp</dt>
          <dd>{{ selectedFile.type || 'Không được cung cấp' }}</dd>
        </dl>
        <p>Đã chọn trên máy · chưa tải lên</p>
        <button type="button" class="button secondary" @click="clearFile">
          Bỏ chọn file
        </button>
      </div>
      <p v-else class="upload-help">Chưa chọn tài liệu nào.</p>
    </div>
  </section>
</template>

<style scoped>
.upload-step { padding: 24px; max-width: 850px; }
.upload-step h2 { margin: 12px 0; }
.upload-step p { line-height: 1.7; }
.upload-step label { display: block; margin: 24px 0 10px; font-weight: 600; }
.upload-step input { width: 100%; max-width: 100%; padding: 14px; border: 1px solid #cbd5e1; border-radius: 10px; }
.upload-help { color: #64748b; font-size: 14px; }
.file-details { margin-top: 20px; padding: 20px; background: #f1f5f9; border-radius: 12px; }
.file-details dl { display: grid; grid-template-columns: minmax(100px, 1fr) minmax(0, 2fr); gap: 12px; }
.file-details dt { color: #64748b; }
.file-details dd { margin: 0; overflow-wrap: anywhere; }
@media (max-width: 600px) {
  .file-details dl { grid-template-columns: 1fr; gap: 6px; }
  .file-details dd { margin-bottom: 12px; }
}
</style>
