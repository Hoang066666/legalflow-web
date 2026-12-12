<script setup>
import { ref, computed, watch, nextTick, onMounted } from 'vue';
import {
  Bot, Sparkles, X, Send, Paperclip, RotateCcw,
  Maximize2, Minimize2, ArrowUpRight, ShieldCheck, ShieldAlert,
  FileText
} from 'lucide-vue-next';
import { apiRequest } from '../utils/apiClient.js';

const props = defineProps({
  contracts: { type: Array, default: () => [] },
  activeView: { type: String, default: 'overview' },
  activeViewLabel: { type: String, default: 'Tổng quan' },
  workspaceContractId: { type: String, default: '' },
  aiOnline: { type: Boolean, default: false },
});

const emit = defineEmits(['navigate']);

const isOpen = ref(false);
const isExpanded = ref(false);
const busy = ref(false);
const uploadingFile = ref(false);
const inputText = ref('');
const selectedContractId = ref('');
const uploadedContext = ref(null); // { fileName, text, usedOcr }
const fileInputEl = ref(null);
const scrollBodyEl = ref(null);
const statusInfo = ref({ online: false, modelVersion: '' });

const PAGE_LABELS = {
  overview: 'Tổng quan',
  upload: 'Tiếp nhận tài liệu',
  contracts: 'Hợp đồng',
  studio: 'Soạn thảo & Phân tích',
  laws: 'Theo dõi luật',
  compliance: 'Kiểm tra tuân thủ',
  deadlines: 'Thời hạn & Nghĩa vụ',
  declarations: 'Kê khai bắt buộc',
  reports: 'Cảnh báo & Báo cáo',
  workflows: 'Vận hành tự động',
  settings: 'Cài đặt',
};

const QUICK_PROMPTS = [
  'Hợp đồng này có lỗi hay rủi ro gì nghiêm trọng nhất?',
  'Kiểm tra checklist C01–C12 xem rớt mục nào?',
  'Hiện có cảnh báo khẩn cấp hay tờ khai nào sắp hết hạn không?',
  'Tôi muốn tải file PDF/DOCX lên kiểm tra thì vào đâu?',
];

function createWelcomeMessage() {
  return {
    id: `welcome-${Date.now()}`,
    role: 'assistant',
    inScope: true,
    isWelcome: true,
    intent: 'APP_GUIDE',
    intentLabelVi: 'Trợ lý nội bộ LegalFlow',
    confidence: 1,
    reply:
      'Xin chào! Tôi là **Trợ lý AI nội bộ LegalFlow** (100% mô hình tự huấn luyện).\n' +
      'Tôi chỉ hỗ trợ hỏi đáp dữ liệu & nghiệp vụ trong hệ thống: **rủi ro hợp đồng, điều khoản, tuân thủ C01–C12, nghĩa vụ/thời hạn, văn bản luật, cảnh báo/kê khai và hướng dẫn sử dụng web**.',
    citations: [],
    suggestions: QUICK_PROMPTS,
    recommendedPage: '',
    latencyMs: null,
  };
}

const messages = ref([createWelcomeMessage()]);

const effectiveContractId = computed(() => {
  if (selectedContractId.value) return selectedContractId.value;
  if (props.activeView === 'workspace' && props.workspaceContractId) {
    return props.workspaceContractId;
  }
  return '';
});

const effectiveContractLabel = computed(() => {
  if (uploadedContext.value) {
    return `Tệp: ${uploadedContext.value.fileName}`;
  }
  const found = props.contracts.find((c) => c.id === effectiveContractId.value);
  if (found) return found.title;
  return 'Tự động theo màn hình & kho dữ liệu';
});

const isServiceOnline = computed(() => Boolean(props.aiOnline || statusInfo.value.online));

watch(
  () => [props.activeView, props.workspaceContractId],
  ([v, cid]) => {
    if (v === 'workspace' && cid && !selectedContractId.value) {
      // Auto context stays synchronized while in workspace
    }
  },
);

async function probeStatus() {
  try {
    const res = await apiRequest('/api/assistant/status');
    statusInfo.value = {
      online: Boolean(res?.online),
      modelVersion: String(res?.modelVersion || ''),
    };
  } catch {
    statusInfo.value = { online: false, modelVersion: '' };
  }
}

onMounted(probeStatus);

watch(isOpen, (open) => {
  if (open) {
    probeStatus();
    scrollToBottom();
  }
});

async function scrollToBottom() {
  await nextTick();
  if (scrollBodyEl.value) {
    scrollBodyEl.value.scrollTop = scrollBodyEl.value.scrollHeight;
  }
}

function escapeHtml(raw) {
  return String(raw || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatChatMarkdown(raw) {
  const escaped = escapeHtml(raw);
  return escaped
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/^&gt;\s?(.*)$/gm, '<blockquote>$1</blockquote>')
    .replace(/^-\s+(.*)$/gm, '<div class="lf-chat-bullet">• $1</div>')
    .replace(/\n/g, '<br>');
}

function resetConversation() {
  messages.value = [createWelcomeMessage()];
  scrollToBottom();
}

function clearUploadedFile() {
  uploadedContext.value = null;
}

function triggerFilePick() {
  if (uploadingFile.value || busy.value) return;
  fileInputEl.value?.click();
}

async function handleFileSelected(event) {
  const file = event.target?.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    messages.value.push({
      id: `err-${Date.now()}`,
      role: 'assistant',
      inScope: false,
      intent: 'ERROR',
      intentLabelVi: 'Lỗi tải tệp',
      confidence: 1,
      reply: 'Tệp vượt quá giới hạn `10 MiB`. Vui lòng chọn tệp nhỏ hơn.',
      citations: [],
      suggestions: [],
    });
    scrollToBottom();
    return;
  }

  uploadingFile.value = true;
  try {
    const contentBase64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Không đọc được tệp từ trình duyệt.'));
      reader.readAsDataURL(file);
    });

    const res = await apiRequest('/api/assistant/extract-file', {
      method: 'POST',
      body: {
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        contentBase64,
      },
      timeoutMs: 90000,
    });

    uploadedContext.value = {
      fileName: res.fileName || file.name,
      text: res.text || '',
      usedOcr: Boolean(res.usedOcr),
    };
    messages.value.push({
      id: `file-${Date.now()}`,
      role: 'assistant',
      inScope: true,
      intent: 'FILE_ATTACHED',
      intentLabelVi: res.usedOcr ? 'Đã OCR tệp' : 'Đã nạp tệp',
      confidence: 1,
      reply: `Đã trích xuất xong tệp **${uploadedContext.value.fileName}** (${res.lineCount || 0} dòng${res.usedOcr ? ', có dùng OCR' : ''}). Bạn có thể đặt câu hỏi ngay về tệp này!`,
      citations: [],
      suggestions: [
        'Hợp đồng này có lỗi hay rủi ro gì nghiêm trọng nhất?',
        'Kiểm tra checklist C01–C12 xem rớt mục nào?',
        'Tóm tắt hợp đồng này giúp tôi',
      ],
    });
  } catch (err) {
    messages.value.push({
      id: `file-err-${Date.now()}`,
      role: 'assistant',
      inScope: false,
      intent: 'ERROR',
      intentLabelVi: 'Không đọc được tệp',
      confidence: 1,
      reply: `Không thể đọc tệp **${file.name}**: ${err.message}`,
      citations: [],
      suggestions: [],
    });
  } finally {
    uploadingFile.value = false;
    scrollToBottom();
  }
}

async function sendPrompt(customPrompt = '') {
  const question = String(customPrompt || inputText.value || '').trim();
  if (question.length < 2 || busy.value) return;

  if (!customPrompt) inputText.value = '';
  messages.value.push({
    id: `u-${Date.now()}`,
    role: 'user',
    reply: question,
  });
  busy.value = true;
  await scrollToBottom();

  try {
    const res = await apiRequest('/api/assistant/chat', {
      method: 'POST',
      body: {
        message: question,
        contractId: uploadedContext.value ? '' : effectiveContractId.value,
        contractText: uploadedContext.value ? uploadedContext.value.text : '',
        contractTitle: uploadedContext.value ? uploadedContext.value.fileName : '',
        currentPage: props.activeView || 'overview',
      },
      timeoutMs: 45000,
    });

    messages.value.push({
      id: `a-${Date.now()}`,
      role: 'assistant',
      inScope: Boolean(res.inScope),
      intent: res.intent || '',
      intentLabelVi: res.intentLabelVi || res.intent || 'Trợ lý AI',
      confidence: Number(res.confidence) || 0,
      reply: res.reply || 'Không có phản hồi.',
      citations: Array.isArray(res.citations) ? res.citations : [],
      suggestions: Array.isArray(res.suggestions) ? res.suggestions : [],
      recommendedPage: res.recommendedPage || '',
      latencyMs: res.latencyMs ?? null,
      contextUsed: res.contextUsed || null,
    });
  } catch (err) {
    messages.value.push({
      id: `err-${Date.now()}`,
      role: 'assistant',
      inScope: false,
      intent: 'ERROR',
      intentLabelVi: 'Lỗi kết nối AI',
      confidence: 0,
      reply: `Không nhận được phản hồi từ Trợ lý AI: ${err.message}`,
      citations: [],
      suggestions: [],
      recommendedPage: '',
    });
  } finally {
    busy.value = false;
    await scrollToBottom();
  }
}

function handleKeydown(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendPrompt();
  }
}

function jumpToRecommendedPage(pageId) {
  if (!pageId) return;
  emit('navigate', pageId);
}
</script>

<template>
  <div class="lf-chat-root">
    <!-- Floating Toggle Icon (Góc dưới bên phải theo hướng người nhìn) -->
    <button
      type="button"
      class="lf-chat-launcher"
      :class="{ 'is-open': isOpen }"
      :aria-label="isOpen ? 'Thu gọn Trợ lý AI LegalFlow' : 'Mở Trợ lý AI LegalFlow'"
      :title="isOpen ? 'Thu gọn chatbox' : 'Trợ lý AI LegalFlow (Nội bộ Web)'"
      @click="isOpen = !isOpen"
    >
      <X v-if="isOpen" :size="24" />
      <template v-else>
        <Bot :size="24" />
        <span class="lf-launcher-dot" :class="isServiceOnline ? 'online' : 'offline'"></span>
        <span class="lf-launcher-spark"><Sparkles :size="11" /></span>
      </template>
    </button>

    <!-- Floating Chatbox Panel -->
    <div
      v-if="isOpen"
      class="lf-chat-panel"
      :class="{ expanded: isExpanded }"
      role="dialog"
      aria-label="Trợ lý AI nội bộ LegalFlow"
    >
      <!-- Header -->
      <header class="lf-chat-header">
        <div class="lf-chat-title-wrap">
          <div class="lf-chat-avatar">
            <Bot :size="18" />
          </div>
          <div style="min-width: 0;">
            <div style="display: flex; align-items: center; gap: 6px;">
              <strong>Trợ lý AI LegalFlow</strong>
              <span class="lf-status-pill" :class="isServiceOnline ? 'online' : 'offline'">
                {{ isServiceOnline ? 'Sẵn sàng' : 'Tạm ngắt' }}
              </span>
            </div>
            <small class="lf-chat-sub">
              Phạm vi nội bộ Web · {{ activeViewLabel }}
            </small>
          </div>
        </div>

        <div class="lf-chat-head-actions">
          <button
            type="button"
            class="lf-icon-btn"
            :title="isExpanded ? 'Thu nhỏ khung chat' : 'Mở rộng khung chat'"
            @click="isExpanded = !isExpanded"
          >
            <Minimize2 v-if="isExpanded" :size="15" />
            <Maximize2 v-else :size="15" />
          </button>
          <button
            type="button"
            class="lf-icon-btn"
            title="Làm mới hội thoại"
            @click="resetConversation"
          >
            <RotateCcw :size="15" />
          </button>
          <button
            type="button"
            class="lf-icon-btn"
            title="Đóng chatbox"
            @click="isOpen = false"
          >
            <X :size="16" />
          </button>
        </div>
      </header>

      <!-- Context Picker Strip -->
      <div class="lf-context-bar">
        <div v-if="uploadedContext" class="lf-file-chip">
          <FileText :size="13" />
          <span>{{ uploadedContext.fileName }}</span>
          <button type="button" title="Gỡ tệp đính kèm" @click="clearUploadedFile">
            <X :size="12" />
          </button>
        </div>
        <div v-else class="lf-context-select-wrap" title="Chọn hợp đồng làm ngữ cảnh hỏi đáp">
          <FileText :size="14" style="flex-shrink: 0; color: var(--color-primary-hover);" />
          <select v-model="selectedContractId" class="lf-context-select" aria-label="Chọn hợp đồng ngữ cảnh">
            <option value="">
              {{ activeView === 'workspace' && workspaceContractId
                ? `HĐ đang mở: ${effectiveContractLabel}`
                : 'Ngữ cảnh: Toàn hệ thống (tự nhận diện HĐ)' }}
            </option>
            <option v-for="c in contracts" :key="c.id" :value="c.id">
              HĐ: {{ c.title }} ({{ c.partner }})
            </option>
          </select>
        </div>
      </div>

      <!-- Messages List -->
      <div ref="scrollBodyEl" class="lf-chat-body">
        <div
          v-for="(m, idx) in messages"
          :key="m.id"
          class="lf-msg-row"
          :class="m.role"
        >
          <div v-if="m.role === 'user'" class="lf-bubble user">
            {{ m.reply }}
          </div>

          <div v-else class="lf-bubble assistant" :class="{ blocked: !m.inScope }">
            <div v-if="!m.isWelcome" class="lf-msg-meta">
              <span class="lf-scope-badge" :class="m.inScope ? 'in' : 'out'">
                <ShieldCheck v-if="m.inScope" :size="11" />
                <ShieldAlert v-else :size="11" />
                {{ m.inScope ? 'Trong phạm vi Web' : 'Ngoài phạm vi — Đã chặn' }}
              </span>
              <span v-if="m.intentLabelVi" class="lf-intent-chip">
                {{ m.intentLabelVi }}
                <template v-if="m.confidence > 0"> ({{ Math.round(m.confidence * 100) }}%)</template>
              </span>
              <span v-if="m.latencyMs !== null" class="lf-latency-chip">
                {{ m.latencyMs }}ms
              </span>
            </div>

            <div class="lf-msg-html" v-html="formatChatMarkdown(m.reply)"></div>

            <div v-if="m.contextUsed?.contractTitle" class="lf-context-used">
              Ngữ cảnh hợp đồng: <b>{{ m.contextUsed.contractTitle }}</b>
            </div>

            <details v-if="m.citations?.length" class="lf-citations">
              <summary>Dẫn chứng đối chiếu ({{ m.citations.length }})</summary>
              <ul>
                <li v-for="(cit, ci) in m.citations" :key="ci">
                  <b>{{ cit.source }}:</b> {{ cit.text }}
                </li>
              </ul>
            </details>

            <div v-if="m.recommendedPage && !m.isWelcome" class="lf-nav-row">
              <button
                type="button"
                class="lf-nav-btn"
                @click="jumpToRecommendedPage(m.recommendedPage)"
              >
                Mở mục "{{ PAGE_LABELS[m.recommendedPage] || m.recommendedPage }}"
                <ArrowUpRight :size="13" />
              </button>
            </div>

            <div
              v-if="idx === messages.length - 1 && m.suggestions?.length && !busy"
              class="lf-suggestions"
            >
              <button
                v-for="sug in m.suggestions"
                :key="sug"
                type="button"
                class="lf-sug-chip"
                @click="sendPrompt(sug)"
              >
                {{ sug }}
              </button>
            </div>
          </div>
        </div>

        <div v-if="busy" class="lf-msg-row assistant">
          <div class="lf-bubble assistant lf-typing">
            <span></span><span></span><span></span>
            <small>AI đang phân tích dữ liệu LegalFlow...</small>
          </div>
        </div>
      </div>

      <!-- Footer Composer -->
      <footer class="lf-chat-footer">
        <input
          ref="fileInputEl"
          type="file"
          accept=".txt,.docx,.pdf,.png,.jpg,.jpeg,.webp"
          hidden
          @change="handleFileSelected"
        />
        <button
          type="button"
          class="lf-attach-btn"
          :disabled="uploadingFile || busy"
          title="Đính kèm nhanh TXT, DOCX, PDF hoặc ảnh scan để hỏi đáp"
          @click="triggerFilePick"
        >
          <Paperclip :size="16" />
        </button>

        <textarea
          v-model="inputText"
          rows="1"
          class="lf-chat-input"
          placeholder="Hỏi về hợp đồng, C01–C12, cảnh báo, kê khai..."
          :disabled="busy || uploadingFile"
          @keydown="handleKeydown"
        ></textarea>

        <button
          type="button"
          class="lf-send-btn"
          :disabled="busy || uploadingFile || inputText.trim().length < 2"
          aria-label="Gửi tin nhắn"
          @click="sendPrompt()"
        >
          <Send :size="16" />
        </button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.lf-chat-root {
  position: fixed;
  bottom: 24px;
  right: 24px;
  z-index: 950;
  font-family: var(--font-family);
}

.lf-chat-launcher {
  position: relative;
  width: 58px;
  height: 58px;
  border-radius: 9999px;
  background: linear-gradient(135deg, #2563eb 0%, #4f46e5 100%);
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 12px 30px rgba(37, 99, 235, 0.45), 0 0 0 1px rgba(255, 255, 255, 0.2) inset;
  transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.2s ease;
}

.lf-chat-launcher:hover {
  transform: translateY(-2px) scale(1.04);
  box-shadow: 0 16px 36px rgba(37, 99, 235, 0.55), 0 0 0 2px rgba(255, 255, 255, 0.28) inset;
}

.lf-chat-launcher.is-open {
  background: var(--color-surface-solid);
  color: var(--color-text-main);
  border: 1px solid var(--color-border);
  box-shadow: var(--shadow-md);
}

.lf-launcher-dot {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 11px;
  height: 11px;
  border-radius: 9999px;
  border: 2px solid #1e1b4b;
}

.lf-launcher-dot.online {
  background: #10b981;
  box-shadow: 0 0 8px rgba(16, 185, 129, 0.9);
}

.lf-launcher-dot.offline {
  background: #f59e0b;
}

.lf-launcher-spark {
  position: absolute;
  bottom: 6px;
  right: 6px;
  width: 18px;
  height: 18px;
  border-radius: 9999px;
  background: rgba(15, 23, 42, 0.85);
  color: #93c5fd;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.lf-chat-panel {
  position: fixed;
  bottom: 94px;
  right: 24px;
  width: min(420px, calc(100vw - 24px));
  height: min(600px, calc(100vh - 116px));
  background: var(--color-surface-solid) !important;
  border: 1px solid var(--color-border);
  border-radius: 18px;
  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(99, 102, 241, 0.25);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: lfChatPop 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  isolation: isolate;
}

.lf-chat-panel.expanded {
  width: min(590px, calc(100vw - 24px));
  height: min(720px, calc(100vh - 116px));
}

@keyframes lfChatPop {
  from {
    opacity: 0;
    transform: translateY(10px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.lf-chat-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 14px;
  background: linear-gradient(135deg, rgba(37, 99, 235, 0.14), rgba(79, 70, 229, 0.14));
  border-bottom: 1px solid var(--color-border);
}

.lf-chat-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.lf-chat-avatar {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: linear-gradient(135deg, #2563eb, #4f46e5);
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.lf-chat-sub {
  display: block;
  font-size: 11.5px;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.lf-status-pill {
  font-size: 10.5px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 9999px;
}

.lf-status-pill.online {
  background: rgba(16, 185, 129, 0.16);
  color: #10b981;
}

.lf-status-pill.offline {
  background: rgba(245, 158, 11, 0.16);
  color: #f59e0b;
}

.lf-chat-head-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.lf-icon-btn {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--color-text-muted);
}

.lf-icon-btn:hover {
  background: var(--color-surface-hover);
  color: var(--color-text-main);
}

.lf-context-bar {
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-border);
  background: rgba(148, 163, 184, 0.06);
}

.lf-context-select-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--color-text-muted);
  font-size: 12px;
}

.lf-context-select {
  flex: 1;
  min-width: 0;
  min-height: 32px !important;
  height: 32px !important;
  padding: 4px 10px !important;
  border-radius: 8px !important;
  font-size: 12px !important;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.lf-context-select option {
  background: var(--color-surface-solid);
  color: var(--color-text-main);
}

.lf-file-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border-radius: 9999px;
  background: var(--color-primary-light);
  color: var(--color-primary-hover);
  font-size: 12px;
  font-weight: 600;
}

.lf-file-chip button {
  display: inline-flex;
  align-items: center;
  color: inherit;
}

.lf-chat-body {
  flex: 1;
  overflow-y: auto;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.lf-msg-row {
  display: flex;
  flex-direction: column;
}

.lf-msg-row.user {
  align-items: flex-end;
}

.lf-msg-row.assistant {
  align-items: flex-start;
}

.lf-bubble {
  max-width: 92%;
  padding: 10px 13px;
  border-radius: 14px;
  font-size: 13px;
  line-height: 1.5;
  word-break: break-word;
}

.lf-bubble.user {
  background: linear-gradient(135deg, #2563eb, #3b82f6);
  color: #ffffff;
  border-bottom-right-radius: 4px;
}

.lf-bubble.assistant {
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
  color: var(--color-text-main);
  border-bottom-left-radius: 4px;
}

.lf-bubble.assistant.blocked {
  border-color: rgba(248, 113, 113, 0.45);
  background: rgba(248, 113, 113, 0.08);
}

.lf-msg-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  align-items: center;
  margin-bottom: 6px;
}

.lf-scope-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10.5px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 9999px;
}

.lf-scope-badge.in {
  background: rgba(16, 185, 129, 0.16);
  color: #10b981;
}

.lf-scope-badge.out {
  background: rgba(248, 113, 113, 0.16);
  color: #f87171;
}

.lf-intent-chip {
  font-size: 10.5px;
  padding: 2px 7px;
  border-radius: 9999px;
  background: rgba(99, 102, 241, 0.14);
  color: var(--color-accent-indigo);
  font-weight: 600;
}

.lf-latency-chip {
  font-size: 10px;
  color: var(--color-text-subtle);
  margin-left: auto;
}

.lf-msg-html :deep(code) {
  background: rgba(148, 163, 184, 0.16);
  padding: 1px 5px;
  border-radius: 5px;
  font-size: 12px;
}

.lf-msg-html :deep(blockquote) {
  margin: 6px 0;
  padding: 6px 10px;
  border-left: 3px solid var(--color-primary);
  background: rgba(59, 130, 246, 0.08);
  border-radius: 4px;
  font-size: 12.5px;
}

.lf-msg-html :deep(.lf-chat-bullet) {
  margin-top: 3px;
  padding-left: 4px;
}

.lf-context-used {
  margin-top: 6px;
  font-size: 11px;
  color: var(--color-text-muted);
}

.lf-citations {
  margin-top: 8px;
  font-size: 11.5px;
  color: var(--color-text-muted);
  border-top: 1px dashed var(--color-border);
  padding-top: 6px;
}

.lf-citations summary {
  cursor: pointer;
  font-weight: 600;
}

.lf-citations ul {
  margin: 6px 0 0;
  padding-left: 16px;
  display: grid;
  gap: 4px;
}

.lf-nav-row {
  margin-top: 8px;
}

.lf-nav-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 8px;
  background: var(--color-primary-light);
  color: var(--color-primary-hover);
}

.lf-nav-btn:hover {
  filter: brightness(1.08);
}

.lf-suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}

.lf-sug-chip {
  text-align: left;
  font-size: 11.5px;
  padding: 5px 9px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text-main);
}

.lf-sug-chip:hover {
  border-color: var(--color-primary);
  background: var(--color-primary-light);
}

.lf-typing {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.lf-typing span {
  width: 6px;
  height: 6px;
  border-radius: 9999px;
  background: var(--color-primary);
  animation: lfBounce 1s infinite ease-in-out;
}

.lf-typing span:nth-child(2) { animation-delay: 0.15s; }
.lf-typing span:nth-child(3) { animation-delay: 0.3s; }

@keyframes lfBounce {
  0%, 80%, 100% { transform: scale(0.7); opacity: 0.5; }
  40% { transform: scale(1.1); opacity: 1; }
}

.lf-chat-footer {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  padding: 10px 12px;
  border-top: 1px solid var(--color-border);
  background: var(--color-surface-solid);
}

.lf-attach-btn,
.lf-send-btn {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.lf-attach-btn {
  color: var(--color-text-muted);
  border: 1px solid var(--color-border);
}

.lf-attach-btn:hover:not(:disabled) {
  color: var(--color-text-main);
  background: var(--color-surface-hover);
}

.lf-chat-input {
  flex: 1;
  min-height: 36px;
  max-height: 110px;
  resize: none;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--color-input-bg);
  color: var(--color-text-main);
  font-size: 13px;
  line-height: 1.4;
  outline: none;
}

.lf-chat-input:focus {
  border-color: var(--color-primary);
}

.lf-send-btn {
  background: linear-gradient(135deg, #2563eb, #4f46e5);
  color: #ffffff;
}

.lf-send-btn:hover:not(:disabled) {
  filter: brightness(1.1);
}

@media (max-width: 640px) {
  .lf-chat-root {
    bottom: 16px;
    right: 16px;
  }
  .lf-chat-panel {
    right: 12px;
    bottom: 84px;
    width: calc(100vw - 24px);
    height: min(76vh, 580px);
  }
}
</style>
