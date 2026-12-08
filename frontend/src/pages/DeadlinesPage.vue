<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import {
  CalendarClock,
  Clock,
  Calendar,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  Search,
  Plus,
  Sparkles,
  Download,
  RefreshCw,
  Building2,
  DollarSign,
  FileText,
  UserCheck,
  Edit2,
  Trash2,
  Mail,
  FolderOpen
} from 'lucide-vue-next';
import ConfirmModal from '../components/ConfirmModal.vue';
import Flow4NavBar from '../components/Flow4NavBar.vue';
import {
  obligationTypes,
  calculateDaysRemaining,
  evaluateObligationUrgency,
  autoExtractObligationsFromContract
} from '../data/deadlines.js';
import { apiRequest, executeWorkflow, canEditFinance } from '../utils/apiClient.js';
import { downloadTextFile } from '../utils/n8nClient.js';

const props = defineProps({
  contracts: {
    type: Array,
    default: () => []
  },
  today: {
    type: String,
    default: () => new Date().toISOString().slice(0, 10)
  }
});

const emit = defineEmits(['open-contract', 'navigate']);

// PostgreSQL Single Source of Truth
const obligations = ref([]);
const isLoadingObligations = ref(false);
const obligationsError = ref('');
const actionError = ref('');

// Bộ lọc
const selectedContractFilter = ref('all');
const selectedTypeFilter = ref('all');
const selectedStatusFilter = ref('all');
const selectedPartyFilter = ref('all');
const searchQuery = ref('');

// Trạng thái modal & thông báo
const addModalOpen = ref(false);
const editModalOpen = ref(false);
const isSavingEdit = ref(false);
const isCreatingObligation = ref(false);
const exportModalOpen = ref(false);
const autoExtractNotice = ref('');
const extractError = ref('');
const isExtracting = ref(false);
const isSendingReminder = ref(false);
const emailStorageKey = 'legalflow-alert-email-v1';
const recipientEmail = ref(localStorage.getItem(emailStorageKey) || '');

const confirmDeleteState = ref({
  open: false,
  target: null,
  loading: false,
});

// Form thêm nghĩa vụ mới
const newObligation = ref({
  contractId: props.contracts.length > 0 ? props.contracts[0].id : '',
  type: 'payment',
  title: '',
  dueDate: '',
  responsibleParty: 'internal',
  responsiblePartyName: 'Bên mình (Bộ phận chuyên môn)',
  clauseRef: '',
  amount: '',
  notes: ''
});

// Form chỉnh sửa nghĩa vụ
const editingObligation = ref({
  id: '',
  contractId: '',
  contractTitle: '',
  type: 'payment',
  title: '',
  dueDate: '',
  responsibleParty: 'internal',
  responsiblePartyName: '',
  clauseRef: '',
  amount: '',
  notes: ''
});

watch(() => props.contracts, (newList) => {
  if (newList && newList.length > 0 && !newObligation.value.contractId) {
    newObligation.value.contractId = newList[0].id;
  }
}, { immediate: true });

function saveRecipientEmail() {
  try {
    localStorage.setItem(emailStorageKey, recipientEmail.value.trim());
  } catch {}
}

// Đồng bộ trực tiếp từ PostgreSQL (danh sách rỗng [] vẫn cập nhật về [])
async function syncFromBackend(silent = false) {
  if (!silent) {
    isLoadingObligations.value = true;
    obligationsError.value = '';
  }
  try {
    const dbRows = await apiRequest('/api/obligations');
    obligations.value = Array.isArray(dbRows) ? dbRows : [];
    obligationsError.value = '';
  } catch (err) {
    if (!silent) {
      obligationsError.value = err.message || 'Không thể tải danh sách nghĩa vụ từ PostgreSQL.';
    }
  } finally {
    if (!silent) {
      isLoadingObligations.value = false;
    }
  }
}

let deadlinePollTimer = null;
onMounted(() => {
  syncFromBackend();
  deadlinePollTimer = setInterval(() => syncFromBackend(true), 8000);
});

onUnmounted(() => {
  if (deadlinePollTimer) clearInterval(deadlinePollTimer);
});

// Đánh dấu hoàn thành / chưa hoàn thành trực tiếp trên PostgreSQL
async function toggleCompleted(obl) {
  if (!canEditFinance.value) return;
  actionError.value = '';
  const prevStatus = obl.status;
  const prevCompletedAt = obl.completedAt;
  const newStatus = obl.status === 'completed' ? 'pending' : 'completed';
  const completedDate = newStatus === 'completed' ? props.today : null;

  obl.status = newStatus;
  obl.completedAt = completedDate;

  try {
    await apiRequest(`/api/obligations/${encodeURIComponent(obl.id)}`, {
      method: 'PATCH',
      body: {
        status: newStatus,
        completedAt: completedDate
      }
    });
    await syncFromBackend(true);
  } catch (err) {
    obl.status = prevStatus;
    obl.completedAt = prevCompletedAt;
    actionError.value = `Không thể cập nhật trạng thái nghĩa vụ: ${err.message}`;
  }
}

// Mở modal sửa đầy đủ
function openEditObligation(obl) {
  if (!canEditFinance.value) return;
  actionError.value = '';
  editingObligation.value = {
    id: obl.id,
    contractId: obl.contractId || '',
    contractTitle: obl.contractTitle || '',
    type: obl.type || 'payment',
    title: obl.title || '',
    dueDate: obl.dueDate || '',
    responsibleParty: obl.responsibleParty || 'internal',
    responsiblePartyName: obl.responsiblePartyName || '',
    clauseRef: obl.clauseRef || '',
    amount: obl.amount || '',
    notes: obl.notes || '',
  };
  editModalOpen.value = true;
}

async function saveEditedObligation() {
  if (!canEditFinance.value || isSavingEdit.value || !editingObligation.value.id) return;
  isSavingEdit.value = true;
  actionError.value = '';
  try {
    const nextUrgency = evaluateObligationUrgency({
      dueDate: editingObligation.value.dueDate,
      status: 'pending'
    }, props.today).urgency;

    await apiRequest(`/api/obligations/${encodeURIComponent(editingObligation.value.id)}`, {
      method: 'PATCH',
      body: {
        type: editingObligation.value.type,
        title: editingObligation.value.title.trim(),
        dueDate: editingObligation.value.dueDate,
        responsibleParty: editingObligation.value.responsibleParty,
        responsiblePartyName: editingObligation.value.responsiblePartyName.trim(),
        clauseRef: editingObligation.value.clauseRef.trim(),
        amount: editingObligation.value.amount.trim() || null,
        notes: editingObligation.value.notes.trim(),
        urgency: nextUrgency,
      }
    });
    editModalOpen.value = false;
    await syncFromBackend(true);
    autoExtractNotice.value = `Đã cập nhật mốc "${editingObligation.value.title}" trên PostgreSQL.`;
  } catch (err) {
    actionError.value = `Không thể lưu chỉnh sửa: ${err.message}`;
  } finally {
    isSavingEdit.value = false;
  }
}

function promptDeleteObligation(obl) {
  if (!canEditFinance.value) return;
  confirmDeleteState.value = {
    open: true,
    target: obl,
    loading: false,
  };
}

async function confirmDeleteObligation() {
  const target = confirmDeleteState.value.target;
  if (!target || !canEditFinance.value) return;
  confirmDeleteState.value.loading = true;
  actionError.value = '';
  try {
    await apiRequest(`/api/obligations/${encodeURIComponent(target.id)}`, {
      method: 'DELETE',
    });
    obligations.value = obligations.value.filter(o => o.id !== target.id);
    confirmDeleteState.value.open = false;
    autoExtractNotice.value = `Đã xóa mốc "${target.title}" khỏi PostgreSQL.`;
  } catch (err) {
    actionError.value = `Xóa mốc thất bại: ${err.message}`;
  } finally {
    confirmDeleteState.value.loading = false;
  }
}

// Tự động quét và trích xuất mốc hạn qua n8n WF11 (không ngụy tạo thành công khi lỗi)
async function runAutoExtract() {
  if (isExtracting.value || !canEditFinance.value) return;
  if (!props.contracts.length) {
    extractError.value = 'Chưa có hợp đồng nào trong hệ thống để bóc tách thời hạn.';
    return;
  }
  isExtracting.value = true;
  extractError.value = '';
  actionError.value = '';
  autoExtractNotice.value = 'Đang gửi hợp đồng qua WF11 để AI bóc tách các mốc thời hạn & gia hạn...';

  try {
    const res = await executeWorkflow('WF11', {
      contracts: props.contracts,
      today: props.today,
      recipientEmail: recipientEmail.value.trim() || undefined
    });

    if (res && Array.isArray(res.obligations)) {
      await syncFromBackend(true);
      let addedCount = 0;
      for (const item of res.obligations) {
        const exists = obligations.value.some(
          o => o.contractId === item.contractId && o.title.toLowerCase() === String(item.title || '').toLowerCase()
        );
        if (!exists && item.title && item.dueDate) {
          await apiRequest('/api/obligations', {
            method: 'POST',
            body: {
              contractId: item.contractId,
              type: item.type || 'compliance',
              title: item.title,
              dueDate: item.dueDate,
              responsibleParty: item.responsibleParty || 'internal',
              responsiblePartyName: item.responsiblePartyName || 'Pháp chế / Nghiệp vụ',
              clauseRef: item.clauseRef || 'Trích xuất tự động WF11',
              amount: item.amount || null,
              notes: item.notes || '',
            }
          });
          addedCount++;
        }
      }
      await syncFromBackend(true);
      autoExtractNotice.value = addedCount > 0
        ? `WF11 hoàn tất: đã lưu thêm ${addedCount} mốc thời hạn mới vào PostgreSQL.`
        : `WF11 đã đối soát ${res.obligations.length} mốc hạn (toàn bộ đã có trên PostgreSQL).`;
    } else {
      throw new Error('Workflow WF11 không trả về mảng obligations hợp lệ.');
    }
  } catch (err) {
    autoExtractNotice.value = '';
    extractError.value = `WF11 bóc tách tự động chưa thực thi thành công: ${err.message}.`;
  } finally {
    isExtracting.value = false;
  }
}

async function runLocalDeadlineScan() {
  if (!canEditFinance.value || isExtracting.value) return;
  isExtracting.value = true;
  extractError.value = '';
  try {
    const extractedAll = [];
    props.contracts.forEach(contract => {
      extractedAll.push(...autoExtractObligationsFromContract(contract));
    });
    let addedCount = 0;
    for (const item of extractedAll) {
      const exists = obligations.value.some(
        o => o.contractId === item.contractId && o.title.toLowerCase() === String(item.title || '').toLowerCase()
      );
      if (!exists && item.dueDate) {
        await apiRequest('/api/obligations', {
          method: 'POST',
          body: {
            contractId: item.contractId,
            type: item.type || 'payment',
            title: item.title,
            dueDate: item.dueDate,
            responsibleParty: item.responsibleParty || 'internal',
            responsiblePartyName: item.responsiblePartyName || 'Bên mình',
            clauseRef: item.clauseRef || 'Đối chiếu từ khóa cục bộ',
            amount: item.amount || null,
            notes: `[Đối chiếu từ khóa cục bộ] ${item.notes || ''}`.trim(),
          }
        });
        addedCount++;
      }
    }
    await syncFromBackend(true);
    autoExtractNotice.value = addedCount > 0
      ? `Đã đối chiếu cục bộ và lưu ${addedCount} mốc hạn tham khảo vào PostgreSQL (cần kiểm chứng lại).`
      : 'Đối chiếu cục bộ không phát hiện thêm mốc hạn nào chưa có trên PostgreSQL.';
  } catch (err) {
    actionError.value = `Lỗi lưu kết quả đối chiếu cục bộ: ${err.message}`;
  } finally {
    isExtracting.value = false;
  }
}

// Gửi email nhắc hạn qua n8n WF12
async function sendDeadlineReminders() {
  if (!canEditFinance.value) return;
  const email = recipientEmail.value.trim();
  if (!email) {
    actionError.value = 'Vui lòng nhập Email người nhận nhắc hạn trước khi gửi.';
    return;
  }
  saveRecipientEmail();
  actionError.value = '';

  const urgentAndRenewal = obligations.value.filter(o => {
    if (o.status === 'completed') return false;
    const days = calculateDaysRemaining(o.dueDate, props.today);
    return days <= 7 || (o.type === 'renewal' && days <= 30);
  });

  if (!urgentAndRenewal.length) {
    autoExtractNotice.value = 'Hiện chưa có mốc quá hạn, sắp đến hạn (≤ 7 ngày) hoặc hạn gia hạn (≤ 30 ngày) cần nhắc.';
    return;
  }

  isSendingReminder.value = true;
  autoExtractNotice.value = `Đang gửi thông báo nhắc ${urgentAndRenewal.length} mốc hạn qua WF12 tới ${email}...`;

  try {
    const res = await executeWorkflow('WF12', {
      source: 'deadline_reminder',
      sendEmail: true,
      recipientEmail: email,
      contracts: props.contracts,
      obligations: urgentAndRenewal,
      today: props.today
    });
    const mailInfo = res?.emailNotification;
    if (mailInfo?.sent) {
      autoExtractNotice.value = `Đã gửi Email nhắc ${urgentAndRenewal.length} mốc hạn & gia hạn tới ${email}!`;
    } else {
      autoExtractNotice.value = `WF12 đã xử lý nhắc ${urgentAndRenewal.length} mốc hạn. (${mailInfo?.reason || 'Chưa cấu hình SMTP gửi mail trên n8n'}).`;
    }
  } catch (err) {
    autoExtractNotice.value = '';
    actionError.value = `Không gửi được thông báo qua WF12: ${err.message}.`;
  } finally {
    isSendingReminder.value = false;
  }
}

function downloadScheduleCsv() {
  const header = ['Ma', 'HopDong', 'DoiTac', 'LoaiNghiaVu', 'TieuDe', 'HanChot', 'BenThucHien', 'SoTien', 'TrangThai'];
  const rows = upcomingThirtyDays.value.map(o => [
    o.id,
    o.contractTitle,
    o.partner,
    o.type,
    o.title,
    o.dueDate,
    o.responsiblePartyName,
    o.amount || '',
    evaluateObligationUrgency(o, props.today).label
  ].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));

  downloadTextFile(
    `lich-nhac-han-${props.today}.csv`,
    '\uFEFF' + [header.join(','), ...rows].join('\n'),
    'text/csv;charset=utf-8'
  );
  exportModalOpen.value = false;
  autoExtractNotice.value = 'Đã tải xuống file lịch nhắc hạn (.CSV)!';
}

// Thêm mốc nghĩa vụ mới vào PostgreSQL
async function submitNewObligation() {
  if (!canEditFinance.value || isCreatingObligation.value) return;
  if (!newObligation.value.title.trim() || !newObligation.value.dueDate || !newObligation.value.contractId) return;

  isCreatingObligation.value = true;
  actionError.value = '';
  const contract = props.contracts.find(c => c.id === newObligation.value.contractId);

  try {
    const saved = await apiRequest('/api/obligations', {
      method: 'POST',
      body: {
        contractId: newObligation.value.contractId,
        type: newObligation.value.type,
        title: newObligation.value.title.trim(),
        dueDate: newObligation.value.dueDate,
        responsibleParty: newObligation.value.responsibleParty,
        responsiblePartyName: newObligation.value.responsibleParty === 'internal'
          ? (newObligation.value.responsiblePartyName.trim() || 'Bên mình')
          : (contract ? contract.partner : 'Đối tác'),
        clauseRef: newObligation.value.clauseRef.trim() || 'Theo thỏa thuận hợp đồng',
        amount: newObligation.value.amount.trim() || null,
        notes: newObligation.value.notes.trim()
      }
    });

    await syncFromBackend(true);
    addModalOpen.value = false;
    newObligation.value = {
      contractId: props.contracts.length > 0 ? props.contracts[0].id : '',
      type: 'payment',
      title: '',
      dueDate: '',
      responsibleParty: 'internal',
      responsiblePartyName: 'Bên mình (Bộ phận chuyên môn)',
      clauseRef: '',
      amount: '',
      notes: ''
    };
    autoExtractNotice.value = `Đã lưu mốc nghĩa vụ "${saved?.title || ''}" vào PostgreSQL!`;
  } catch (err) {
    actionError.value = `Không thể tạo mốc nghĩa vụ mới: ${err.message}`;
  } finally {
    isCreatingObligation.value = false;
  }
}

// Gia hạn thêm ngày trực tiếp trên PostgreSQL
async function extendDueDate(obl, daysToAdd = 7) {
  if (!canEditFinance.value) return;
  actionError.value = '';
  const parts = String(obl.dueDate || props.today).split('-').map(Number);
  const baseDate = parts.length === 3 && parts.every(n => !Number.isNaN(n))
    ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + daysToAdd))
    : new Date(Date.now() + daysToAdd * 86400000);

  const nextDueDate = baseDate.toISOString().slice(0, 10);
  const nextNotes = (obl.notes ? obl.notes + ' ' : '') + `[Đã gia hạn +${daysToAdd} ngày vào ${props.today}]`;
  const nextUrgency = evaluateObligationUrgency({ ...obl, dueDate: nextDueDate }, props.today).urgency;

  try {
    await apiRequest(`/api/obligations/${encodeURIComponent(obl.id)}`, {
      method: 'PATCH',
      body: {
        dueDate: nextDueDate,
        notes: nextNotes,
        urgency: nextUrgency
      }
    });
    await syncFromBackend(true);
    autoExtractNotice.value = `Đã gia hạn "${obl.title}" sang ngày ${nextDueDate} và lưu vào PostgreSQL.`;
  } catch (err) {
    actionError.value = `Không thể gia hạn mốc trên PostgreSQL: ${err.message}`;
  }
}

// Thống kê số lượng nghĩa vụ theo trạng thái thời hạn
const stats = computed(() => {
  let overdue = 0;
  let dueToday = 0;
  let dueSoon = 0;
  let inProgress = 0;
  let completed = 0;

  obligations.value.forEach(o => {
    if (o.status === 'completed') {
      completed++;
    } else {
      const days = calculateDaysRemaining(o.dueDate, props.today);
      if (days < 0) overdue++;
      else if (days === 0) dueToday++;
      else if (days <= 7) dueSoon++;
      else inProgress++;
    }
  });

  return {
    total: obligations.value.length,
    overdue,
    dueToday,
    dueSoon,
    urgentCount: overdue + dueToday + dueSoon,
    inProgress,
    completed
  };
});

// Danh sách sau khi lọc và sắp xếp theo độ khẩn cấp
const filteredObligations = computed(() => {
  return obligations.value
    .filter(o => {
      if (selectedContractFilter.value !== 'all' && o.contractId !== selectedContractFilter.value) {
        return false;
      }
      if (selectedTypeFilter.value !== 'all' && o.type !== selectedTypeFilter.value) {
        return false;
      }
      if (selectedPartyFilter.value !== 'all' && o.responsibleParty !== selectedPartyFilter.value) {
        return false;
      }
      if (selectedStatusFilter.value !== 'all') {
        const days = calculateDaysRemaining(o.dueDate, props.today);
        if (selectedStatusFilter.value === 'completed' && o.status !== 'completed') return false;
        if (selectedStatusFilter.value === 'overdue' && (o.status === 'completed' || days >= 0)) return false;
        if (selectedStatusFilter.value === 'due_soon' && (o.status === 'completed' || days < 0 || days > 7)) return false;
        if (selectedStatusFilter.value === 'pending' && o.status === 'completed') return false;
      }
      if (searchQuery.value.trim()) {
        const q = searchQuery.value.toLowerCase();
        const matchTitle = (o.title || '').toLowerCase().includes(q);
        const matchContract = (o.contractTitle || '').toLowerCase().includes(q);
        const matchPartner = (o.partner || '').toLowerCase().includes(q);
        const matchRef = (o.clauseRef || '').toLowerCase().includes(q);
        const matchNotes = (o.notes || '').toLowerCase().includes(q);
        if (!matchTitle && !matchContract && !matchPartner && !matchRef && !matchNotes) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === 'pending' ? -1 : 1;
      }
      return new Date(a.dueDate) - new Date(b.dueDate);
    });
});

function getContract(id) {
  return props.contracts.find(c => c.id === id);
}

const upcomingThirtyDays = computed(() => {
  return obligations.value
    .filter(o => o.status === 'pending')
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
});
</script>

<template>
  <div class="deadlines-page">
    <Flow4NavBar
      active="deadlines"
      @navigate="emit('navigate', $event)"
    />
    <!-- Header giới thiệu Thời hạn & Nghĩa vụ -->
    <section class="panel wf-intro-panel">
      <div class="section-head">
        <div>
          <div class="wf-badge-tag">
            <span class="wf-code">THỜI HẠN</span>
            <span>THEO DÕI NGHĨA VỤ & GIA HẠN HỢP ĐỒNG</span>
          </div>
          <h2>Theo dõi thời hạn hợp đồng và nghĩa vụ</h2>
          <p class="muted">
            Quản trị thời hạn hiệu lực, các mốc thanh toán, hạn bàn giao, nghiệm thu và kỳ gia hạn hợp đồng nhằm ngăn ngừa rủi ro vi phạm phạt hợp đồng.
          </p>
        </div>
        <div class="wf-actions">
          <button
            v-if="canEditFinance"
            class="button secondary"
            @click="runAutoExtract"
            :disabled="isExtracting || !contracts.length"
          >
            <Sparkles :size="16" /> {{ isExtracting ? 'Đang bóc tách AI...' : 'Bóc tách mốc hạn AI (WF11)' }}
          </button>
          <button class="button primary" @click="exportModalOpen = true" :disabled="!obligations.length">
            <Download :size="16" /> Xuất lịch nhắc hạn
          </button>
        </div>
      </div>

      <!-- Thanh gửi Email nhắc hạn & gia hạn -->
      <div v-if="canEditFinance" class="email-reminder-bar">
        <div class="email-input-group">
          <Mail :size="15" />
          <input
            v-model="recipientEmail"
            type="email"
            placeholder="Nhập email nhận thông báo nhắc hạn & gia hạn (vd: phapche@congty.vn)"
            @blur="saveRecipientEmail"
          />
        </div>
        <button
          class="button secondary small-btn"
          :disabled="isSendingReminder"
          @click="sendDeadlineReminders"
        >
          <Mail :size="14" /> {{ isSendingReminder ? 'Đang gửi nhắc hạn...' : 'Gửi nhắc hạn qua Email (WF12)' }}
        </button>
      </div>
      <p v-else class="muted" style="font-size: 11px; margin: 0 0 12px;">
        Chế độ chỉ xem: chỉ vai trò Pháp chế, Kế toán hoặc Quản trị viên mới có thể thêm, sửa hoặc xóa nghĩa vụ.
      </p>

      <!-- Thông báo Auto-Extract & Lỗi -->
      <div v-if="autoExtractNotice" class="auto-scan-banner">
        <Sparkles :size="16" />
        <span>{{ autoExtractNotice }}</span>
      </div>
      <div v-if="extractError" class="api-error-banner" role="alert">
        <div style="display:flex;align-items:center;gap:8px;flex:1;">
          <AlertTriangle :size="16" />
          <span>{{ extractError }}</span>
        </div>
        <button
          v-if="canEditFinance && contracts.length"
          type="button"
          class="button secondary small-btn"
          :disabled="isExtracting"
          @click="runLocalDeadlineScan"
        >
          Quét từ khóa cục bộ (tham khảo)
        </button>
      </div>
      <div v-if="actionError || obligationsError" class="api-error-banner" role="alert">
        <span>{{ actionError || obligationsError }}</span>
        <button type="button" class="text-button" @click="syncFromBackend()">
          <RefreshCw :size="13" /> Thử lại
        </button>
      </div>

      <!-- Thẻ KPI thời hạn -->
      <div class="deadline-kpi-grid">
        <div class="kpi-card" :class="{ 'has-overdue': stats.overdue > 0 }">
          <div class="kpi-header">
            <span>QUÁ HẠN (CẦN XỬ LÝ GẤP)</span>
            <AlertCircle :size="19" class="text-danger" />
          </div>
          <div class="kpi-value text-danger">{{ stats.overdue }}</div>
          <div class="kpi-desc">Mốc nghĩa vụ đã vượt ngày đến hạn, có nguy cơ phạt vi phạm</div>
        </div>

        <div class="kpi-card" :class="{ 'has-soon': stats.dueSoon > 0 }">
          <div class="kpi-header">
            <span>ĐẾN HẠN TRONG 7 NGÀY</span>
            <Clock :size="19" class="text-warning" />
          </div>
          <div class="kpi-value text-warning">{{ stats.dueSoon + stats.dueToday }}</div>
          <div class="kpi-desc">Cần chuẩn bị nghiệm thu, chứng từ hóa đơn hoặc chuyển tiền</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-header">
            <span>ĐANG TRONG HẠN THEO DÕI</span>
            <Calendar :size="19" class="text-info" />
          </div>
          <div class="kpi-value text-info">{{ stats.inProgress }}</div>
          <div class="kpi-desc">Các mốc hạn trong tương lai theo kế hoạch thực hiện</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-header">
            <span>ĐÃ HOÀN THÀNH</span>
            <CheckCircle2 :size="19" class="text-success" />
          </div>
          <div class="kpi-value text-success">{{ stats.completed }} <small>/ {{ stats.total }}</small></div>
          <div class="kpi-desc">Nghĩa vụ đã hoàn tất nghiệm thu hoặc thanh toán</div>
        </div>
      </div>
    </section>

    <!-- Thanh công cụ lọc và điều khiển -->
    <div class="controls-bar panel">
      <div class="filter-row-top">
        <!-- Tìm kiếm -->
        <label class="search">
          <Search :size="17" />
          <input v-model="searchQuery" placeholder="Tìm mốc nghĩa vụ, hợp đồng, đối tác, điều khoản..." />
        </label>

        <!-- Lọc theo hợp đồng -->
        <select v-model="selectedContractFilter" class="filter-select">
          <option value="all">Tất cả hợp đồng ({{ contracts.length }})</option>
          <option v-for="c in contracts" :key="c.id" :value="c.id">
            {{ c.title }}
          </option>
        </select>

        <!-- Lọc theo trạng thái thời hạn -->
        <select v-model="selectedStatusFilter" class="filter-select">
          <option value="all">Tất cả trạng thái ({{ obligations.length }})</option>
          <option value="overdue">Quá hạn ({{ stats.overdue }})</option>
          <option value="due_soon">Sắp đến hạn ≤ 7 ngày ({{ stats.dueSoon + stats.dueToday }})</option>
          <option value="pending">Chưa hoàn thành ({{ stats.total - stats.completed }})</option>
          <option value="completed">Đã hoàn thành ({{ stats.completed }})</option>
        </select>

        <button
          v-if="canEditFinance"
          class="button secondary small-btn"
          :disabled="!contracts.length"
          @click="addModalOpen = true"
        >
          <Plus :size="15" /> Thêm mốc nghĩa vụ
        </button>

        <button class="icon-button" title="Làm mới dữ liệu từ PostgreSQL" @click="syncFromBackend()">
          <RefreshCw :size="17" :class="{ 'spin-icon': isLoadingObligations }" />
        </button>
      </div>

      <!-- Tab lọc theo Loại nghĩa vụ -->
      <div class="type-filter-pills">
        <button
          class="pill-btn"
          :class="{ active: selectedTypeFilter === 'all' }"
          @click="selectedTypeFilter = 'all'"
        >
          Tất cả loại ({{ obligations.length }})
        </button>
        <button
          v-for="t in obligationTypes"
          :key="t.id"
          class="pill-btn"
          :class="{ active: selectedTypeFilter === t.id }"
          @click="selectedTypeFilter = t.id"
        >
          <span class="type-dot" :style="{ background: t.color }"></span>
          {{ t.name }}
        </button>
      </div>
    </div>

    <!-- Danh sách mốc hạn & nghĩa vụ (Obligation Cards) -->
    <div class="obligations-list">
      <div v-if="isLoadingObligations && !obligations.length" class="panel empty-state">
        <RefreshCw :size="26" class="spin-icon" />
        <p class="muted">Đang tải danh sách nghĩa vụ từ PostgreSQL...</p>
      </div>
      <div v-else-if="!filteredObligations.length" class="panel empty-state">
        <CalendarClock :size="34" class="text-warning" />
        <h3>{{ obligations.length ? 'Không tìm thấy mốc nghĩa vụ phù hợp' : 'Chưa có mốc nghĩa vụ nào trong PostgreSQL' }}</h3>
        <p class="muted">
          {{
            obligations.length
              ? 'Hãy thay đổi từ khóa hoặc bộ lọc hiện tại.'
              : 'Nhấn "Thêm mốc nghĩa vụ" hoặc chạy WF11 để bóc tách thời hạn từ hợp đồng.'
          }}
        </p>
      </div>

      <article
        v-for="obl in filteredObligations"
        :key="obl.id"
        class="panel obl-card"
        :class="{
          'is-overdue': obl.status !== 'completed' && calculateDaysRemaining(obl.dueDate, today) < 0,
          'is-due-soon': obl.status !== 'completed' && calculateDaysRemaining(obl.dueDate, today) >= 0 && calculateDaysRemaining(obl.dueDate, today) <= 7,
          'is-completed': obl.status === 'completed'
        }"
      >
        <div class="obl-card-top">
          <div class="obl-main-info">
            <!-- Nút checkbox đánh dấu hoàn thành nhanh -->
            <button
              class="check-toggle"
              :class="{ checked: obl.status === 'completed' }"
              :disabled="!canEditFinance"
              @click="toggleCompleted(obl)"
              :title="obl.status === 'completed' ? 'Bấm để đánh dấu chưa xong' : 'Bấm để đánh dấu đã hoàn thành'"
            >
              <CheckCircle2 v-if="obl.status === 'completed'" :size="20" />
              <div v-else class="check-box"></div>
            </button>

            <div>
              <div class="obl-tag-row">
                <span class="obl-id">{{ obl.id }}</span>
                <span
                  class="obl-type-tag"
                  :style="{
                    color: obligationTypes.find(t => t.id === obl.type)?.color || '#555',
                    backgroundColor: (obligationTypes.find(t => t.id === obl.type)?.color || '#555') + '15'
                  }"
                >
                  {{ obligationTypes.find(t => t.id === obl.type)?.name }}
                </span>
                <span class="party-tag" :class="obl.responsibleParty === 'internal' ? 'party-internal' : 'party-partner'">
                  {{ obl.responsibleParty === 'internal' ? 'Phía mình thực hiện' : 'Đối tác thực hiện' }}
                </span>
              </div>
              <h3 class="obl-title" :class="{ 'text-crossed': obl.status === 'completed' }">
                {{ obl.title }}
              </h3>
            </div>
          </div>

          <!-- Huy hiệu trạng thái ngày (Urgency Badge) -->
          <div class="obl-urgency-wrap">
            <span
              class="urgency-badge"
              :style="{
                color: evaluateObligationUrgency(obl, today).color,
                background: evaluateObligationUrgency(obl, today).bg
              }"
            >
              <Clock :size="13" />
              <b>{{ evaluateObligationUrgency(obl, today).label }}</b>
            </span>
          </div>
        </div>

        <div class="obl-details-grid">
          <div class="detail-item">
            <span class="detail-label"><Building2 :size="13" /> Hợp đồng liên quan:</span>
            <span class="detail-val">
              <b>{{ obl.contractTitle }}</b> ({{ obl.partner }})
            </span>
          </div>

          <div class="detail-item">
            <span class="detail-label"><Calendar :size="13" /> Hạn chót (Deadline):</span>
            <span class="detail-val deadline-date">
              <b>{{ obl.dueDate }}</b>
              <small class="days-hint">({{ evaluateObligationUrgency(obl, today).daysText }})</small>
            </span>
          </div>

          <div v-if="obl.amount" class="detail-item">
            <span class="detail-label"><DollarSign :size="13" /> Giá trị / Số tiền:</span>
            <span class="detail-val text-primary font-bold">{{ obl.amount }}</span>
          </div>

          <div class="detail-item">
            <span class="detail-label"><UserCheck :size="13" /> Đơn vị chịu trách nhiệm:</span>
            <span class="detail-val">{{ obl.responsiblePartyName }}</span>
          </div>

          <div class="detail-item">
            <span class="detail-label"><FileText :size="13" /> Căn cứ điều khoản:</span>
            <span class="detail-val muted-text">{{ obl.clauseRef }}</span>
          </div>
        </div>

        <!-- Ghi chú thực hiện -->
        <div v-if="obl.notes" class="obl-notes-box">
          <small><b>Ghi chú thực hiện:</b> {{ obl.notes }}</small>
        </div>

        <!-- Nút hành động cho mốc -->
        <div class="obl-card-footer">
          <div class="footer-left">
            <span v-if="obl.completedAt" class="completed-timestamp">
              <CheckCircle2 :size="13" class="text-success" /> Hoàn tất ngày {{ obl.completedAt }}
            </span>
            <span v-else-if="calculateDaysRemaining(obl.dueDate, today) < 0" class="overdue-warning-text">
              <AlertTriangle :size="13" /> Cảnh báo: Quá hạn có thể phát sinh phạt vi phạm hợp đồng.
            </span>
          </div>

          <div class="footer-actions">
            <button
              v-if="obl.contractId"
              type="button"
              class="action-btn"
              title="Mở Không gian 13 phân hệ của hợp đồng này"
              @click="emit('open-contract', obl.contractId)"
            >
              <FolderOpen :size="13" /> Mở Không gian Hợp đồng
            </button>
            <template v-if="canEditFinance">
              <button
                class="action-btn"
                title="Chỉnh sửa thông tin nghĩa vụ"
                @click="openEditObligation(obl)"
              >
                <Edit2 :size="13" /> Sửa
              </button>
              <button
                v-if="obl.status !== 'completed'"
                class="action-btn"
                title="Gia hạn thêm 7 ngày"
                @click="extendDueDate(obl, 7)"
              >
                +7 ngày
              </button>
              <button
                v-if="obl.status !== 'completed'"
                class="action-btn"
                title="Gia hạn thêm 15 ngày"
                @click="extendDueDate(obl, 15)"
              >
                +15 ngày
              </button>
              <button class="action-btn text-danger" title="Xóa mốc" @click="promptDeleteObligation(obl)">
                <Trash2 :size="14" />
              </button>
            </template>
          </div>
        </div>
      </article>
    </div>

    <!-- Modal thêm mốc nghĩa vụ mới -->
    <Teleport to="body">
      <div v-if="addModalOpen" class="modal-backdrop" @click.self="addModalOpen = false">
        <div class="modal">
          <div class="section-head">
            <div>
              <span class="eyebrow">QUẢN LÝ NGHĨA VỤ HỢP ĐỒNG</span>
              <h2>Thêm mốc thời hạn & nghĩa vụ mới</h2>
            </div>
            <button class="icon-button" @click="addModalOpen = false">✕</button>
          </div>

          <form @submit.prevent="submitNewObligation">
            <label>
              <span>Hợp đồng liên quan:</span>
              <select v-model="newObligation.contractId" required>
                <option v-for="c in contracts" :key="c.id" :value="c.id">
                  {{ c.title }} ({{ c.partner }})
                </option>
              </select>
            </label>

            <label>
              <span>Tên nghĩa vụ / Công việc cần làm:</span>
              <input v-model="newObligation.title" required placeholder="Ví dụ: Thanh toán Đợt 2 (40%) sau nghiệm thu..." />
            </label>

            <div class="form-grid">
              <label>
                <span>Loại nghĩa vụ:</span>
                <select v-model="newObligation.type">
                  <option v-for="t in obligationTypes" :key="t.id" :value="t.id">
                    {{ t.name }}
                  </option>
                </select>
              </label>

              <label>
                <span>Ngày đến hạn (Deadline):</span>
                <input v-model="newObligation.dueDate" type="date" required />
              </label>
            </div>

            <div class="form-grid">
              <label>
                <span>Bên chịu trách nhiệm:</span>
                <select v-model="newObligation.responsibleParty">
                  <option value="internal">Bên mình (Nội bộ)</option>
                  <option value="partner">Bên đối tác</option>
                </select>
              </label>

              <label>
                <span>Số tiền / Giá trị (nếu có):</span>
                <input v-model="newObligation.amount" placeholder="Ví dụ: 120.000.000 VNĐ" />
              </label>
            </div>

            <label>
              <span>Đơn vị / Bộ phận cụ thể:</span>
              <input v-model="newObligation.responsiblePartyName" placeholder="Ví dụ: Phòng Kế toán / Ban IT..." />
            </label>

            <label>
              <span>Căn cứ điều khoản hợp đồng:</span>
              <input v-model="newObligation.clauseRef" placeholder="Ví dụ: Điều 4.2 Hợp đồng dịch vụ..." />
            </label>

            <label>
              <span>Ghi chú bổ sung:</span>
              <textarea v-model="newObligation.notes" rows="2" placeholder="Điều kiện thanh toán, tài liệu nghiệm thu cần kèm theo..."></textarea>
            </label>

            <div class="form-actions">
              <button type="button" class="button secondary" @click="addModalOpen = false">Hủy</button>
              <button type="submit" class="button primary" :disabled="isCreatingObligation">
                {{ isCreatingObligation ? 'Đang lưu...' : 'Lưu mốc nghĩa vụ' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- Modal chỉnh sửa nghĩa vụ -->
    <Teleport to="body">
      <div v-if="editModalOpen" class="modal-backdrop" @click.self="editModalOpen = false">
        <div class="modal">
          <div class="section-head">
            <div>
              <span class="eyebrow">CẬP NHẬT NGHĨA VỤ HỢP ĐỒNG</span>
              <h2>Chỉnh sửa mốc thời hạn</h2>
            </div>
            <button class="icon-button" @click="editModalOpen = false">✕</button>
          </div>

          <form @submit.prevent="saveEditedObligation">
            <label>
              <span>Hợp đồng liên quan:</span>
              <input :value="editingObligation.contractTitle || editingObligation.contractId" disabled />
            </label>

            <label>
              <span>Tên nghĩa vụ / Công việc cần làm:</span>
              <input v-model="editingObligation.title" required />
            </label>

            <div class="form-grid">
              <label>
                <span>Loại nghĩa vụ:</span>
                <select v-model="editingObligation.type">
                  <option v-for="t in obligationTypes" :key="t.id" :value="t.id">
                    {{ t.name }}
                  </option>
                </select>
              </label>

              <label>
                <span>Ngày đến hạn (Deadline):</span>
                <input v-model="editingObligation.dueDate" type="date" required />
              </label>
            </div>

            <div class="form-grid">
              <label>
                <span>Bên chịu trách nhiệm:</span>
                <select v-model="editingObligation.responsibleParty">
                  <option value="internal">Bên mình (Nội bộ)</option>
                  <option value="partner">Bên đối tác</option>
                </select>
              </label>

              <label>
                <span>Số tiền / Giá trị (nếu có):</span>
                <input v-model="editingObligation.amount" />
              </label>
            </div>

            <label>
              <span>Đơn vị / Bộ phận cụ thể:</span>
              <input v-model="editingObligation.responsiblePartyName" />
            </label>

            <label>
              <span>Căn cứ điều khoản hợp đồng:</span>
              <input v-model="editingObligation.clauseRef" />
            </label>

            <label>
              <span>Ghi chú thực hiện:</span>
              <textarea v-model="editingObligation.notes" rows="2"></textarea>
            </label>

            <div class="form-actions">
              <button type="button" class="button secondary" @click="editModalOpen = false">Hủy</button>
              <button type="submit" class="button primary" :disabled="isSavingEdit">
                {{ isSavingEdit ? 'Đang lưu...' : 'Lưu cập nhật' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- Modal xuất lịch nhắc hạn -->
    <Teleport to="body">
      <div v-if="exportModalOpen" class="modal-backdrop" @click.self="exportModalOpen = false">
        <div class="modal export-modal">
          <div class="section-head">
            <div>
              <span class="eyebrow">LEGALFLOW · BÁO CÁO THỜI HẠN</span>
              <h2>Lịch trình thời hạn & Nghĩa vụ hợp đồng</h2>
            </div>
            <button class="icon-button" @click="exportModalOpen = false">✕</button>
          </div>

          <div class="report-box">
            <p class="muted">
              Tổng hợp các mốc nghĩa vụ cần hoàn thành theo thứ tự thời gian để theo dõi và xử lý kịp thời.
            </p>

            <div class="report-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>HẠN CHÓT</th>
                    <th>NGHĨA VỤ</th>
                    <th>HỢP ĐỒNG</th>
                    <th>TRÁCH NHIỆM</th>
                    <th>TRẠNG THÁI</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in upcomingThirtyDays" :key="item.id">
                    <td><b>{{ item.dueDate }}</b></td>
                    <td>
                      <span>{{ item.title }}</span>
                      <small v-if="item.amount" class="text-primary">{{ item.amount }}</small>
                    </td>
                    <td>{{ item.contractTitle }}</td>
                    <td>{{ item.responsiblePartyName }}</td>
                    <td>
                      <span
                        class="badge"
                        :style="{
                          color: evaluateObligationUrgency(item, today).color,
                          background: evaluateObligationUrgency(item, today).bg
                        }"
                      >
                        {{ evaluateObligationUrgency(item, today).label }}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="form-actions">
            <button class="button secondary" @click="exportModalOpen = false">Đóng</button>
            <button class="button primary" @click="downloadScheduleCsv">
              <Download :size="16" /> Tải lịch (.CSV)
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <ConfirmModal
      :open="confirmDeleteState.open"
      title="Xóa mốc nghĩa vụ?"
      :message="confirmDeleteState.target ? `Xóa mốc '${confirmDeleteState.target.title}' khỏi PostgreSQL?` : ''"
      confirm-text="Xóa mốc"
      danger
      :loading="confirmDeleteState.loading"
      @confirm="confirmDeleteObligation"
      @cancel="confirmDeleteState.open = false"
    />
  </div>
</template>

<style scoped>
.deadlines-page {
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

.email-reminder-bar {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 14px;
  padding: 10px 12px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid var(--color-border);
  border-radius: 8px;
}

.email-input-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 240px;
  color: var(--color-text-muted);
}

.email-input-group input {
  flex: 1;
  background: transparent;
  border: 0;
  color: var(--color-text-main);
  font-size: 12px;
  outline: none;
}

.auto-scan-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  background: var(--color-primary-light);
  border: 1px solid rgba(59, 130, 246, 0.3);
  color: var(--color-primary);
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 12px;
  margin-bottom: 16px;
}

.deadline-kpi-grid {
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

.kpi-card.has-overdue {
  border-color: rgba(239, 68, 68, 0.4);
  background: rgba(239, 68, 68, 0.12);
}

.kpi-card.has-soon {
  border-color: rgba(245, 158, 11, 0.4);
  background: rgba(245, 158, 11, 0.12);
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
  line-height: 1.2;
}

.kpi-value small {
  font-size: 14px;
  color: #8b98aa;
  font-weight: 500;
  display: inline;
}

.kpi-desc {
  font-size: 10px;
  color: #8592a6;
  line-height: 1.4;
}

.controls-bar {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.filter-row-top {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
}

.filter-row-top .search {
  flex: 1;
  min-width: 240px;
}

.filter-select {
  font-size: 11px;
}

.small-btn {
  padding: 6px 12px;
  min-height: 36px;
}

.type-filter-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  border-top: 1px solid var(--color-border);
  padding-top: 12px;
}

.pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
  border-radius: 6px;
  padding: 6px 12px;
  font-size: 11px;
  color: var(--color-text-muted);
  transition: all 0.2s ease;
}

.pill-btn.active {
  background: #2864dd;
  color: white;
  border-color: #2864dd;
  font-weight: 600;
}

.type-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  display: inline-block;
}

.obligations-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.obl-card {
  border-left: 4px solid #cbd5e1;
  transition: all 0.2s ease;
}

.obl-card.is-overdue {
  border-left-color: #e11d48;
}

.obl-card.is-due-soon {
  border-left-color: #d97706;
}

.obl-card.is-completed {
  border-left-color: #16a34a;
  background: var(--color-surface);
  opacity: 0.88;
}

.obl-card-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 14px;
}

.obl-main-info {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.check-toggle {
  background: none;
  border: 0;
  padding: 0;
  margin-top: 4px;
  color: #16a34a;
  cursor: pointer;
}

.check-box {
  width: 18px;
  height: 18px;
  border: 2px solid #94a3b8;
  border-radius: 4px;
  transition: border-color 0.2s;
}

.check-box:hover {
  border-color: #2864dd;
}

.obl-tag-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
  flex-wrap: wrap;
}

.obl-id {
  font-size: 10px;
  font-weight: 700;
  background: var(--color-primary-light);
  color: var(--color-primary);
  padding: 2px 6px;
  border-radius: 4px;
}

.obl-type-tag {
  font-size: 10px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 4px;
}

.party-tag {
  font-size: 9px;
  padding: 2px 6px;
  border-radius: 4px;
  font-weight: 600;
}

.party-internal {
  background: rgba(59, 130, 246, 0.14);
  color: var(--color-primary);
  border: 1px solid rgba(59, 130, 246, 0.3);
}

.party-partner {
  background: rgba(168, 85, 247, 0.14);
  color: var(--color-accent-indigo);
  border: 1px solid rgba(168, 85, 247, 0.3);
}

.obl-title {
  font-size: 15px;
  color: var(--color-text-main);
  margin: 0;
  line-height: 1.4;
  font-weight: 600;
}

.text-crossed {
  text-decoration: line-through;
  color: var(--color-text-muted);
}

.urgency-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 11.5px;
  font-weight: 700;
  border: 1px solid currentColor;
}

.urgency-badge b {
  color: inherit;
  font-weight: 700;
}

.obl-details-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 10px 16px;
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
  padding: 12px 14px;
  border-radius: 8px;
  font-size: 11px;
  margin-bottom: 10px;
}

.detail-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.detail-label {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--color-text-muted);
  font-size: 11px;
}

.detail-val {
  color: var(--color-text-main);
  font-size: 12px;
}

.detail-val b {
  color: var(--color-text-main);
}

.deadline-date {
  color: var(--color-text-main);
}

.days-hint {
  color: var(--color-text-muted);
  margin-left: 4px;
  font-size: 11px;
}

.font-bold {
  font-weight: 700;
}

.text-primary {
  color: var(--color-primary);
}

.muted-text {
  color: var(--color-text-muted);
}

.obl-notes-box {
  background: var(--color-surface-elevated);
  border: 1px dashed var(--color-border);
  padding: 10px 14px;
  border-radius: 8px;
  color: var(--color-text-main);
  font-size: 11.5px;
  margin-bottom: 10px;
  line-height: 1.6;
}

.obl-notes-box b {
  color: var(--color-primary);
}

.obl-card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-top: 1px solid var(--color-border);
  padding-top: 10px;
  font-size: 11px;
}

.completed-timestamp {
  display: flex;
  align-items: center;
  gap: 5px;
  color: #16a34a;
  font-weight: 600;
}

.overdue-warning-text {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--color-accent-rose);
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.3);
  padding: 6px 12px;
  border-radius: 6px;
  font-weight: 600;
  font-size: 11px;
}

.footer-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.action-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
  border-radius: 6px;
  padding: 6px 12px;
  font-size: 11px;
  color: var(--color-text-main);
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
}

.action-btn:hover {
  background: var(--color-surface-hover);
  border-color: var(--color-border-hover);
}

.action-btn.text-danger {
  color: var(--color-accent-rose);
  border-color: rgba(239, 68, 68, 0.3);
}

.action-btn.text-danger:hover {
  background: rgba(239, 68, 68, 0.16);
  border-color: var(--color-accent-rose);
}

.text-success { color: #16a34a; }
.text-warning { color: #d97706; }
.text-danger { color: #e11d48; }
.text-info { color: #0284c7; }

.empty-state {
  text-align: center;
  padding: 40px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.export-modal {
  max-width: 820px;
}

.report-table-wrap {
  max-height: 400px;
  overflow: auto;
  margin-top: 15px;
  border: 1px solid #edf1f6;
  border-radius: 8px;
}

@media (max-width: 900px) {
  .deadline-kpi-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 600px) {
  .deadline-kpi-grid {
    grid-template-columns: 1fr;
  }
  .obl-card-top {
    flex-direction: column;
  }
}
</style>
