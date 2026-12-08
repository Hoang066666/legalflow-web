<script setup>
import { ref, onMounted } from 'vue';
import {
  FileText, Sparkles, GitCompare, Download, ArrowRight,
  CheckCircle2, ShieldCheck, Copy, Check, Clock3, Trash2, Edit3, Save, FolderPlus
} from 'lucide-vue-next';
import StatusBadge from '../components/StatusBadge.vue';
import VersionDiffViewer from '../components/VersionDiffViewer.vue';
import ConfirmModal from '../components/ConfirmModal.vue';
import { apiRequest, executeWorkflow, canEditLegal } from '../utils/apiClient.js';
import { downloadTextFile } from '../utils/n8nClient.js';

const props = defineProps({
  contracts: { type: Array, default: () => [] },
});

const emit = defineEmits(['navigate', 'open-workspace', 'contract-created']);

const activeTab = ref('wf04');
const loading = ref(false);
const loadingLists = ref(false);
const errorMsg = ref('');
const successMsg = ref('');
const copied = ref(false);

const templates = ref([]);
const drafts = ref([]);
const summaries = ref([]);
const comparisons = ref([]);

const confirmState = ref({ open: false, title: '', message: '', action: null });

// WF04 Draft form
const wf04Form = ref({
  contractType: 'SERVICE',
  templateId: 'TPL-SERVICE-01',
  partyA: 'Công ty Cổ phần Công nghệ LegalFlow',
  partyB: '',
  scope: '',
  contractValue: '',
  paymentTerms: 'Thanh toán 2 đợt (50% tạm ứng, 50% sau nghiệm thu)',
  startDate: new Date().toISOString().slice(0, 10),
  endDate: '',
  customNotes: '',
});
const wf04Result = ref(null);

// WF05 Summary form
const wf05Form = ref({
  contractId: '',
  contractType: 'SERVICE',
  content: '',
});
const wf05Result = ref(null);
const editingSummaryId = ref(null);
const summaryEditForm = ref({ summary: '', classification: '', riskLevel: 'LOW' });

// WF06 Comparison form
const wf06Form = ref({
  contractIdV1: '',
  contractIdV2: '',
  contentV1: '',
  contentV2: '',
});
const wf06Result = ref(null);

async function loadStudioData() {
  loadingLists.value = true;
  try {
    const [tplRes, drRes, sumRes, cmpRes] = await Promise.all([
      apiRequest('/api/templates'),
      apiRequest('/api/drafts'),
      apiRequest('/api/summaries'),
      apiRequest('/api/comparisons'),
    ]);
    templates.value = Array.isArray(tplRes) ? tplRes : [];
    drafts.value = Array.isArray(drRes) ? drRes : [];
    summaries.value = Array.isArray(sumRes) ? sumRes : [];
    comparisons.value = Array.isArray(cmpRes) ? cmpRes : [];
  } catch (err) {
    errorMsg.value = err.message;
  } finally {
    loadingLists.value = false;
  }
}

onMounted(loadStudioData);

function onContractTypeChange() {
  const match = templates.value.find((t) => t.contractType === wf04Form.value.contractType);
  wf04Form.value.templateId = match ? match.id : `TPL-${wf04Form.value.contractType}-01`;
}

function loadContractIntoWf05(contractId) {
  wf05Form.value.contractId = contractId;
  const c = props.contracts.find((x) => x.id === contractId);
  if (c) {
    wf05Form.value.content = c.content || '';
    wf05Form.value.contractType = c.type || 'SERVICE';
  }
}

async function runWF04() {
  if (!wf04Form.value.partyA.trim() || !wf04Form.value.partyB.trim() || !wf04Form.value.startDate) {
    errorMsg.value = 'Vui lòng nhập đầy đủ Bên A, Bên B và Ngày bắt đầu.';
    return;
  }
  loading.value = true;
  errorMsg.value = '';
  successMsg.value = '';
  wf04Result.value = null;
  try {
    const numericVal = Number(String(wf04Form.value.contractValue || '0').replace(/[^0-9.-]/g, '')) || 0;
    const res = await executeWorkflow('WF04', {
      contractType: wf04Form.value.contractType,
      templateId: wf04Form.value.templateId,
      partyA: { name: wf04Form.value.partyA.trim() },
      partyB: { name: wf04Form.value.partyB.trim() },
      startDate: wf04Form.value.startDate,
      endDate: wf04Form.value.endDate,
      scope: wf04Form.value.scope.trim() || 'Thực hiện dịch vụ theo thỏa thuận.',
      contractValue: numericVal,
      currency: 'VND',
      paymentTerms: wf04Form.value.paymentTerms,
      customNotes: wf04Form.value.customNotes,
    }, 90000);
    if (res?.success === false) {
      throw new Error(res.error?.message || res.error || 'WF04 thất bại.');
    }
    wf04Result.value = res?.data || res;
    successMsg.value = 'Đã soạn bản nháp và lưu vào PostgreSQL.';
    await loadStudioData();
  } catch (err) {
    errorMsg.value = `Không thực thi được WF04: ${err.message}`;
  } finally {
    loading.value = false;
  }
}

async function promoteDraft(draftId) {
  try {
    const created = await apiRequest(`/api/drafts/${encodeURIComponent(draftId)}/promote`, { method: 'POST', body: {} });
    successMsg.value = `Đã chuyển bản nháp thành hợp đồng chính thức "${created.title}".`;
    await loadStudioData();
    emit('contract-created');
    emit('open-workspace', created.id);
  } catch (err) {
    errorMsg.value = err.message;
  }
}

function askDelete(kind, id, label) {
  confirmState.value = {
    open: true,
    title: `Xóa ${label}?`,
    message: `Xóa bản ghi ${id} khỏi PostgreSQL? Thao tác không thể hoàn tác.`,
    action: async () => {
      await apiRequest(`/api/${kind}/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadStudioData();
      successMsg.value = `Đã xóa ${label} ${id}.`;
    },
  };
}

async function runWF05() {
  if (!wf05Form.value.content.trim() && !wf05Form.value.contractId) {
    errorMsg.value = 'Vui lòng chọn hợp đồng hoặc nhập nội dung cần tóm tắt AI.';
    return;
  }
  loading.value = true;
  errorMsg.value = '';
  successMsg.value = '';
  wf05Result.value = null;
  try {
    const res = await executeWorkflow('WF05', wf05Form.value, 120000);
    if (res?.success === false) {
      throw new Error(res.error || 'WF05 thất bại.');
    }
    wf05Result.value = res?.data || res;
    successMsg.value = 'Đã tạo bản phân tích tóm tắt bằng Groq AI và lưu PostgreSQL.';
    await loadStudioData();
  } catch (err) {
    errorMsg.value = `Không thực thi được WF05: ${err.message}`;
  } finally {
    loading.value = false;
  }
}

function startEditSummary(s) {
  editingSummaryId.value = s.id;
  summaryEditForm.value = { summary: s.summary, classification: s.classification || '', riskLevel: s.riskLevel || 'LOW' };
}

async function saveSummaryEdit(id) {
  try {
    await apiRequest(`/api/summaries/${encodeURIComponent(id)}`, { method: 'PATCH', body: summaryEditForm.value });
    editingSummaryId.value = null;
    await loadStudioData();
    successMsg.value = 'Đã lưu hiệu chỉnh tóm tắt AI vào PostgreSQL.';
  } catch (err) {
    errorMsg.value = err.message;
  }
}

async function runWF06() {
  if ((!wf06Form.value.contentV1.trim() && !wf06Form.value.contractIdV1) || (!wf06Form.value.contentV2.trim() && !wf06Form.value.contractIdV2)) {
    errorMsg.value = 'Vui lòng nhập đầy đủ nội dung hoặc chọn ID cho cả V1 và V2.';
    return;
  }
  loading.value = true;
  errorMsg.value = '';
  successMsg.value = '';
  wf06Result.value = null;
  try {
    const res = await executeWorkflow('WF06', wf06Form.value, 120000);
    if (res?.success === false) {
      throw new Error(res.error || 'WF06 thất bại.');
    }
    wf06Result.value = res?.data || res;
    successMsg.value = 'Đã hoàn tất so sánh 2 phiên bản (WF06) và lưu PostgreSQL.';
    await loadStudioData();
  } catch (err) {
    errorMsg.value = `Không thực thi được WF06: ${err.message}`;
  } finally {
    loading.value = false;
  }
}

function formatDraftText(res) {
  return res?.previewContent || res?.preview_content || '';
}

function useDraftForSummary(draftObj) {
  const target = draftObj || wf04Result.value;
  const text = formatDraftText(target);
  if (text) {
    wf05Form.value.content = text;
    wf05Form.value.contractType = target.contractType || wf04Form.value.contractType;
    wf05Form.value.contractId = target.draftId || target.id || '';
  }
  activeTab.value = 'wf05';
  errorMsg.value = '';
}

function useDraftForCompare(draftObj) {
  const target = draftObj || wf04Result.value;
  const text = formatDraftText(target);
  if (text) {
    wf06Form.value.contractIdV1 = target.draftId || target.id || 'DRAFT-V1';
    wf06Form.value.contentV1 = text;
    wf06Form.value.contentV2 = text;
  }
  activeTab.value = 'wf06';
  errorMsg.value = '';
}

function useSummaryForCompare() {
  wf06Form.value.contentV1 = wf05Form.value.content;
  activeTab.value = 'wf06';
  errorMsg.value = '';
}

function copyText(txt) {
  navigator.clipboard.writeText(txt || '');
  copied.value = true;
  setTimeout(() => { copied.value = false; }, 2000);
}

async function runConfirm() {
  if (!confirmState.value.action) return;
  try {
    await confirmState.value.action();
  } catch (err) {
    errorMsg.value = err.message;
  } finally {
    confirmState.value.open = false;
  }
}
</script>

<template>
  <div class="view-animate" style="display: grid; gap: 18px;">
    <div class="tabs" role="tablist">
      <button :class="{ selected: activeTab === 'wf04' }" @click="activeTab = 'wf04'; errorMsg = ''">
        <FileText :size="15" /> WF04 · Soạn thảo & Bản nháp ({{ drafts.length }})
      </button>
      <button :class="{ selected: activeTab === 'wf05' }" @click="activeTab = 'wf05'; errorMsg = ''">
        <Sparkles :size="15" /> WF05 · Tóm tắt AI ({{ summaries.length }})
      </button>
      <button :class="{ selected: activeTab === 'wf06' }" @click="activeTab = 'wf06'; errorMsg = ''">
        <GitCompare :size="15" /> WF06 · So sánh phiên bản ({{ comparisons.length }})
      </button>
    </div>

    <p v-if="errorMsg" class="form-error" role="alert">{{ errorMsg }}</p>
    <p v-if="successMsg" class="form-success" role="status">{{ successMsg }}</p>

    <!-- TAB WF04 -->
    <template v-if="activeTab === 'wf04'">
      <section v-if="canEditLegal" class="panel">
        <div class="section-head">
          <div>
            <span class="eyebrow">WF04 · SOẠN BẢN NHÁP TỪ MẪU POSTGRESQL</span>
            <h2>Soạn thảo hợp đồng mới</h2>
            <p class="muted">Sử dụng mẫu trong <code>contract_templates</code> ({{ templates.length }} mẫu sẵn có) và lưu bản nháp vào <code>contract_drafts</code>.</p>
          </div>
        </div>

        <div class="form-grid" style="margin-top: 12px;">
          <label>Loại hợp đồng
            <select v-model="wf04Form.contractType" @change="onContractTypeChange">
              <option value="SERVICE">Dịch vụ (SERVICE)</option>
              <option value="NDA">Bảo mật (NDA)</option>
              <option value="LABOR">Lao động (LABOR)</option>
            </select>
          </label>
          <label>Mẫu hợp đồng DB
            <select v-model="wf04Form.templateId">
              <option v-for="t in templates" :key="t.id" :value="t.id">{{ t.id }} — {{ t.name }}</option>
            </select>
          </label>
          <label>Bên A *
            <input v-model="wf04Form.partyA" required placeholder="Tên pháp nhân Bên A" />
          </label>
          <label>Bên B *
            <input v-model="wf04Form.partyB" required placeholder="Tên pháp nhân / đối tác Bên B" />
          </label>
          <label>Ngày bắt đầu *
            <input v-model="wf04Form.startDate" type="date" required />
          </label>
          <label>Ngày kết thúc
            <input v-model="wf04Form.endDate" type="date" />
          </label>
          <label>Giá trị hợp đồng (VNĐ)
            <input v-model="wf04Form.contractValue" placeholder="Ví dụ: 150000000" />
          </label>
          <label>Điều khoản thanh toán
            <input v-model="wf04Form.paymentTerms" />
          </label>
        </div>

        <label style="display: block; margin: 12px 0;">Phạm vi công việc & Ghi chú
          <textarea v-model="wf04Form.scope" rows="3" style="width: 100%; margin-top: 6px;" placeholder="Mô tả chi tiết phạm vi công việc / sản phẩm bàn giao..."></textarea>
        </label>

        <button class="button primary" :disabled="loading" @click="runWF04">
          <FileText :size="15" /> {{ loading ? 'Đang gọi WF04...' : 'Tạo bản nháp hợp đồng (WF04)' }}
        </button>

        <div v-if="wf04Result" class="sub-card" style="margin-top: 18px; border-color: rgba(37, 99, 235, 0.45);">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
            <div>
              <span class="eyebrow">CHUỖI HÀNH ĐỘNG LIỀN MẠCH · LUỒNG 2</span>
              <b style="display: block;"><CheckCircle2 :size="16" /> 1. Đã tạo bản nháp: {{ wf04Result.draftId || wf04Result.id }}</b>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              <button class="button primary" @click="promoteDraft(wf04Result.draftId || wf04Result.id)">
                <FolderPlus :size="14" /> 2. Chuyển thành Hợp đồng chính thức
              </button>
              <button class="button secondary" @click="useDraftForSummary()">
                3. Chạy WF05 Tóm tắt <ArrowRight :size="14" />
              </button>
              <button class="button secondary" @click="useDraftForCompare()">
                4. Đưa vào WF06 So sánh <GitCompare :size="14" />
              </button>
              <button class="button secondary" @click="downloadTextFile('ban_nhap_hop_dong.txt', formatDraftText(wf04Result))">
                <Download :size="14" /> Tải .TXT
              </button>
              <button class="button secondary" @click="copyText(formatDraftText(wf04Result))">
                <component :is="copied ? Check : Copy" :size="14" /> {{ copied ? 'Đã chép' : 'Sao chép' }}
              </button>
            </div>
          </div>
          <pre class="version-pre" style="margin-top: 10px;">{{ formatDraftText(wf04Result) }}</pre>
        </div>
      </section>

      <!-- Saved Drafts List -->
      <section class="panel">
        <h3>Danh sách bản nháp đã lưu ({{ drafts.length }})</h3>
        <div v-if="loadingLists" class="empty">Đang tải danh sách bản nháp...</div>
        <div v-else-if="!drafts.length" class="empty">Chưa có bản nháp nào trong PostgreSQL.</div>
        <div v-else class="stack-list" style="margin-top: 12px;">
          <article v-for="d in drafts" :key="d.id" class="sub-card">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
              <div>
                <b>{{ d.title || d.id }}</b>
                <small>{{ d.contractType }} · Bên A: {{ d.partyA }} · Bên B: {{ d.partyB }} · Trạng thái: {{ d.status }}</small>
              </div>
              <div style="display: flex; gap: 8px;">
                <button v-if="canEditLegal && d.status !== 'PROMOTED'" class="button primary" @click="promoteDraft(d.id)">
                  <FolderPlus :size="14" /> Chuyển thành Hợp đồng chính thức
                </button>
                <button class="button secondary" @click="useDraftForSummary(d)">Tóm tắt AI</button>
                <button v-if="canEditLegal" class="icon-button" title="Xóa bản nháp" @click="askDelete('drafts', d.id, 'bản nháp')">
                  <Trash2 :size="15" />
                </button>
              </div>
            </div>
          </article>
        </div>
      </section>
    </template>

    <!-- TAB WF05 -->
    <template v-else-if="activeTab === 'wf05'">
      <section v-if="canEditLegal" class="panel">
        <div class="section-head">
          <div>
            <span class="eyebrow">WF05 · TÓM TẮT & PHÂN LOẠI GROQ AI</span>
            <h2>Tóm tắt & Đánh giá rủi ro sơ bộ</h2>
            <p class="muted">Lưu ý: Kết quả tóm tắt do AI tạo chỉ phục vụ tra cứu nhanh, cần chuyên viên pháp chế kiểm tra và hiệu chỉnh trước khi sử dụng.</p>
          </div>
        </div>

        <label style="display: block; margin-top: 12px;">Chọn nhanh hợp đồng từ PostgreSQL (tuỳ chọn)
          <select style="width: 100%; margin-top: 6px;" :value="wf05Form.contractId" @change="loadContractIntoWf05($event.target.value)">
            <option value="">-- Nhập văn bản trực tiếp bên dưới --</option>
            <option v-for="c in contracts" :key="c.id" :value="c.id">{{ c.title }} ({{ c.partner }})</option>
          </select>
        </label>

        <label style="display: block; margin: 12px 0;">Nội dung hợp đồng cần phân tích
          <textarea v-model="wf05Form.content" rows="7" style="width: 100%; font-family: monospace; margin-top: 6px;" placeholder="Dán toàn văn hợp đồng..."></textarea>
        </label>

        <button class="button primary" :disabled="loading" @click="runWF05">
          <Sparkles :size="15" /> {{ loading ? 'Groq AI đang tóm tắt...' : 'Chạy WF05 Tóm tắt AI' }}
        </button>

        <div v-if="wf05Result" class="sub-card" style="margin-top: 18px;">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
            <b>{{ wf05Result.classification }} ({{ wf05Result.summaryId }})</b>
            <StatusBadge :tone="wf05Result.riskLevel === 'HIGH' ? 'danger' : wf05Result.riskLevel === 'MEDIUM' ? 'warning' : 'success'">
              Rủi ro: {{ wf05Result.riskLevel }}
            </StatusBadge>
          </div>
          <p style="margin-top: 10px;">{{ wf05Result.summary }}</p>
          <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px;">
            <button class="button secondary" @click="useSummaryForCompare">Chuyển sang WF06 So sánh</button>
            <button class="button secondary" @click="emit('navigate', 'compliance')"><ShieldCheck :size="14" /> Kiểm tra WF10</button>
            <button class="button secondary" @click="emit('navigate', 'deadlines')"><Clock3 :size="14" /> Quản lý WF11</button>
          </div>
        </div>
      </section>

      <!-- Saved Summaries List with Human Verification/Edit -->
      <section class="panel">
        <h3>Lịch sử tóm tắt AI ({{ summaries.length }})</h3>
        <div v-if="!summaries.length" class="empty">Chưa có bản tóm tắt nào được lưu.</div>
        <div v-else class="stack-list" style="margin-top: 12px;">
          <article v-for="s in summaries" :key="s.id" class="sub-card">
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
              <div>
                <b>{{ s.classification || s.contractType }} · <code>{{ s.id }}</code></b>
                <small>{{ s.contractId ? `Hợp đồng: ${s.contractId} · ` : '' }}Model: {{ s.modelName }}</small>
              </div>
              <div style="display: flex; gap: 6px; align-items: center;">
                <StatusBadge :tone="s.riskLevel === 'HIGH' ? 'danger' : s.riskLevel === 'MEDIUM' ? 'warning' : 'success'">
                  {{ s.riskLevel }}
                </StatusBadge>
                <button v-if="canEditLegal && editingSummaryId !== s.id" class="button secondary" @click="startEditSummary(s)">
                  <Edit3 :size="14" /> Hiệu chỉnh
                </button>
                <button v-if="canEditLegal" class="icon-button" @click="askDelete('summaries', s.id, 'bản tóm tắt')">
                  <Trash2 :size="14" />
                </button>
              </div>
            </div>

            <div v-if="editingSummaryId === s.id" style="display: grid; gap: 10px; margin-top: 10px;">
              <input v-model="summaryEditForm.classification" placeholder="Phân loại" />
              <select v-model="summaryEditForm.riskLevel">
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
              </select>
              <textarea v-model="summaryEditForm.summary" rows="4"></textarea>
              <div style="display: flex; gap: 8px;">
                <button class="button primary" @click="saveSummaryEdit(s.id)"><Save :size="14" /> Lưu hiệu chỉnh</button>
                <button class="button secondary" @click="editingSummaryId = null">Hủy</button>
              </div>
            </div>
            <p v-else style="margin: 8px 0 0;">{{ s.summary }}</p>
          </article>
        </div>
      </section>
    </template>

    <!-- TAB WF06 -->
    <template v-else>
      <section v-if="canEditLegal" class="panel">
        <div class="section-head">
          <div>
            <span class="eyebrow">WF06 · SO SÁNH PHIÊN BẢN GROQ AI</span>
            <h2>Đối chiếu thay đổi giữa 2 phiên bản</h2>
            <p class="muted">Chọn 2 hợp đồng/bản nháp từ DB hoặc dán nội dung V1 và V2 để phân tích điều khoản thêm, xóa, sửa.</p>
          </div>
        </div>

        <div class="form-grid" style="margin-top: 12px;">
          <label>Phiên bản V1 (Gốc)
            <select v-model="wf06Form.contractIdV1" style="margin-bottom: 6px;">
              <option value="">-- Hoặc dán văn bản V1 bên dưới --</option>
              <option v-for="c in contracts" :key="c.id" :value="c.id">[HĐ] {{ c.title }}</option>
              <option v-for="d in drafts" :key="d.id" :value="d.id">[Nháp] {{ d.title || d.id }}</option>
            </select>
            <textarea v-model="wf06Form.contentV1" rows="7" placeholder="Nội dung V1..."></textarea>
          </label>
          <label>Phiên bản V2 (Mới)
            <select v-model="wf06Form.contractIdV2" style="margin-bottom: 6px;">
              <option value="">-- Hoặc dán văn bản V2 bên dưới --</option>
              <option v-for="c in contracts" :key="c.id" :value="c.id">[HĐ] {{ c.title }}</option>
              <option v-for="d in drafts" :key="d.id" :value="d.id">[Nháp] {{ d.title || d.id }}</option>
            </select>
            <textarea v-model="wf06Form.contentV2" rows="7" placeholder="Nội dung V2..."></textarea>
          </label>
        </div>

        <button class="button primary" style="margin-top: 12px;" :disabled="loading" @click="runWF06">
          <GitCompare :size="15" /> {{ loading ? 'Đang so sánh V1 & V2...' : 'So sánh phiên bản (WF06)' }}
        </button>

        <div v-if="wf06Result" class="sub-card" style="margin-top: 18px;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <b>Kết quả đối chiếu {{ wf06Result.comparisonId }}</b>
            <StatusBadge :tone="wf06Result.riskImpact === 'HIGH' ? 'danger' : 'warning'">
              Tác động: {{ wf06Result.riskImpact }}
            </StatusBadge>
          </div>
          <p style="margin-top: 8px;">{{ wf06Result.summaryChanges }}</p>
          <VersionDiffViewer
            :comparison="wf06Result"
            :v1-text="wf06Form.contentV1"
            :v2-text="wf06Form.contentV2"
          />
        </div>
      </section>

      <section class="panel">
        <h3>Lịch sử so sánh phiên bản ({{ comparisons.length }})</h3>
        <div v-if="!comparisons.length" class="empty">Chưa có bản đối chiếu nào trong PostgreSQL.</div>
        <div v-else class="stack-list" style="margin-top: 12px;">
          <article v-for="c in comparisons" :key="c.id" class="sub-card">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <b>{{ c.id }} ({{ c.contractIdV1 || 'Text V1' }} vs {{ c.contractIdV2 || 'Text V2' }})</b>
              <div style="display: flex; gap: 8px; align-items: center;">
                <StatusBadge :tone="c.riskImpact === 'HIGH' ? 'danger' : 'warning'">{{ c.riskImpact }}</StatusBadge>
                <button v-if="canEditLegal" class="icon-button" @click="askDelete('comparisons', c.id, 'bản đối chiếu')">
                  <Trash2 :size="14" />
                </button>
              </div>
            </div>
            <p style="margin: 8px 0 0;">{{ c.summaryChanges }}</p>
            <VersionDiffViewer :comparison="c" />
          </article>
        </div>
      </section>
    </template>

    <ConfirmModal
      :open="confirmState.open"
      :title="confirmState.title"
      :message="confirmState.message"
      @cancel="confirmState.open = false"
      @confirm="runConfirm"
    />
  </div>
</template>
