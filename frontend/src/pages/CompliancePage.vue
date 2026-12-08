<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import {
  ClipboardCheck,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  HelpCircle,
  Search,
  Sparkles,
  FileText,
  RotateCcw,
  Download,
  Plus,
  Trash2,
  ShieldCheck,
  RefreshCw,
  FolderOpen,
} from 'lucide-vue-next';
import ConfirmModal from '../components/ConfirmModal.vue';
import Flow4NavBar from '../components/Flow4NavBar.vue';
import {
  complianceCategories,
  defaultCriteria,
  calculateComplianceScore,
  autoScanContractContent
} from '../data/compliance.js';
import { apiRequest, executeWorkflow, canEditLegal } from '../utils/apiClient.js';
import { downloadTextFile } from '../utils/n8nClient.js';

const props = defineProps({
  contracts: {
    type: Array,
    default: () => []
  }
});

const emit = defineEmits(['navigate', 'open-contract']);

// State quản lý hợp đồng đang kiểm tra
const selectedContractId = ref(props.contracts.length > 0 ? props.contracts[0].id : '');
const activeCategory = ref('all');
const activeStatusFilter = ref('all');
const searchQuery = ref('');

// Danh sách tiêu chí (nạp từ PostgreSQL)
const criteria = ref([...defaultCriteria]);
const isLoadingCriteria = ref(false);

// Kết quả kiểm tra hiện tại (map theo criteriaId) từ PostgreSQL
const evaluations = ref({});
const generalNote = ref('');
const isLoadingEvaluation = ref(false);
const evaluationError = ref('');
const saveStatusText = ref('');
const saveErrorText = ref('');
const isSaving = ref(false);

const reportModalOpen = ref(false);
const newCriteriaModalOpen = ref(false);
const isAddingCriteria = ref(false);
const autoScanNotice = ref('');
const autoScanError = ref('');
const isScanning = ref(false);
const confirmState = ref({
  open: false,
  mode: '', // 'reset' | 'delete-criteria'
  criteriaItem: null,
  loading: false,
});

// Tiêu chí mới cần thêm
const newCriteria = ref({
  title: '',
  categoryId: 'authority',
  lawReference: '',
  importance: 'Quan trọng',
  description: '',
  keywords: ''
});

// Lấy thông tin hợp đồng hiện tại
const currentContract = computed(() => {
  return props.contracts.find(c => c.id === selectedContractId.value) || null;
});

async function loadCriteria() {
  isLoadingCriteria.value = true;
  try {
    const rows = await apiRequest('/api/compliance/criteria');
    if (Array.isArray(rows)) {
      criteria.value = rows;
    }
  } catch (err) {
    evaluationError.value = `Không tải được danh mục tiêu chí từ PostgreSQL (${err.message}). Đang hiển thị bộ tiêu chí chuẩn mặc định.`;
    criteria.value = [...defaultCriteria];
  } finally {
    isLoadingCriteria.value = false;
  }
}

// Nạp dữ liệu đánh giá từ PostgreSQL (Single Source of Truth)
async function loadEvaluation(contractId, silent = false) {
  if (!contractId) {
    evaluations.value = {};
    generalNote.value = '';
    evaluationError.value = '';
    return;
  }

  if (!silent) {
    isLoadingEvaluation.value = true;
    evaluationError.value = '';
  }

  try {
    const data = await apiRequest(`/api/compliance/${encodeURIComponent(contractId)}`);
    evaluations.value = data && typeof data.evaluations === 'object' && data.evaluations !== null
      ? data.evaluations
      : {};
    generalNote.value = typeof data?.generalNote === 'string' ? data.generalNote : '';
    evaluationError.value = '';
  } catch (err) {
    if (!silent) {
      evaluationError.value = err.message || 'Không thể tải dữ liệu tuân thủ từ PostgreSQL.';
    }
  } finally {
    if (!silent) {
      isLoadingEvaluation.value = false;
    }
  }
}

let evidenceSaveTimer = null;
let compliancePollTimer = null;

onMounted(() => {
  loadCriteria();
  compliancePollTimer = setInterval(() => {
    if (selectedContractId.value && !isScanning.value && !isSaving.value && !evidenceSaveTimer) {
      loadEvaluation(selectedContractId.value, true);
    }
  }, 8000);
});

onUnmounted(() => {
  if (compliancePollTimer) clearInterval(compliancePollTimer);
  if (evidenceSaveTimer) clearTimeout(evidenceSaveTimer);
});

// Theo dõi khi đổi hợp đồng
watch(selectedContractId, (newId) => {
  if (evidenceSaveTimer) {
    clearTimeout(evidenceSaveTimer);
    evidenceSaveTimer = null;
  }
  autoScanNotice.value = '';
  autoScanError.value = '';
  saveErrorText.value = '';
  saveStatusText.value = '';
  loadEvaluation(newId);
}, { immediate: true });

// Cập nhật khi danh sách hợp đồng thay đổi
watch(() => props.contracts, (newList) => {
  if (!newList || newList.length === 0) {
    selectedContractId.value = '';
    evaluations.value = {};
    generalNote.value = '';
    return;
  }
  const exists = newList.some(c => c.id === selectedContractId.value);
  if (!exists) {
    selectedContractId.value = newList[0].id;
  }
}, { immediate: true });

// Đổi trạng thái của một tiêu chí
function setStatus(criteriaId, status) {
  if (!canEditLegal.value) return;
  if (!evaluations.value[criteriaId]) {
    evaluations.value[criteriaId] = { status, evidence: '' };
  } else {
    evaluations.value[criteriaId].status = status;
  }
  saveCurrentEvaluation();
}

// Cập nhật dẫn chứng / ghi chú của tiêu chí (debounce trước khi ghi DB)
function setEvidence(criteriaId, text) {
  if (!canEditLegal.value) return;
  if (!evaluations.value[criteriaId]) {
    evaluations.value[criteriaId] = { status: 'pending', evidence: text };
  } else {
    evaluations.value[criteriaId].evidence = text;
  }
  if (evidenceSaveTimer) clearTimeout(evidenceSaveTimer);
  evidenceSaveTimer = setTimeout(() => {
    evidenceSaveTimer = null;
    saveCurrentEvaluation();
  }, 500);
}

// Lưu đánh giá trực tiếp vào PostgreSQL
async function saveCurrentEvaluation() {
  if (!selectedContractId.value || !canEditLegal.value) return false;
  isSaving.value = true;
  saveErrorText.value = '';
  try {
    await apiRequest(`/api/compliance/${encodeURIComponent(selectedContractId.value)}`, {
      method: 'POST',
      body: {
        evaluations: evaluations.value,
        criteria: criteria.value,
        generalNote: generalNote.value,
      }
    });
    saveStatusText.value = `Đã lưu vào PostgreSQL (${new Date().toLocaleTimeString('vi-VN')})`;
    return true;
  } catch (err) {
    saveErrorText.value = `Lỗi lưu PostgreSQL: ${err.message}`;
    return false;
  } finally {
    isSaving.value = false;
  }
}

// Thực hiện rà soát AI qua n8n WF10 (không ngụy tạo thành công khi lỗi)
async function triggerAutoScan() {
  if (!currentContract.value || isScanning.value || !canEditLegal.value) return;
  const content = currentContract.value.content || '';
  if (!content.trim()) {
    autoScanError.value = 'Hợp đồng này chưa có nội dung văn bản để quét kiểm tra!';
    autoScanNotice.value = '';
    return;
  }

  isScanning.value = true;
  autoScanError.value = '';
  autoScanNotice.value = 'Đang gửi hợp đồng qua WF10 để phân tích AI theo bộ tiêu chí tuân thủ...';

  try {
    const res = await executeWorkflow('WF10', {
      contractId: currentContract.value.id,
      title: currentContract.value.title,
      partner: currentContract.value.partner,
      type: currentContract.value.type,
      stage: currentContract.value.stage,
      start: currentContract.value.start,
      end: currentContract.value.end,
      content,
      criteria: criteria.value
    });

    if (res && res.evaluations && typeof res.evaluations === 'object' && Object.keys(res.evaluations).length > 0) {
      evaluations.value = {
        ...evaluations.value,
        ...res.evaluations
      };
      await saveCurrentEvaluation();
      autoScanNotice.value = `WF10 hoàn tất rà soát ${Object.keys(res.evaluations).length} tiêu chí! Điểm đạt chuẩn: ${res.complianceScore ?? stats.value.score}% (${res.complianceStatus || stats.value.statusText}).`;
    } else {
      throw new Error('Workflow WF10 không trả về dữ liệu đánh giá hợp lệ.');
    }
  } catch (err) {
    autoScanNotice.value = '';
    autoScanError.value = `WF10 AI chưa thực thi thành công: ${err.message}. Hệ thống giữ nguyên dữ liệu hiện có trong PostgreSQL.`;
  } finally {
    isScanning.value = false;
  }
}

// Quét từ khóa cục bộ chỉ khi người dùng chủ động chọn (ghi rõ không phải AI)
async function runLocalKeywordScan() {
  if (!currentContract.value || !canEditLegal.value) return;
  const content = currentContract.value.content || '';
  if (!content.trim()) return;
  const scannedResults = autoScanContractContent(content, criteria.value);
  const taggedResults = {};
  for (const [k, v] of Object.entries(scannedResults)) {
    taggedResults[k] = {
      status: v.status,
      evidence: `[Kiểm tra từ khóa cục bộ — chưa qua AI] ${v.evidence}`,
    };
  }
  evaluations.value = {
    ...evaluations.value,
    ...taggedResults,
  };
  autoScanError.value = '';
  await saveCurrentEvaluation();
  autoScanNotice.value = `Đã đối chiếu từ khóa cục bộ cho ${criteria.value.length} tiêu chí và lưu bản nháp vào PostgreSQL (cần pháp chế kiểm chứng lại).`;
}

function downloadComplianceReport() {
  if (!currentContract.value) return;
  const lines = [
    `BIÊN BẢN KIỂM TRA TUÂN THỦ HỢP ĐỒNG`,
    `Hợp đồng: ${currentContract.value.title} (${currentContract.value.id})`,
    `Đối tác: ${currentContract.value.partner}`,
    `Tỷ lệ tuân thủ: ${stats.value.score}% - ${stats.value.statusText}`,
    `Đạt: ${stats.value.passCount} | Cần lưu ý: ${stats.value.warningCount} | Vi phạm: ${stats.value.failCount}`,
    generalNote.value ? `Ý kiến chuyên viên: ${generalNote.value}` : '',
    ``,
    `CHI TIẾT TIÊU CHÍ:`
  ];
  for (const c of criteria.value) {
    const ev = evaluations.value[c.id] || { status: 'pending', evidence: '' };
    lines.push(`- [${c.id}] ${c.title}: ${ev.status.toUpperCase()} | Dẫn chứng: ${ev.evidence || 'Chưa có'}`);
  }
  downloadTextFile(`bien-ban-tuan-thu-${currentContract.value.id}.txt`, '\uFEFF' + lines.filter(Boolean).join('\n'));
  reportModalOpen.value = false;
  autoScanNotice.value = 'Đã tải xuống biên bản kiểm tra tuân thủ!';
}

function promptResetEvaluation() {
  if (!selectedContractId.value || !canEditLegal.value) return;
  confirmState.value = {
    open: true,
    mode: 'reset',
    criteriaItem: null,
    loading: false,
  };
}

function promptDeleteCriteria(item) {
  if (!item?.isCustom || !canEditLegal.value) return;
  confirmState.value = {
    open: true,
    mode: 'delete-criteria',
    criteriaItem: item,
    loading: false,
  };
}

async function handleConfirmAction() {
  confirmState.value.loading = true;
  try {
    if (confirmState.value.mode === 'reset' && selectedContractId.value) {
      await apiRequest(`/api/compliance/${encodeURIComponent(selectedContractId.value)}`, {
        method: 'DELETE',
      });
      evaluations.value = {};
      generalNote.value = '';
      autoScanNotice.value = 'Đã xóa kết quả đánh giá của hợp đồng này trên PostgreSQL.';
      autoScanError.value = '';
      saveStatusText.value = '';
    } else if (confirmState.value.mode === 'delete-criteria' && confirmState.value.criteriaItem) {
      const target = confirmState.value.criteriaItem;
      await apiRequest(`/api/compliance/criteria/${encodeURIComponent(target.id)}`, {
        method: 'DELETE',
      });
      criteria.value = criteria.value.filter(c => c.id !== target.id);
      if (evaluations.value[target.id]) {
        const next = { ...evaluations.value };
        delete next[target.id];
        evaluations.value = next;
      }
      autoScanNotice.value = `Đã xóa tiêu chí ${target.id} khỏi PostgreSQL.`;
    }
    confirmState.value.open = false;
  } catch (err) {
    saveErrorText.value = `Thao tác thất bại: ${err.message}`;
  } finally {
    confirmState.value.loading = false;
  }
}

// Thêm tiêu chí mới vào PostgreSQL
async function addCustomCriteria() {
  if (!newCriteria.value.title.trim() || !canEditLegal.value || isAddingCriteria.value) return;
  isAddingCriteria.value = true;
  saveErrorText.value = '';
  const keywordsArr = newCriteria.value.keywords
    ? newCriteria.value.keywords.split(',').map(s => s.trim()).filter(Boolean)
    : [];

  try {
    const created = await apiRequest('/api/compliance/criteria', {
      method: 'POST',
      body: {
        title: newCriteria.value.title.trim(),
        categoryId: newCriteria.value.categoryId,
        lawReference: newCriteria.value.lawReference.trim() || 'Quy chuẩn nội bộ doanh nghiệp',
        importance: newCriteria.value.importance,
        description: newCriteria.value.description.trim() || 'Tiêu chí do chuyên viên pháp chế bổ sung.',
        keywords: keywordsArr
      }
    });
    criteria.value.push(created);
    newCriteriaModalOpen.value = false;
    newCriteria.value = {
      title: '',
      categoryId: 'authority',
      lawReference: '',
      importance: 'Quan trọng',
      description: '',
      keywords: ''
    };
    autoScanNotice.value = `Đã lưu tiêu chí ${created.id} vào PostgreSQL!`;
  } catch (err) {
    saveErrorText.value = `Không thể tạo tiêu chí mới: ${err.message}`;
  } finally {
    isAddingCriteria.value = false;
  }
}

// Thống kê tuân thủ
const stats = computed(() => {
  return calculateComplianceScore(evaluations.value, criteria.value);
});

// Danh sách tiêu chí đã lọc
const filteredCriteria = computed(() => {
  return criteria.value.filter(c => {
    if (activeCategory.value !== 'all' && c.categoryId !== activeCategory.value) {
      return false;
    }
    const evalItem = evaluations.value[c.id];
    const status = evalItem ? evalItem.status : 'pending';
    if (activeStatusFilter.value !== 'all' && status !== activeStatusFilter.value) {
      return false;
    }
    if (searchQuery.value.trim()) {
      const q = searchQuery.value.toLowerCase();
      const matchTitle = c.title.toLowerCase().includes(q);
      const matchLaw = c.lawReference.toLowerCase().includes(q);
      const matchDesc = c.description.toLowerCase().includes(q);
      const matchEvidence = evalItem && evalItem.evidence && evalItem.evidence.toLowerCase().includes(q);
      if (!matchTitle && !matchLaw && !matchDesc && !matchEvidence) {
        return false;
      }
    }
    return true;
  });
});
</script>

<template>
  <div class="compliance-page">
    <Flow4NavBar
      active="compliance"
      :contract-id="selectedContractId"
      :contract-title="currentContract?.title"
      @navigate="emit('navigate', $event)"
      @open-contract="emit('open-contract', $event)"
    />
    <!-- Header giới thiệu Kiểm tra tuân thủ -->
    <section class="panel wf-intro-panel">
      <div class="section-head">
        <div>
          <div class="wf-badge-tag">
            <span class="wf-code">TUÂN THỦ</span>
            <span>KIỂM SOÁT RỦI RO & PHÁP LÝ HỢP ĐỒNG</span>
          </div>
          <h2>Kiểm tra checklist tuân thủ theo tiêu chí đã xác định</h2>
          <p class="muted">
            Rà soát đối chiếu từng điều khoản hợp đồng với các tiêu chuẩn pháp lý (Bộ luật Dân sự, Luật Thương mại, Luật Sở hữu trí tuệ...) và quy định nội bộ.
          </p>
        </div>
        <div class="wf-actions">
          <button
            v-if="canEditLegal"
            class="button secondary"
            @click="triggerAutoScan"
            :disabled="!currentContract || isScanning"
          >
            <Sparkles :size="16" /> {{ isScanning ? 'Đang rà soát AI...' : 'Tự động rà soát AI (WF10)' }}
          </button>
          <button class="button primary" @click="reportModalOpen = true" :disabled="!currentContract">
            <FileText :size="16" /> Xuất biên bản tuân thủ
          </button>
        </div>
      </div>

      <!-- Thông báo & Trạng thái đồng bộ PostgreSQL -->
      <div v-if="autoScanNotice" class="auto-scan-banner">
        <Sparkles :size="16" />
        <span>{{ autoScanNotice }}</span>
      </div>
      <div v-if="autoScanError" class="api-error-banner" role="alert">
        <div style="display:flex;align-items:center;gap:8px;flex:1;">
          <AlertTriangle :size="16" />
          <span>{{ autoScanError }}</span>
        </div>
        <button
          v-if="canEditLegal && currentContract?.content"
          type="button"
          class="button secondary small-btn"
          @click="runLocalKeywordScan"
        >
          Quét từ khóa cục bộ (tham khảo)
        </button>
      </div>
      <div v-if="evaluationError" class="api-error-banner" role="alert">
        <span>{{ evaluationError }}</span>
        <button type="button" class="text-button" @click="loadEvaluation(selectedContractId)">
          <RefreshCw :size="13" /> Thử lại
        </button>
      </div>
      <div v-if="saveErrorText" class="api-error-banner" role="alert">
        <span>{{ saveErrorText }}</span>
      </div>
      <p v-else-if="saveStatusText" class="muted" style="font-size: 11px; margin: 0 0 10px;">
        {{ saveStatusText }}
      </p>
      <p v-if="!canEditLegal" class="muted" style="font-size: 11px; margin: 0 0 10px;">
        Chế độ chỉ xem: chỉ vai trò Pháp chế hoặc Quản trị viên mới có quyền chỉnh sửa checklist tuân thủ.
      </p>

      <!-- Thẻ chỉ số tổng quan (Compliance KPI Cards) -->
      <div class="compliance-kpi-grid">
        <div class="kpi-card" :style="{ borderColor: stats.color }">
          <div class="kpi-header">
            <span>TỶ LỆ TUÂN THỦ</span>
            <ShieldCheck :size="20" :style="{ color: stats.color }" />
          </div>
          <div class="kpi-value" :style="{ color: stats.color }">{{ stats.score }}%</div>
          <div class="kpi-status">{{ stats.statusText }}</div>
          <div class="progress-bar-bg">
            <div class="progress-bar-fill" :style="{ width: stats.score + '%', background: stats.color }"></div>
          </div>
        </div>

        <div class="kpi-card">
          <div class="kpi-header">
            <span>ĐẠT YÊU CẦU</span>
            <CheckCircle2 :size="18" class="text-success" />
          </div>
          <div class="kpi-value text-success">{{ stats.passCount }} <small>/ {{ stats.total }}</small></div>
          <div class="kpi-desc">Tiêu chí tuân thủ đầy đủ, có căn cứ rõ ràng</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-header">
            <span>CẦN LƯU Ý / SỬA</span>
            <AlertTriangle :size="18" class="text-warning" />
          </div>
          <div class="kpi-value text-warning">{{ stats.warningCount }}</div>
          <div class="kpi-desc">Điều khoản chưa rõ hoặc khuyến nghị bổ sung</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-header">
            <span>VI PHẠM / CHƯA ĐẠT</span>
            <XCircle :size="18" class="text-danger" />
          </div>
          <div class="kpi-value text-danger">{{ stats.failCount }}</div>
          <div class="kpi-desc">Trái quy định pháp luật hoặc thiếu yếu tố cốt lõi</div>
        </div>
      </div>
    </section>

    <!-- Chọn hợp đồng & Bộ lọc điều khiển -->
    <div class="controls-bar panel">
      <div class="contract-selector-wrap">
        <label>
          <b>Hợp đồng đang kiểm tra:</b>
          <select v-model="selectedContractId" class="contract-select">
            <option v-for="c in contracts" :key="c.id" :value="c.id">
              {{ c.title }} ({{ c.partner }}) — {{ c.type }}
            </option>
          </select>
        </label>
        <span v-if="currentContract" class="contract-summary-pill">
          Giai đoạn: <b>{{ currentContract.stage === 'signed' ? 'Đã ký' : 'Bản nháp' }}</b>
        </span>
        <button
          v-if="currentContract"
          type="button"
          class="button secondary small-btn"
          @click="emit('open-contract', currentContract.id)"
        >
          <FolderOpen :size="14" /> Mở Không gian Hợp đồng
        </button>
      </div>

      <div class="filter-actions-row">
        <!-- Tìm kiếm tiêu chí -->
        <label class="search">
          <Search :size="17" />
          <input v-model="searchQuery" placeholder="Tìm tiêu chí, văn bản luật, từ khóa..." />
        </label>

        <!-- Lọc theo trạng thái -->
        <select v-model="activeStatusFilter" class="status-select">
          <option value="all">Tất cả trạng thái ({{ criteria.length }})</option>
          <option value="pass">Đạt chuẩn ({{ stats.passCount }})</option>
          <option value="warning">Cần lưu ý ({{ stats.warningCount }})</option>
          <option value="fail">Không đạt ({{ stats.failCount }})</option>
          <option value="pending">Chưa rà soát ({{ stats.pendingCount }})</option>
        </select>

        <button
          v-if="canEditLegal"
          class="button secondary small-btn"
          @click="newCriteriaModalOpen = true"
        >
          <Plus :size="15" /> Thêm tiêu chí
        </button>
        <button
          v-if="canEditLegal"
          class="icon-button"
          title="Xóa kết quả kiểm tra hợp đồng này trên PostgreSQL"
          :disabled="!selectedContractId"
          @click="promptResetEvaluation"
        >
          <RotateCcw :size="17" />
        </button>
      </div>

      <!-- Tab danh mục tiêu chí -->
      <div class="category-tabs">
        <button
          :class="{ active: activeCategory === 'all' }"
          @click="activeCategory = 'all'"
        >
          Tất cả nhóm ({{ criteria.length }})
        </button>
        <button
          v-for="cat in complianceCategories"
          :key="cat.id"
          :class="{ active: activeCategory === cat.id }"
          @click="activeCategory = cat.id"
        >
          {{ cat.name }}
        </button>
      </div>
    </div>

    <!-- Bảng danh sách Checklist chi tiết -->
    <div class="checklist-container">
      <div v-if="isLoadingEvaluation || isLoadingCriteria" class="panel empty-state">
        <RefreshCw :size="24" class="spin-icon" />
        <p class="muted">Đang tải dữ liệu tuân thủ từ PostgreSQL...</p>
      </div>
      <div v-else-if="!filteredCriteria.length" class="panel empty-state">
        <AlertTriangle :size="32" class="text-warning" />
        <h3>Không tìm thấy tiêu chí phù hợp</h3>
        <p class="muted">Hãy thử thay đổi từ khóa tìm kiếm hoặc bỏ bộ lọc trạng thái.</p>
      </div>

      <article
        v-for="item in filteredCriteria"
        :key="item.id"
        class="panel criteria-card"
        :class="{
          'status-pass': evaluations[item.id]?.status === 'pass',
          'status-warning': evaluations[item.id]?.status === 'warning',
          'status-fail': evaluations[item.id]?.status === 'fail'
        }"
      >
        <div class="criteria-top">
          <div class="criteria-meta">
            <span class="criteria-id">{{ item.id }}</span>
            <span class="criteria-importance" :class="item.importance === 'Bắt buộc' ? 'tag-mandatory' : 'tag-important'">
              {{ item.importance }}
            </span>
            <span class="criteria-cat">
              {{ complianceCategories.find(c => c.id === item.categoryId)?.name }}
            </span>
            <button
              v-if="item.isCustom && canEditLegal"
              type="button"
              class="text-button danger"
              style="font-size: 11px; margin-left: 4px;"
              title="Xóa tiêu chí tùy chỉnh"
              @click="promptDeleteCriteria(item)"
            >
              <Trash2 :size="13" /> Xóa
            </button>
          </div>

          <!-- Nút chọn trạng thái nhanh -->
          <div class="status-btn-group" role="group" :aria-label="'Trạng thái ' + item.id">
            <button
              class="status-btn pass"
              :class="{ selected: evaluations[item.id]?.status === 'pass' }"
              :disabled="!canEditLegal"
              @click="setStatus(item.id, 'pass')"
              title="Đạt chuẩn"
            >
              <CheckCircle2 :size="14" /> Đạt
            </button>
            <button
              class="status-btn warning"
              :class="{ selected: evaluations[item.id]?.status === 'warning' }"
              :disabled="!canEditLegal"
              @click="setStatus(item.id, 'warning')"
              title="Cần bổ sung / Lưu ý"
            >
              <AlertTriangle :size="14" /> Cần lưu ý
            </button>
            <button
              class="status-btn fail"
              :class="{ selected: evaluations[item.id]?.status === 'fail' }"
              :disabled="!canEditLegal"
              @click="setStatus(item.id, 'fail')"
              title="Không đạt / Vi phạm"
            >
              <XCircle :size="14" /> Không đạt
            </button>
            <button
              class="status-btn pending"
              :class="{ selected: !evaluations[item.id] || evaluations[item.id]?.status === 'pending' }"
              :disabled="!canEditLegal"
              @click="setStatus(item.id, 'pending')"
              title="Chưa kiểm tra"
            >
              <HelpCircle :size="14" /> Chưa duyệt
            </button>
          </div>
        </div>

        <div class="criteria-body">
          <h3 class="criteria-title">{{ item.title }}</h3>
          <p class="criteria-desc">{{ item.description }}</p>
          <div class="law-ref">
            <b>Căn cứ pháp lý:</b> <span>{{ item.lawReference }}</span>
          </div>
        </div>

        <!-- Ô ghi chú & trích dẫn dẫn chứng -->
        <div class="evidence-box">
          <label>
            <span class="evidence-label">
              <FileText :size="13" /> Trích dẫn điều khoản / Ghi chú rà soát của chuyên viên:
            </span>
            <textarea
              :value="evaluations[item.id]?.evidence || ''"
              :disabled="!canEditLegal"
              @input="setEvidence(item.id, $event.target.value)"
              placeholder="Nhập dẫn chứng số điều khoản trong hợp đồng hoặc ghi chú rủi ro phát hiện..."
              rows="2"
            ></textarea>
          </label>
        </div>
      </article>
    </div>

    <!-- Modal xuất biên bản tuân thủ -->
    <Teleport to="body">
      <div v-if="reportModalOpen" class="modal-backdrop" @click.self="reportModalOpen = false">
      <div class="modal report-modal">
        <div class="section-head">
          <div>
            <span class="eyebrow">LEGALFLOW · BIÊN BẢN KIỂM TRA TUÂN THỦ</span>
            <h2>Biên bản kiểm tra tuân thủ hợp đồng</h2>
          </div>
          <button class="icon-button" @click="reportModalOpen = false">✕</button>
        </div>

        <div v-if="currentContract" class="report-content">
          <div class="report-meta-box">
            <div><b>Tên hợp đồng:</b> {{ currentContract.title }}</div>
            <div><b>Đối tác:</b> {{ currentContract.partner }}</div>
            <div><b>Loại hợp đồng:</b> {{ currentContract.type }}</div>
            <div><b>Người rà soát:</b> Chuyên viên Pháp chế & Tuân thủ</div>
            <div><b>Ngày rà soát:</b> {{ new Date().toLocaleDateString('vi-VN') }}</div>
            <div>
              <b>Điểm số tuân thủ:</b>
              <span :style="{ color: stats.color, fontWeight: '700' }">
                {{ stats.score }}% ({{ stats.statusText }})
              </span>
            </div>
          </div>

          <div class="report-section">
            <h3>1. Kết quả kiểm tra tổng hợp</h3>
            <ul>
              <li>Tổng số tiêu chí kiểm tra: <b>{{ stats.total }}</b></li>
              <li class="text-success">Số tiêu chí Đạt: <b>{{ stats.passCount }}</b></li>
              <li class="text-warning">Số tiêu chí Cần xem xét / Bổ sung: <b>{{ stats.warningCount }}</b></li>
              <li class="text-danger">Số tiêu chí Không đạt / Vi phạm: <b>{{ stats.failCount }}</b></li>
            </ul>
          </div>

          <div class="report-section">
            <h3>2. Ý kiến và đề xuất của chuyên viên pháp chế</h3>
            <textarea
              v-model="generalNote"
              :disabled="!canEditLegal"
              @change="saveCurrentEvaluation"
              rows="3"
              class="report-textarea"
              placeholder="Nhập khuyến nghị tổng thể cho ban lãnh đạo hoặc đội ngũ đàm phán..."
            ></textarea>
          </div>

          <div class="report-section">
            <h3>3. Danh sách các điểm cần khắc phục trước khi ký</h3>
            <div class="issues-list">
              <template v-for="c in criteria" :key="c.id">
                <div
                  v-if="evaluations[c.id]?.status === 'warning' || evaluations[c.id]?.status === 'fail'"
                  class="issue-item"
                  :class="evaluations[c.id]?.status === 'fail' ? 'issue-fail' : 'issue-warn'"
                >
                  <div class="issue-title">
                    <b>[{{ c.id }}] {{ c.title }}</b> —
                    <span>{{ evaluations[c.id]?.status === 'fail' ? 'KHÔNG ĐẠT' : 'CẦN LƯU Ý' }}</span>
                  </div>
                  <div class="issue-evidence">
                    <i>Ghi chú / Dẫn chứng:</i> {{ evaluations[c.id]?.evidence || 'Chưa ghi rõ dẫn chứng cụ thể.' }}
                  </div>
                  <div class="issue-law">
                    <small>Căn cứ: {{ c.lawReference }}</small>
                  </div>
                </div>
              </template>
              <p v-if="stats.warningCount === 0 && stats.failCount === 0" class="muted">
                Hợp đồng không có điểm cảnh báo hay vi phạm nào. Đủ điều kiện tiến hành phê duyệt.
              </p>
            </div>
          </div>
        </div>

        <div class="form-actions">
          <button class="button secondary" @click="reportModalOpen = false">Đóng</button>
          <button class="button primary" @click="downloadComplianceReport">
            <Download :size="16" /> Lưu biên bản
          </button>
        </div>
      </div>
    </div>
    </Teleport>

    <!-- Modal thêm tiêu chí mới -->
    <Teleport to="body">
      <div v-if="newCriteriaModalOpen" class="modal-backdrop" @click.self="newCriteriaModalOpen = false">
      <div class="modal">
        <div class="section-head">
          <div>
            <span class="eyebrow">CẤU HÌNH TIÊU CHÍ TUÂN THỦ</span>
            <h2>Thêm tiêu chí tuân thủ mới</h2>
          </div>
          <button class="icon-button" @click="newCriteriaModalOpen = false">✕</button>
        </div>

        <form @submit.prevent="addCustomCriteria">
          <label>
            <span>Tên tiêu chí kiểm tra:</span>
            <input v-model="newCriteria.title" required placeholder="Ví dụ: Quy định thời hạn bảo hành phần mềm..." />
          </label>

          <div class="form-grid">
            <label>
              <span>Nhóm tiêu chí:</span>
              <select v-model="newCriteria.categoryId">
                <option v-for="cat in complianceCategories" :key="cat.id" :value="cat.id">
                  {{ cat.name }}
                </option>
              </select>
            </label>
            <label>
              <span>Mức độ ưu tiên:</span>
              <select v-model="newCriteria.importance">
                <option value="Bắt buộc">Bắt buộc</option>
                <option value="Quan trọng">Quan trọng</option>
                <option value="Khuyến nghị">Khuyến nghị</option>
              </select>
            </label>
          </div>

          <label>
            <span>Căn cứ pháp lý / Quy chuẩn:</span>
            <input v-model="newCriteria.lawReference" placeholder="Ví dụ: Điều 518 Bộ luật Dân sự 2015..." />
          </label>

          <label>
            <span>Mô tả chi tiết nội dung cần kiểm tra:</span>
            <textarea v-model="newCriteria.description" rows="2" placeholder="Giải thích yêu cầu cần đáp ứng..."></textarea>
          </label>

          <label>
            <span>Từ khóa quét tự động (phân tách bởi dấu phẩy):</span>
            <input v-model="newCriteria.keywords" placeholder="Ví dụ: bảo hành, sửa lỗi, 12 tháng, bảo trì" />
          </label>

          <div class="form-actions">
            <button type="button" class="button secondary" @click="newCriteriaModalOpen = false">Hủy</button>
            <button type="submit" class="button primary" :disabled="isAddingCriteria">
              {{ isAddingCriteria ? 'Đang lưu...' : 'Lưu tiêu chí' }}
            </button>
          </div>
        </form>
      </div>
    </div>
    </Teleport>

    <ConfirmModal
      :open="confirmState.open"
      :title="confirmState.mode === 'delete-criteria' ? 'Xóa tiêu chí tuân thủ?' : 'Xóa đánh giá tuân thủ?'"
      :message="
        confirmState.mode === 'delete-criteria'
          ? `Xóa tiêu chí ${confirmState.criteriaItem?.id} (${confirmState.criteriaItem?.title}) khỏi PostgreSQL?`
          : 'Xóa toàn bộ kết quả đánh giá tuân thủ của hợp đồng này trên PostgreSQL?'
      "
      :confirm-text="confirmState.mode === 'delete-criteria' ? 'Xóa tiêu chí' : 'Xóa đánh giá'"
      danger
      :loading="confirmState.loading"
      @confirm="handleConfirmAction"
      @cancel="confirmState.open = false"
    />
  </div>
</template>

<style scoped>
.compliance-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.wf-intro-panel {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-left: 4px solid #b37728;
}

.wf-badge-tag {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: rgba(245, 158, 11, 0.14);
  color: #d97706;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 700;
  margin-bottom: 8px;
}

.wf-code {
  background: #d97706;
  color: #ffffff;
  padding: 2px 6px;
  border-radius: 4px;
}

.wf-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.auto-scan-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  background: var(--color-primary-light);
  border: 1px solid rgba(59, 130, 246, 0.35);
  color: var(--color-primary);
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 12px;
  margin-bottom: 16px;
}

.api-error-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.32);
  color: var(--color-accent-rose);
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 12px;
  margin-bottom: 12px;
}

.compliance-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 15px;
  margin-top: 18px;
}

.kpi-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.kpi-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 10px;
  font-weight: 600;
  color: #7b889b;
  letter-spacing: 0.5px;
}

.kpi-value {
  font-size: 26px;
  font-weight: 700;
  color: var(--color-text-main);
  line-height: 1.2;
}

.kpi-value small {
  font-size: 14px;
  color: #8b98aa;
  font-weight: 500;
  display: inline;
}

.kpi-status {
  font-size: 11px;
  font-weight: 600;
}

.kpi-desc {
  font-size: 10px;
  color: #8592a6;
  line-height: 1.4;
}

.progress-bar-bg {
  width: 100%;
  height: 6px;
  background: var(--color-border);
  border-radius: 3px;
  overflow: hidden;
  margin-top: 4px;
}

.progress-bar-fill {
  height: 100%;
  transition: width 0.3s ease;
}

.controls-bar {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.contract-selector-wrap {
  display: flex;
  align-items: center;
  gap: 15px;
  flex-wrap: wrap;
}

.contract-selector-wrap label {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
}

.contract-select {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-main);
  padding: 8px 12px;
  min-width: 280px;
}

.contract-summary-pill {
  font-size: 11px;
  background: rgba(255, 255, 255, 0.05);
  padding: 4px 10px;
  border-radius: 6px;
  color: var(--color-text-muted);
}

.filter-actions-row {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
}

.filter-actions-row .search {
  flex: 1;
  min-width: 240px;
}

.status-select {
  font-size: 11px;
}

.small-btn {
  padding: 6px 12px;
  min-height: 36px;
}

.category-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  border-top: 1px solid var(--color-border);
  padding-top: 12px;
}

.category-tabs button {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid var(--color-border);
  border-radius: 6px;
  padding: 6px 12px;
  font-size: 11px;
  color: var(--color-text-muted);
  transition: all 0.2s ease;
}

.category-tabs button.active {
  background: #2864dd;
  color: white;
  border-color: #2864dd;
  font-weight: 600;
}

.checklist-container {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.criteria-card {
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
  border-left: 4px solid var(--color-border);
}

.criteria-card.status-pass {
  border-left-color: #16a34a;
}

.criteria-card.status-warning {
  border-left-color: #d97706;
}

.criteria-card.status-fail {
  border-left-color: #e11d48;
}

.criteria-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 10px;
}

.criteria-meta {
  display: flex;
  align-items: center;
  gap: 8px;
}

.criteria-id {
  font-size: 11px;
  font-weight: 700;
  background: var(--color-primary-light);
  color: var(--color-primary);
  padding: 3px 8px;
  border-radius: 5px;
}

.criteria-importance {
  font-size: 10px;
  padding: 2px 7px;
  border-radius: 4px;
  font-weight: 600;
}

.tag-mandatory {
  background: rgba(239, 68, 68, 0.15);
  color: #ef4444;
}

.tag-important {
  background: rgba(245, 158, 11, 0.15);
  color: #d97706;
}

.criteria-cat {
  font-size: 10px;
  color: #8391a4;
}

.status-btn-group {
  display: inline-flex;
  gap: 5px;
  background: rgba(255, 255, 255, 0.04);
  padding: 4px;
  border-radius: 8px;
}

.status-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 0;
  background: transparent;
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 500;
  color: #64748b;
  transition: all 0.15s ease;
}

.status-btn.pass.selected {
  background: #16a34a;
  color: white;
  font-weight: 600;
}

.status-btn.warning.selected {
  background: #d97706;
  color: white;
  font-weight: 600;
}

.status-btn.fail.selected {
  background: #e11d48;
  color: white;
  font-weight: 600;
}

.status-btn.pending.selected {
  background: #94a3b8;
  color: white;
  font-weight: 600;
}

.criteria-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-main);
  margin: 0 0 4px;
}

.criteria-desc {
  font-size: 12px;
  color: var(--color-text-muted);
  margin: 0 0 8px;
}

.law-ref {
  font-size: 11px;
  color: var(--color-primary);
  background: var(--color-primary-light);
  padding: 6px 10px;
  border-radius: 6px;
  display: inline-block;
  margin-bottom: 12px;
}

.evidence-box label {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.evidence-label {
  font-size: 10px;
  font-weight: 600;
  color: #64748b;
  display: flex;
  align-items: center;
  gap: 5px;
}

.evidence-box textarea {
  font-size: 11px;
  line-height: 1.6;
  background: var(--color-input-bg);
}

.text-success { color: #16a34a; }
.text-warning { color: #d97706; }
.text-danger { color: #e11d48; }

.empty-state {
  text-align: center;
  padding: 40px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.report-modal {
  max-width: 750px;
}

.report-meta-box {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  padding: 14px 18px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 16px;
  font-size: 11px;
  margin-bottom: 16px;
}

.report-section {
  margin-bottom: 18px;
}

.report-section h3 {
  font-size: 13px;
  color: var(--color-text-main);
  margin-bottom: 8px;
}

.report-section ul {
  margin: 0;
  padding-left: 20px;
  font-size: 11px;
  line-height: 1.8;
}

.report-textarea {
  width: 100%;
  font-size: 11px;
}

.issues-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.issue-item {
  border-radius: 6px;
  padding: 10px 12px;
  font-size: 11px;
}

.issue-fail {
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.3);
  color: #f87171;
}

.issue-warn {
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.3);
  color: #fbbf24;
}

.issue-title {
  margin-bottom: 4px;
}

.issue-evidence {
  font-size: 10px;
  margin-bottom: 4px;
}

@media (max-width: 900px) {
  .compliance-kpi-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 600px) {
  .compliance-kpi-grid {
    grid-template-columns: 1fr;
  }
  .criteria-top {
    flex-direction: column;
    align-items: flex-start;
  }
  .status-btn-group {
    width: 100%;
    justify-content: space-between;
  }
}
</style>
