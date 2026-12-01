<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import {
  CalendarClock,
  Clock,
  Calendar,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Search,
  Plus,
  Sparkles,
  Download,
  ArrowUpRight,
  RotateCcw,
  Building2,
  DollarSign,
  FileText,
  UserCheck,
  Edit2,
  Trash2,
  Mail
} from 'lucide-vue-next';
import {
  obligationTypes,
  demoObligations,
  calculateDaysRemaining,
  evaluateObligationUrgency,
  autoExtractObligationsFromContract
} from '../data/deadlines.js';
import { callN8nWebhook, downloadTextFile } from '../utils/n8nClient.js';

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

const emit = defineEmits(['open-contract']);

const storageKey = 'legalflow-team-obligations-v1';

// Nạp danh sách nghĩa vụ từ localStorage hoặc dữ liệu mẫu ban đầu
function initialObligations() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn(e);
  }
  return structuredClone(demoObligations);
}

const obligations = ref(initialObligations());

// Đồng bộ từ PostgreSQL Backend
async function syncFromBackend() {
  try {
    const res = await fetch('/api/obligations');
    if (res.ok) {
      const dbRows = await res.json();
      if (Array.isArray(dbRows) && dbRows.length > 0) {
        obligations.value = dbRows;
        persistObligations();
      }
    }
  } catch (err) {
    // Backend offline: dữ liệu local vẫn hoạt động
  }
}

// Khởi chạy đồng bộ thời gian thực mỗi 4 giây cho cả nhóm
let deadlinePollTimer = null;
onMounted(() => {
  syncFromBackend();
  deadlinePollTimer = setInterval(syncFromBackend, 4000);
});

onUnmounted(() => {
  if (deadlinePollTimer) clearInterval(deadlinePollTimer);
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

// Theo dõi khi contracts tải xong để cập nhật lựa chọn mặc định
watch(() => props.contracts, (newList) => {
  if (newList && newList.length > 0 && !newObligation.value.contractId) {
    newObligation.value.contractId = newList[0].id;
  }
}, { immediate: true });

// Bộ lọc
const selectedContractFilter = ref('all');
const selectedTypeFilter = ref('all');
const selectedStatusFilter = ref('all');
const selectedPartyFilter = ref('all');
const searchQuery = ref('');

// Trạng thái modal & thông báo Email
const addModalOpen = ref(false);
const exportModalOpen = ref(false);
const autoExtractNotice = ref('');
const isExtracting = ref(false);
const isSendingReminder = ref(false);
const emailStorageKey = 'legalflow-alert-email-v1';
const recipientEmail = ref(localStorage.getItem(emailStorageKey) || '');

function saveRecipientEmail() {
  try {
    localStorage.setItem(emailStorageKey, recipientEmail.value.trim());
  } catch {}
}

// Lưu vào localStorage
function persistObligations() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(obligations.value));
  } catch (e) {
    console.warn(e);
  }
}

// Đánh dấu hoàn thành / chưa hoàn thành
async function toggleCompleted(obl) {
  const newStatus = obl.status === 'completed' ? 'pending' : 'completed';
  const completedDate = newStatus === 'completed' ? props.today : null;

  obl.status = newStatus;
  obl.completedAt = completedDate;
  persistObligations();

  // Đồng bộ lên PostgreSQL
  try {
    const targetId = obl.id || obl.title;
    await fetch(`/api/obligations/${encodeURIComponent(targetId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: newStatus,
        completedAt: completedDate
      })
    });
    syncFromBackend();
  } catch (e) {
    // Không chặn UI nếu mạng ngắt quãng
  }
}

// Xóa một nghĩa vụ
async function deleteObligation(id) {
  if (confirm('Xóa mốc nghĩa vụ này khỏi danh sách theo dõi?')) {
    obligations.value = obligations.value.filter(o => o.id !== id);
    persistObligations();

    // Đồng bộ lên PostgreSQL
    try {
      await fetch(`/api/obligations/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      syncFromBackend();
    } catch (e) {
      // Bỏ qua nếu offline
    }
  }
}

// Khôi phục bộ dữ liệu demo
function resetObligations() {
  if (confirm('Khôi phục danh sách mốc thời hạn & nghĩa vụ demo ban đầu?')) {
    obligations.value = structuredClone(demoObligations);
    persistObligations();
    autoExtractNotice.value = 'Đã khôi phục dữ liệu mốc hạn mẫu.';
    setTimeout(() => autoExtractNotice.value = '', 3000);
  }
}

// Tự động quét và trích xuất mốc hạn qua n8n (Gemini AI + PostgreSQL), có fallback cục bộ nếu n8n tắt
async function runAutoExtract() {
  if (isExtracting.value) return;
  isExtracting.value = true;
  autoExtractNotice.value = 'Đang quét nội dung hợp đồng bằng AI để bóc tách các mốc thời hạn & gia hạn...';

  let extractedAll = [];
  let usedN8n = false;

  try {
    const res = await callN8nWebhook('wf11-deadlines-extract', {
      contracts: props.contracts,
      today: props.today,
      recipientEmail: recipientEmail.value.trim() || undefined
    });
    if (res && Array.isArray(res.obligations)) {
      extractedAll = res.obligations;
      usedN8n = true;
    } else {
      throw new Error('Phản hồi hệ thống bóc tách chưa hợp lệ');
    }
  } catch (err) {
    props.contracts.forEach(contract => {
      extractedAll.push(...autoExtractObligationsFromContract(contract));
    });
    autoExtractNotice.value = `Chế độ đối soát cục bộ (${err.message}).`;
  } finally {
    let addedCount = 0;
    extractedAll.forEach(item => {
      const exists = obligations.value.some(
        o => o.contractId === item.contractId && o.title.toLowerCase() === String(item.title || '').toLowerCase()
      );
      if (!exists) {
        obligations.value.unshift(item);
        addedCount++;
      }
    });

    persistObligations();
    isExtracting.value = false;
    if (usedN8n) syncFromBackend();

    if (usedN8n) {
      autoExtractNotice.value = addedCount > 0
        ? `AI đã bóc tách và lưu thêm ${addedCount} mốc thời hạn mới!`
        : `Đã đồng bộ xong ${extractedAll.length} mốc hạn từ hợp đồng (toàn bộ đã có trên danh sách).`;
    } else if (addedCount > 0) {
      autoExtractNotice.value = `Đã đối soát cục bộ và bóc tách thêm ${addedCount} mốc hạn / nghĩa vụ mới!`;
    } else {
      autoExtractNotice.value = 'Đã đối soát xong: Toàn bộ mốc hạn trong văn bản hợp đồng đã có trong danh sách!';
    }
    setTimeout(() => autoExtractNotice.value = '', 7000);
  }
}

// Gửi email nhắc hạn quá hạn, sắp đến hạn & gia hạn hợp đồng qua n8n
async function sendDeadlineReminders() {
  const email = recipientEmail.value.trim();
  if (!email) {
    autoExtractNotice.value = 'Vui lòng nhập Email người nhận nhắc hạn trước khi gửi.';
    setTimeout(() => autoExtractNotice.value = '', 5000);
    return;
  }
  saveRecipientEmail();

  const urgentAndRenewal = obligations.value.filter(o => {
    if (o.status === 'completed') return false;
    const days = calculateDaysRemaining(o.dueDate, props.today);
    return days <= 7 || (o.type === 'renewal' && days <= 30);
  });

  if (!urgentAndRenewal.length) {
    autoExtractNotice.value = 'Hiện chưa có mốc quá hạn, sắp đến hạn (≤ 7 ngày) hoặc hạn gia hạn (≤ 30 ngày) cần nhắc.';
    setTimeout(() => autoExtractNotice.value = '', 5000);
    return;
  }

  isSendingReminder.value = true;
  autoExtractNotice.value = `Đang gửi thông báo nhắc ${urgentAndRenewal.length} mốc hạn / gia hạn tới ${email}...`;

  try {
    const res = await callN8nWebhook('wf12-alert-ingestion', {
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
      autoExtractNotice.value = `Đã ghi nhận nhắc ${urgentAndRenewal.length} mốc hạn trên hệ thống. (${mailInfo?.reason || 'Cần cấu hình SMTP trong n8n để gửi mail ra ngoài'}).`;
    }
  } catch (err) {
    autoExtractNotice.value = `Không gửi được qua n8n (${err.message}). Hãy kiểm tra workflow nhắc hạn & cảnh báo đã Active trên n8n chưa.`;
  } finally {
    isSendingReminder.value = false;
    setTimeout(() => autoExtractNotice.value = '', 8000);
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
  setTimeout(() => autoExtractNotice.value = '', 4000);
}

// Thêm mốc nghĩa vụ mới
async function submitNewObligation() {
  if (!newObligation.value.title.trim() || !newObligation.value.dueDate) return;

  const contract = props.contracts.find(c => c.id === newObligation.value.contractId);
  const nextId = `OBL-${String(obligations.value.length + 1).padStart(3, '0')}`;

  const item = {
    id: nextId,
    contractId: newObligation.value.contractId,
    contractTitle: contract ? contract.title : 'Hợp đồng ngoài danh mục',
    partner: contract ? contract.partner : 'Đối tác',
    type: newObligation.value.type,
    title: newObligation.value.title.trim(),
    dueDate: newObligation.value.dueDate,
    responsibleParty: newObligation.value.responsibleParty,
    responsiblePartyName: newObligation.value.responsibleParty === 'internal'
      ? (newObligation.value.responsiblePartyName.trim() || 'Bên mình')
      : (contract ? contract.partner : 'Đối tác'),
    clauseRef: newObligation.value.clauseRef.trim() || 'Theo thỏa thuận hợp đồng',
    amount: newObligation.value.amount.trim() || null,
    status: 'pending',
    completedAt: null,
    notes: newObligation.value.notes.trim()
  };

  obligations.value.unshift(item);
  persistObligations();
  addModalOpen.value = false;

  // Lưu lên PostgreSQL
  try {
    const res = await fetch('/api/obligations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contractId: item.contractId,
        type: item.type,
        title: item.title,
        dueDate: item.dueDate,
        responsibleParty: item.responsibleParty,
        responsiblePartyName: item.responsiblePartyName,
        clauseRef: item.clauseRef,
        amount: item.amount,
        notes: item.notes
      })
    });
    if (res.ok) {
      const saved = await res.json();
      if (saved && saved.id) item.id = saved.id;
      persistObligations();
      syncFromBackend();
    }
  } catch (e) {
    // Offline fallback
  }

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

  autoExtractNotice.value = `Đã bổ sung mốc nghĩa vụ "${item.title}"!`;
  setTimeout(() => autoExtractNotice.value = '', 4000);
}

// Gia hạn thêm ngày (Reschedule quick action + lưu PostgreSQL)
async function extendDueDate(obl, daysToAdd = 7) {
  const parts = String(obl.dueDate || props.today).split('-').map(Number);
  const baseDate = parts.length === 3 && parts.every(n => !Number.isNaN(n))
    ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + daysToAdd))
    : new Date(Date.now() + daysToAdd * 86400000);

  const nextDueDate = baseDate.toISOString().slice(0, 10);
  const nextNotes = (obl.notes ? obl.notes + ' ' : '') + `[Đã gia hạn +${daysToAdd} ngày vào ${props.today}]`;
  const nextUrgency = evaluateObligationUrgency({ ...obl, dueDate: nextDueDate }, props.today).urgency;

  obl.dueDate = nextDueDate;
  obl.notes = nextNotes;
  obl.urgency = nextUrgency;
  persistObligations();

  try {
    const targetId = obl.id || obl.title;
    const res = await fetch(`/api/obligations/${encodeURIComponent(targetId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dueDate: nextDueDate,
        notes: nextNotes,
        urgency: nextUrgency
      })
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    await syncFromBackend();
    autoExtractNotice.value = `Đã gia hạn "${obl.title}" sang ngày ${nextDueDate} và lưu vào cơ sở dữ liệu.`;
  } catch (e) {
    autoExtractNotice.value = `Đã gia hạn cục bộ sang ${nextDueDate}, nhưng chưa đồng bộ được máy chủ (${e.message}).`;
  } finally {
    setTimeout(() => autoExtractNotice.value = '', 5000);
  }
}

// Thống kê số lượng nghĩa vụ theo trạng thái thời hạn
const stats = computed(() => {
  let overdue = 0;
  let dueToday = 0;
  let dueSoon = 0; // trong 7 ngày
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
      // Lọc theo hợp đồng
      if (selectedContractFilter.value !== 'all') {
        const matchC = o.contractId === selectedContractFilter.value ||
          (selectedContractFilter.value === 'demo-1' && o.contractId === 'HD-2026-001') ||
          (selectedContractFilter.value === 'demo-2' && o.contractId === 'HD-2026-002') ||
          (selectedContractFilter.value === 'demo-3' && o.contractId === 'HD-2026-003');
        if (!matchC) return false;
      }
      // Lọc theo loại nghĩa vụ
      if (selectedTypeFilter.value !== 'all' && o.type !== selectedTypeFilter.value) {
        return false;
      }
      // Lọc theo bên thực hiện
      if (selectedPartyFilter.value !== 'all' && o.responsibleParty !== selectedPartyFilter.value) {
        return false;
      }
      // Lọc theo trạng thái
      if (selectedStatusFilter.value !== 'all') {
        const days = calculateDaysRemaining(o.dueDate, props.today);
        if (selectedStatusFilter.value === 'completed' && o.status !== 'completed') return false;
        if (selectedStatusFilter.value === 'overdue' && (o.status === 'completed' || days >= 0)) return false;
        if (selectedStatusFilter.value === 'due_soon' && (o.status === 'completed' || days < 0 || days > 7)) return false;
        if (selectedStatusFilter.value === 'pending' && o.status === 'completed') return false;
      }
      // Lọc theo từ khóa tìm kiếm
      if (searchQuery.value.trim()) {
        const q = searchQuery.value.toLowerCase();
        const matchTitle = o.title.toLowerCase().includes(q);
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
      // Đưa nghĩa vụ chưa hoàn thành lên trước
      if (a.status !== b.status) {
        return a.status === 'pending' ? -1 : 1;
      }
      // Sắp xếp ngày đến hạn tăng dần
      return new Date(a.dueDate) - new Date(b.dueDate);
    });
});

// Lấy tên hợp đồng theo id
function getContract(id) {
  return props.contracts.find(c => c.id === id);
}

// Danh sách nghĩa vụ khẩn trong 30 ngày cho modal báo cáo
const upcomingThirtyDays = computed(() => {
  return obligations.value
    .filter(o => o.status === 'pending')
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
});
</script>

<template>
  <div class="deadlines-page">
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
          <button class="button secondary" @click="runAutoExtract" :disabled="isExtracting">
            <Sparkles :size="16" /> {{ isExtracting ? 'Đang bóc tách AI...' : 'Bóc tách mốc hạn tự động' }}
          </button>
          <button class="button primary" @click="exportModalOpen = true">
            <Download :size="16" /> Xuất lịch nhắc hạn
          </button>
        </div>
      </div>

      <!-- Thanh gửi Email nhắc hạn & gia hạn -->
      <div class="email-reminder-bar">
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
          <Mail :size="14" /> {{ isSendingReminder ? 'Đang gửi nhắc hạn...' : 'Gửi nhắc hạn qua Email' }}
        </button>
      </div>

      <!-- Thông báo Auto-Extract -->
      <div v-if="autoExtractNotice" class="auto-scan-banner">
        <Sparkles :size="16" />
        <span>{{ autoExtractNotice }}</span>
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

        <button class="button secondary small-btn" @click="addModalOpen = true">
          <Plus :size="15" /> Thêm mốc nghĩa vụ
        </button>

        <button class="icon-button" title="Khôi phục mốc demo ban đầu" @click="resetObligations">
          <RotateCcw :size="17" />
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
      <div v-if="!filteredObligations.length" class="panel empty-state">
        <CalendarClock :size="34" class="text-warning" />
        <h3>Không tìm thấy mốc nghĩa vụ phù hợp</h3>
        <p class="muted">Hãy thay đổi bộ lọc hoặc bấm "Bóc tách mốc hạn tự động" để nạp từ hợp đồng.</p>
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
            <!-- Nút gia hạn nhanh +7 ngày -->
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
            <button class="action-btn text-danger" title="Xóa mốc" @click="deleteObligation(obl.id)">
              <Trash2 :size="14" />
            </button>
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
              <button type="submit" class="button primary">Lưu mốc nghĩa vụ</button>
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
  background: rgba(245, 158, 11, 0.12);
  color: #fbbf24;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 700;
  margin-bottom: 8px;
}

.wf-code {
  background: rgba(245, 158, 11, 0.25);
  color: white;
  padding: 2px 6px;
  border-radius: 4px;
}

.wf-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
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
  background: rgba(59, 130, 246, 0.12);
  border: 1px solid rgba(59, 130, 246, 0.25);
  color: #93c5fd;
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 12px;
  margin-bottom: 16px;
  animation: fadeIn 0.3s ease;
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
  background: rgba(255, 255, 255, 0.04);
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
  background: rgba(255, 255, 255, 0.06);
  color: #38bdf8;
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
  background: rgba(56, 189, 248, 0.18) !important;
  color: #38bdf8 !important;
  border: 1px solid rgba(56, 189, 248, 0.35) !important;
}

.party-partner {
  background: rgba(168, 85, 247, 0.18) !important;
  color: #c084fc !important;
  border: 1px solid rgba(168, 85, 247, 0.35) !important;
}

.obl-title {
  font-size: 15px;
  color: #f8fafc !important;
  margin: 0;
  line-height: 1.4;
  font-weight: 600;
}

.text-crossed {
  text-decoration: line-through;
  color: #8b98aa;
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
  color: inherit !important;
  font-weight: 700 !important;
}

.obl-details-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 10px 16px;
  background: rgba(255, 255, 255, 0.03) !important;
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
  color: #94a3b8 !important;
  font-size: 11px;
}

.detail-val {
  color: #f8fafc !important;
  font-size: 12px;
}

.detail-val b {
  color: #ffffff !important;
}

.deadline-date {
  color: #f8fafc !important;
}

.days-hint {
  color: #94a3b8 !important;
  margin-left: 4px;
  font-size: 11px;
}

.font-bold {
  font-weight: 700;
}

.text-primary {
  color: #38bdf8 !important;
}

.muted-text {
  color: #94a3b8 !important;
}

.obl-notes-box {
  background: rgba(255, 255, 255, 0.04) !important;
  border: 1px dashed rgba(255, 255, 255, 0.18) !important;
  padding: 10px 14px;
  border-radius: 8px;
  color: #e2e8f0 !important;
  font-size: 11.5px;
  margin-bottom: 10px;
  line-height: 1.6;
}

.obl-notes-box b {
  color: #38bdf8 !important;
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
  color: #34d399 !important;
  font-weight: 600;
}

.overdue-warning-text {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #fca5a5 !important;
  background: rgba(239, 68, 68, 0.15) !important;
  border: 1px solid rgba(239, 68, 68, 0.3) !important;
  padding: 6px 12px;
  border-radius: 6px;
  font-weight: 600;
  font-size: 11px;
}

.footer-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.action-btn {
  background: rgba(255, 255, 255, 0.08) !important;
  border: 1px solid rgba(255, 255, 255, 0.18) !important;
  border-radius: 6px;
  padding: 6px 12px;
  font-size: 11px;
  color: #f1f5f9 !important;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
}

.action-btn:hover {
  background: rgba(255, 255, 255, 0.18) !important;
  color: #ffffff !important;
  border-color: rgba(255, 255, 255, 0.3) !important;
}

.action-btn.text-danger {
  color: #fca5a5 !important;
  border-color: rgba(239, 68, 68, 0.3) !important;
}

.action-btn.text-danger:hover {
  background: rgba(239, 68, 68, 0.25) !important;
  color: #ffffff !important;
  border-color: #f87171 !important;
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
