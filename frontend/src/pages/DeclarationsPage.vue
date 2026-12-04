<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import {
  FileCheck2,
  Clock,
  Calendar,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  Search,
  Plus,
  Sparkles,
  Download,
  RotateCcw,
  Building2,
  FolderArchive,
  ClipboardCheck,
  Send,
  Trash2,
  Edit2,
  Mail,
  ShieldAlert,
  Archive,
  FileText
} from 'lucide-vue-next';
import {
  declarationCategories,
  declarationFrequencies,
  declarationStatusMeta,
  demoDeclarations,
  calculateDaysRemaining,
  evaluateDeclarationCountdown,
  evaluateDeclarationPreCheck
} from '../data/declarations.js';
import { callN8nWebhook, downloadTextFile } from '../utils/n8nClient.js';

const props = defineProps({
  today: {
    type: String,
    default: () => new Date().toISOString().slice(0, 10)
  }
});

const emit = defineEmits(['navigate']);

const storageKey = 'legalflow-team-declarations-v1';
const emailStorageKey = 'legalflow-alert-email-v1';

function initialDeclarations() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn(e);
  }
  return structuredClone(demoDeclarations);
}

const declarations = ref(initialDeclarations());
const activeTab = ref('active'); // 'active' | 'archive'
const autoCheckNotice = ref('');
const isCheckingWf14 = ref(false);
const isSendingReminder = ref(false);
const recipientEmail = ref(localStorage.getItem(emailStorageKey) || '');

// Bộ lọc
const searchQuery = ref('');
const filterCategory = ref('all');
const filterFrequency = ref('all');
const filterStatus = ref('all');
const filterArchiveYear = ref('all');

// Modals
const formModalOpen = ref(false);
const isEditing = ref(false);
const editingId = ref(null);
const submitModalOpen = ref(false);
const submittingItem = ref(null);

const submitForm = ref({
  submissionReceipt: '',
  archiveImmediately: true,
  archiveFolder: '',
  notes: ''
});

function defaultDeclarationForm() {
  const currentYear = Number((props.today || '2026-12-04').slice(0, 4)) || 2026;
  return {
    declarationCode: '',
    title: '',
    category: 'tax',
    authority: '',
    frequency: 'quarterly',
    periodLabel: `Quý 4/${currentYear}`,
    declarationYear: currentYear,
    dueDate: props.today || '2026-12-31',
    responsibleDepartment: 'Phòng Pháp chế & Kế toán',
    legalBasis: '',
    estimatedPenalty: '',
    requiredDocuments: [
      { name: 'Tờ khai điện tử chuẩn XML/PDF đã rà soát số liệu', ready: false, note: '' },
      { name: 'Bảng kê / chứng từ đối chiếu đính kèm', ready: false, note: '' }
    ],
    notes: ''
  };
}

const formData = ref(defaultDeclarationForm());

function persistDeclarations() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(declarations.value));
  } catch (e) {
    console.warn(e);
  }
}

function saveRecipientEmail() {
  try {
    localStorage.setItem(emailStorageKey, recipientEmail.value.trim());
  } catch {}
}

function showNotice(msg, ms = 6000) {
  autoCheckNotice.value = msg;
  setTimeout(() => {
    if (autoCheckNotice.value === msg) autoCheckNotice.value = '';
  }, ms);
}

async function syncFromBackend() {
  try {
    const res = await fetch('/api/declarations');
    if (res.ok) {
      const dbRows = await res.json();
      if (Array.isArray(dbRows) && dbRows.length > 0) {
        declarations.value = dbRows;
        persistDeclarations();
      }
    }
  } catch {
    // Backend offline: dùng dữ liệu local
  }
}

let pollTimer = null;
onMounted(() => {
  syncFromBackend();
  pollTimer = setInterval(syncFromBackend, 4000);
});

onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer);
});

// Thống kê KPI
const stats = computed(() => {
  const list = declarations.value || [];
  let overdue = 0;
  let dueSoon = 0;
  let readyToSubmit = 0;
  let submittedCount = 0;
  let archivedCount = 0;

  for (const dec of list) {
    if (dec.status === 'archived') {
      archivedCount++;
      continue;
    }
    if (dec.status === 'submitted') {
      submittedCount++;
      continue;
    }
    const diff = calculateDaysRemaining(dec.dueDate, props.today);
    if (diff < 0) overdue++;
    else if (diff <= 7) dueSoon++;

    const pre = evaluateDeclarationPreCheck(dec, props.today);
    if (pre.checklistPassed) readyToSubmit++;
  }

  return {
    total: list.length,
    overdue,
    dueSoon,
    readyToSubmit,
    completedOrArchived: submittedCount + archivedCount,
    submittedCount,
    archivedCount
  };
});

// Danh sách tờ khai ở tab Theo dõi định kỳ (ưu tiên chưa lưu trữ, hoặc tất cả nếu user chọn)
const activeDeclarations = computed(() => {
  const list = declarations.value || [];
  const q = searchQuery.value.trim().toLowerCase();

  return list
    .filter(dec => {
      if (filterStatus.value === 'all') {
        if (dec.status === 'archived') return false;
      } else if (dec.status !== filterStatus.value) {
        return false;
      }
      if (filterCategory.value !== 'all' && dec.category !== filterCategory.value) return false;
      if (filterFrequency.value !== 'all' && dec.frequency !== filterFrequency.value) return false;
      if (q) {
        const hay = `${dec.declarationCode} ${dec.title} ${dec.authority} ${dec.periodLabel} ${dec.legalBasis || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')));
});

// Kho lưu trữ theo kỳ / năm (bao gồm 'archived' và 'submitted' chờ lưu)
const archiveYears = computed(() => {
  const years = new Set();
  for (const dec of declarations.value || []) {
    if (dec.status === 'submitted' || dec.status === 'archived') {
      years.add(Number(dec.declarationYear) || 2026);
    }
  }
  return Array.from(years).sort((a, b) => b - a);
});

const archivedGroups = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  const rows = (declarations.value || []).filter(dec => {
    if (dec.status !== 'submitted' && dec.status !== 'archived') return false;
    if (filterArchiveYear.value !== 'all' && Number(dec.declarationYear) !== Number(filterArchiveYear.value)) return false;
    if (filterCategory.value !== 'all' && dec.category !== filterCategory.value) return false;
    if (q) {
      const hay = `${dec.declarationCode} ${dec.title} ${dec.authority} ${dec.periodLabel} ${dec.submissionReceipt || ''} ${dec.archiveFolder || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const byYear = {};
  for (const dec of rows) {
    const yr = Number(dec.declarationYear) || 2026;
    if (!byYear[yr]) byYear[yr] = [];
    byYear[yr].push(dec);
  }

  return Object.keys(byYear)
    .map(y => ({
      year: Number(y),
      items: byYear[y].sort((a, b) => String(b.dueDate || '').localeCompare(String(a.dueDate || '')))
    }))
    .sort((a, b) => b.year - a.year);
});

// Toggle trạng thái sẵn sàng của từng tài liệu trong checklist trước khi nộp
async function toggleDocumentReady(dec, docIndex) {
  const docs = Array.isArray(dec.requiredDocuments)
    ? dec.requiredDocuments.map((d, idx) => idx === docIndex ? { ...d, ready: !d.ready } : { ...d })
    : [];
  const allReady = docs.length > 0 && docs.every(d => d.ready);
  const nextStatus = ['submitted', 'archived'].includes(dec.status)
    ? dec.status
    : (allReady ? 'ready' : 'pending');

  dec.requiredDocuments = docs;
  dec.checklistPassed = allReady;
  dec.status = nextStatus;
  persistDeclarations();

  try {
    const targetId = dec.id || dec.declarationCode;
    const res = await fetch(`/api/declarations/${encodeURIComponent(targetId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requiredDocuments: docs,
        status: nextStatus
      })
    });
    if (res.ok) {
      const updated = await res.json();
      Object.assign(dec, updated);
      persistDeclarations();
    }
  } catch {
    // Offline fallback vẫn giữ local
  }
}

// Thêm nhanh một đầu mục giấy tờ bắt buộc vào tờ khai
async function addChecklistDocPrompt(dec) {
  const docName = window.prompt('Nhập tên hồ sơ / giấy tờ bắt buộc cần kiểm tra trước khi nộp:');
  if (!docName || !docName.trim()) return;
  const docs = [...(dec.requiredDocuments || []), { name: docName.trim(), ready: false, note: '' }];
  dec.requiredDocuments = docs;
  dec.checklistPassed = false;
  if (dec.status === 'ready') dec.status = 'pending';
  persistDeclarations();

  try {
    const targetId = dec.id || dec.declarationCode;
    await fetch(`/api/declarations/${encodeURIComponent(targetId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requiredDocuments: docs })
    });
    syncFromBackend();
  } catch {}
}

// Mở modal Thêm / Sửa tờ khai
function openCreateModal() {
  isEditing.value = false;
  editingId.value = null;
  formData.value = defaultDeclarationForm();
  formModalOpen.value = true;
}

function openEditModal(dec) {
  isEditing.value = true;
  editingId.value = dec.id || dec.declarationCode;
  formData.value = {
    declarationCode: dec.declarationCode || '',
    title: dec.title || '',
    category: dec.category || 'tax',
    authority: dec.authority || '',
    frequency: dec.frequency || 'quarterly',
    periodLabel: dec.periodLabel || '',
    declarationYear: Number(dec.declarationYear) || 2026,
    dueDate: dec.dueDate || props.today,
    responsibleDepartment: dec.responsibleDepartment || 'Phòng Pháp chế & Kế toán',
    legalBasis: dec.legalBasis || '',
    estimatedPenalty: dec.estimatedPenalty || '',
    requiredDocuments: Array.isArray(dec.requiredDocuments) && dec.requiredDocuments.length
      ? dec.requiredDocuments.map(d => ({ name: d.name || '', ready: Boolean(d.ready), note: d.note || '' }))
      : [{ name: '', ready: false, note: '' }],
    notes: dec.notes || ''
  };
  formModalOpen.value = true;
}

function addFormDocRow() {
  formData.value.requiredDocuments.push({ name: '', ready: false, note: '' });
}

function removeFormDocRow(idx) {
  formData.value.requiredDocuments.splice(idx, 1);
}

async function saveDeclarationForm() {
  const payload = {
    ...formData.value,
    declarationYear: Number(formData.value.declarationYear) || Number(String(formData.value.dueDate).slice(0, 4)) || 2026,
    requiredDocuments: (formData.value.requiredDocuments || []).filter(d => d.name && d.name.trim())
  };

  if (!payload.title.trim() || !payload.authority.trim() || !payload.dueDate) {
    alert('Vui lòng nhập đầy đủ Tên tờ khai, Cơ quan tiếp nhận và Hạn nộp.');
    return;
  }

  try {
    const url = isEditing.value
      ? `/api/declarations/${encodeURIComponent(editingId.value)}`
      : '/api/declarations';
    const method = isEditing.value ? 'PUT' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || err.message || 'Lỗi lưu tờ khai');
    }
    const saved = await res.json();
    if (isEditing.value) {
      declarations.value = declarations.value.map(d =>
        (d.id === saved.id || d.declarationCode === saved.declarationCode) ? saved : d
      );
    } else {
      declarations.value = [saved, ...declarations.value];
    }
    persistDeclarations();
    formModalOpen.value = false;
    showNotice(isEditing.value ? `Đã cập nhật tờ khai "${saved.title}".` : `Đã thêm tờ khai "${saved.title}".`);
  } catch (err) {
    // Fallback lưu local nếu backend tắt
    const docs = payload.requiredDocuments;
    const checklistPassed = docs.length > 0 && docs.every(d => d.ready);
    if (isEditing.value) {
      declarations.value = declarations.value.map(d =>
        (d.id === editingId.value || d.declarationCode === editingId.value)
          ? { ...d, ...payload, checklistPassed }
          : d
      );
    } else {
      declarations.value = [{
        id: Date.now(),
        declarationCode: payload.declarationCode || `DEC-${payload.declarationYear}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        ...payload,
        checklistPassed,
        status: checklistPassed ? 'ready' : 'pending',
        submittedAt: null,
        submissionReceipt: '',
        archivedAt: null,
        archiveFolder: ''
      }, ...declarations.value];
    }
    persistDeclarations();
    formModalOpen.value = false;
    showNotice(`Đã lưu tạm trên trình duyệt (${err.message}).`);
  }
}

// Mở modal Đánh dấu đã nộp & Lưu trữ
function openSubmitModal(dec) {
  const pre = evaluateDeclarationPreCheck(dec, props.today);
  if (!pre.checklistPassed) {
    const proceed = window.confirm(
      `Tờ khai này mới chuẩn bị ${pre.readyCount}/${pre.totalCount} giấy tờ bắt buộc.\n` +
      `Còn thiếu: ${pre.missingDocs.join(', ')}.\n\n` +
      `Bạn vẫn muốn xác nhận ĐÃ NỘP tờ khai này?`
    );
    if (!proceed) return;
  }
  submittingItem.value = dec;
  submitForm.value = {
    submissionReceipt: dec.submissionReceipt || `RCPT-${dec.declarationYear}-${String(dec.id || '01').padStart(4, '0')}`,
    archiveImmediately: true,
    archiveFolder: `${dec.declarationYear}/${dec.periodLabel}`,
    notes: dec.notes || ''
  };
  submitModalOpen.value = true;
}

async function confirmSubmitDeclaration() {
  const dec = submittingItem.value;
  if (!dec) return;
  const targetId = dec.id || dec.declarationCode;

  try {
    const res = await fetch(`/api/declarations/${encodeURIComponent(targetId)}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(submitForm.value)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const updated = await res.json();
    declarations.value = declarations.value.map(d =>
      (d.id === updated.id || d.declarationCode === updated.declarationCode) ? updated : d
    );
    persistDeclarations();
    submitModalOpen.value = false;
    showNotice(
      submitForm.value.archiveImmediately
        ? `Đã đánh dấu ĐÃ NỘP & lưu trữ "${updated.title}" vào kho ${updated.archiveFolder}.`
        : `Đã đánh dấu ĐÃ NỘP "${updated.title}" (Biên nhận: ${updated.submissionReceipt}).`
    );
  } catch {
    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
    dec.status = submitForm.value.archiveImmediately ? 'archived' : 'submitted';
    dec.checklistPassed = true;
    dec.requiredDocuments = (dec.requiredDocuments || []).map(d => ({ ...d, ready: true }));
    dec.submissionReceipt = submitForm.value.submissionReceipt;
    dec.submittedAt = nowStr;
    if (submitForm.value.archiveImmediately) {
      dec.archivedAt = nowStr;
      dec.archiveFolder = submitForm.value.archiveFolder;
    }
    persistDeclarations();
    submitModalOpen.value = false;
    showNotice(`Đã đánh dấu đã nộp "${dec.title}" (đồng bộ cục bộ).`);
  }
}

async function archiveSubmittedDeclaration(dec) {
  const defaultFolder = `${dec.declarationYear}/${dec.periodLabel}`;
  const folder = window.prompt('Nhập thư mục lưu trữ theo năm / kỳ:', dec.archiveFolder || defaultFolder);
  if (folder === null) return;
  const targetId = dec.id || dec.declarationCode;

  try {
    const res = await fetch(`/api/declarations/${encodeURIComponent(targetId)}/archive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archiveFolder: folder.trim() || defaultFolder })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const updated = await res.json();
    declarations.value = declarations.value.map(d =>
      (d.id === updated.id || d.declarationCode === updated.declarationCode) ? updated : d
    );
    persistDeclarations();
    showNotice(`Đã lưu trữ hồ sơ "${updated.title}" vào kho ${updated.archiveFolder}.`);
  } catch {
    dec.status = 'archived';
    dec.archivedAt = new Date().toISOString().replace('T', ' ').slice(0, 16);
    dec.archiveFolder = folder.trim() || defaultFolder;
    persistDeclarations();
    showNotice(`Đã chuyển hồ sơ vào kho lưu trữ ${dec.archiveFolder}.`);
  }
}

async function deleteDeclaration(dec) {
  if (!window.confirm(`Xóa tờ khai "${dec.title}" khỏi danh sách?`)) return;
  const targetId = dec.id || dec.declarationCode;
  declarations.value = declarations.value.filter(d => d.id !== dec.id && d.declarationCode !== dec.declarationCode);
  persistDeclarations();
  try {
    await fetch(`/api/declarations/${encodeURIComponent(targetId)}`, { method: 'DELETE' });
  } catch {}
}

async function resetDemoData() {
  if (!window.confirm('Khôi phục danh sách tờ khai định kỳ & kho lưu trữ mẫu ban đầu?')) return;
  try {
    const res = await fetch('/api/declarations/reset-demo', { method: 'POST' });
    if (res.ok) {
      declarations.value = await res.json();
      persistDeclarations();
      showNotice('Đã khôi phục dữ liệu tờ khai mẫu và đồng bộ PostgreSQL.');
      return;
    }
  } catch {}
  declarations.value = structuredClone(demoDeclarations);
  persistDeclarations();
  showNotice('Đã khôi phục dữ liệu mẫu cục bộ.');
}

// Chạy WF14: Kiểm tra hồ sơ trước khi nộp & Nhắc hạn nộp (đẩy cảnh báo sang WF12)
async function runWf14PreCheck(singleDeclaration = null, triggerEmail = false) {
  if (isCheckingWf14.value || isSendingReminder.value) return;
  if (triggerEmail) {
    saveRecipientEmail();
    if (!recipientEmail.value.trim()) {
      showNotice('Vui lòng nhập địa chỉ email nhận thông báo nhắc hạn trước khi gửi.');
      return;
    }
    isSendingReminder.value = true;
  } else {
    isCheckingWf14.value = true;
  }

  const targetList = singleDeclaration
    ? [singleDeclaration]
    : declarations.value.filter(d => d.status === 'pending' || d.status === 'ready');

  try {
    const result = await callN8nWebhook('wf14-declarations-check', {
      today: props.today,
      declarationId: singleDeclaration ? singleDeclaration.declarationCode : null,
      declarations: targetList,
      recipientEmail: recipientEmail.value.trim(),
      sendEmail: triggerEmail
    }, 30000);

    await syncFromBackend();
    const checkedCount = result?.checkedCount ?? targetList.length;
    const alertCount = result?.alertCount ?? 0;
    const wf12Note = result?.wf12Notified
      ? ` Đã đẩy ${alertCount} cảnh báo sang Trung tâm Cảnh báo (WF12).`
      : ' Tất cả hồ sơ trong phạm vi kiểm tra đang ở trạng thái an toàn.';
    const mailMsg = triggerEmail
      ? (result?.emailNotification?.sent
        ? ` Email đã gửi tới ${recipientEmail.value.trim()}.`
        : ` Đã kích hoạt nhắc hạn tới WF12 (${result?.emailNotification?.reason || 'kiểm tra cấu hình SMTP trong n8n để gửi mail thật'}).`)
      : '';

    showNotice(`WF14 đã kiểm tra ${checkedCount} tờ khai.${wf12Note}${mailMsg}`, 7500);
  } catch {
    // Fallback cục bộ + đồng bộ cảnh báo trực tiếp vào /api/alerts (source = 'declaration')
    let pushedCount = 0;
    for (const dec of targetList) {
      const pre = evaluateDeclarationPreCheck(dec, props.today);
      if (pre.warningLevel === 'critical' || pre.warningLevel === 'warning') {
        const alertId = `ALT-DEC-${dec.declarationCode || dec.id}`;
        const sev = pre.warningLevel === 'critical' ? 'critical' : 'warning';
        const title = pre.daysRemaining < 0
          ? `Quá hạn kê khai ${Math.abs(pre.daysRemaining)} ngày: ${dec.title}`
          : (pre.missingDocs.length
            ? `Sắp hết hạn (${pre.daysRemaining} ngày) & thiếu ${pre.missingDocs.length} hồ sơ: ${dec.title}`
            : `Nhắc hạn nộp tờ khai (còn ${pre.daysRemaining} ngày): ${dec.title}`);
        const rec = pre.missingDocs.length
          ? `Bổ sung ngay: ${pre.missingDocs.join('; ')} trước khi ký số nộp ${dec.authority}.`
          : `Thực hiện ký số và nộp tờ khai tới ${dec.authority} trước ngày ${dec.dueDate}.`;

        try {
          await fetch('/api/alerts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              alertId,
              contractId: null,
              source: 'declaration',
              severity: sev,
              title,
              financialRisk: dec.estimatedPenalty || 'Nguy cơ xử phạt vi phạm hành chính về thời hạn kê khai',
              legalBasis: dec.legalBasis || 'Quy định kê khai bắt buộc định kỳ',
              recommendation: rec,
              assignedTo: dec.responsibleDepartment || 'Phòng Pháp chế & Kế toán',
              status: 'new'
            })
          });
          pushedCount++;
        } catch {}
      }
    }

    const emailWarn = triggerEmail ? ' (n8n chưa bật nên không thể gửi Email SMTP lúc này.)' : '';
    showNotice(
      `Đã kiểm tra hồ sơ trước khi nộp cho ${targetList.length} tờ khai và đồng bộ ${pushedCount} cảnh báo sang mục Cảnh báo & Báo cáo.${emailWarn}`,
      7000
    );
  } finally {
    isCheckingWf14.value = false;
    isSendingReminder.value = false;
  }
}

function downloadDeclarationDossier(dec) {
  const docsText = (dec.requiredDocuments || [])
    .map((d, i) => `  ${i + 1}. [${d.ready ? 'ĐÃ ĐỦ' : 'THIẾU'}] ${d.name}${d.note ? ` (${d.note})` : ''}`)
    .join('\n');

  const content = [
    `HỒ SƠ KÊ KHAI BẮT BUỘC — LEGALFLOW ARCHIVE`,
    `==================================================`,
    `Mã tờ khai: ${dec.declarationCode}`,
    `Tên tờ khai: ${dec.title}`,
    `Cơ quan tiếp nhận: ${dec.authority}`,
    `Kỳ / Năm kê khai: ${dec.periodLabel} (${dec.declarationYear})`,
    `Hạn nộp: ${dec.dueDate}`,
    `Bộ phận phụ trách: ${dec.responsibleDepartment}`,
    `Căn cứ pháp lý: ${dec.legalBasis || '—'}`,
    `Trạng thái: ${declarationStatusMeta[dec.status]?.label || dec.status}`,
    `Số biên nhận điện tử: ${dec.submissionReceipt || 'Chưa có'}`,
    `Thời điểm nộp: ${dec.submittedAt || 'Chưa nộp'}`,
    `Thư mục lưu trữ: ${dec.archiveFolder || 'Chưa lưu kho'}`,
    ``,
    `DANH MỤC HỒ SƠ ĐÍNH KÈM:`,
    docsText || '  (Không có danh mục)',
    ``,
    `GHI CHÚ:`,
    dec.notes || 'Không có ghi chú.'
  ].join('\n');

  downloadTextFile(`${dec.declarationCode || 'to-khai'}-ho-so.txt`, content);
}

function downloadDeclarationsCsv() {
  const headers = [
    'Mã tờ khai', 'Tên tờ khai', 'Lĩnh vực', 'Cơ quan tiếp nhận',
    'Tần suất', 'Kỳ kê khai', 'Năm', 'Hạn nộp', 'Đủ hồ sơ',
    'Trạng thái', 'Số biên nhận', 'Ngày nộp', 'Thư mục lưu trữ'
  ];
  const rows = (declarations.value || []).map(d => [
    d.declarationCode,
    d.title,
    declarationCategories.find(c => c.id === d.category)?.name || d.category,
    d.authority,
    declarationFrequencies.find(f => f.id === d.frequency)?.name || d.frequency,
    d.periodLabel,
    d.declarationYear,
    d.dueDate,
    d.checklistPassed ? 'Đủ' : 'Thiếu',
    declarationStatusMeta[d.status]?.label || d.status,
    d.submissionReceipt || '',
    d.submittedAt || '',
    d.archiveFolder || ''
  ]);
  const escapeCsv = val => `"${String(val ?? '').replaceAll('"', '""')}"`;
  const csv = [headers.map(escapeCsv).join(','), ...rows.map(r => r.map(escapeCsv).join(','))].join('\n');
  downloadTextFile(`legalflow-ke-khai-bat-buoc-${props.today}.csv`, '\uFEFF' + csv, 'text/csv;charset=utf-8');
}
</script>

<template>
  <div class="declarations-page">
    <!-- Header giới thiệu & Actions -->
    <section class="panel wf-intro-panel">
      <div class="section-head">
        <div>
          <div class="wf-badge-tag">
            <span class="wf-code">KÊ KHAI BẮT BUỘC</span>
            <span>TỜ KHAI ĐỊNH KỲ · KIỂM TRA HỒ SƠ · KHO LƯU TRỮ</span>
          </div>
          <h2>Quản lý kê khai bắt buộc & Kho lưu trữ hồ sơ theo kỳ</h2>
          <p class="muted">
            Theo dõi hạn nộp tờ khai định kỳ (Thuế, Lao động, BHXH, Tài chính), kiểm tra đầy đủ hồ sơ trước khi nộp,
            đẩy cảnh báo quá hạn/thiếu chứng từ sang Trung tâm cảnh báo và lưu trữ biên nhận theo kỳ/năm.
          </p>
        </div>
        <div class="wf-actions">
          <button
            class="button secondary"
            :disabled="isCheckingWf14"
            @click="runWf14PreCheck(null, false)"
          >
            <Sparkles :size="16" /> {{ isCheckingWf14 ? 'Đang kiểm tra WF14...' : 'Kiểm tra hồ sơ & Nhắc hạn' }}
          </button>
          <button class="button secondary" @click="downloadDeclarationsCsv">
            <Download :size="16" /> Xuất CSV
          </button>
          <button class="button primary" @click="openCreateModal">
            <Plus :size="16" /> Thêm tờ khai
          </button>
        </div>
      </div>

      <!-- Thanh gửi Email nhắc hạn nộp -->
      <div class="email-reminder-bar">
        <div class="email-input-group">
          <Mail :size="15" />
          <input
            v-model="recipientEmail"
            type="email"
            placeholder="Nhập email nhận cảnh báo sắp hết hạn kê khai & thiếu hồ sơ (vd: ketoan@congty.vn)"
            @blur="saveRecipientEmail"
          />
        </div>
        <button
          class="button secondary small-btn"
          :disabled="isSendingReminder"
          @click="runWf14PreCheck(null, true)"
        >
          <Mail :size="14" /> {{ isSendingReminder ? 'Đang gửi nhắc hạn...' : 'Gửi nhắc hạn qua Email' }}
        </button>
      </div>

      <!-- Banner thông báo -->
      <div v-if="autoCheckNotice" class="auto-scan-banner">
        <Sparkles :size="16" />
        <span>{{ autoCheckNotice }}</span>
      </div>

      <!-- 4 Thẻ KPI -->
      <div class="dec-kpi-grid">
        <div class="kpi-card" :class="{ 'has-overdue': stats.overdue > 0 }">
          <div class="kpi-header">
            <span>QUÁ HẠN NỘP</span>
            <AlertCircle :size="19" class="text-danger" />
          </div>
          <div class="kpi-value text-danger">{{ stats.overdue }}</div>
          <div class="kpi-desc">Tờ khai chưa nộp đã quá hạn chót, nguy cơ bị phạt chậm nộp</div>
        </div>

        <div class="kpi-card" :class="{ 'has-soon': stats.dueSoon > 0 }">
          <div class="kpi-header">
            <span>SẮP ĐẾN HẠN (≤ 7 NGÀY)</span>
            <Clock :size="19" class="text-warning" />
          </div>
          <div class="kpi-value text-warning">{{ stats.dueSoon }}</div>
          <div class="kpi-desc">Cần hoàn tất checklist giấy tờ và ký số nộp đúng hạn</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-header">
            <span>SẴN SÀNG NỘP (ĐỦ HỒ SƠ)</span>
            <ClipboardCheck :size="19" class="text-info" />
          </div>
          <div class="kpi-value text-info">{{ stats.readyToSubmit }}</div>
          <div class="kpi-desc">Đã kiểm tra đủ 100% tài liệu đính kèm bắt buộc</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-header">
            <span>ĐÃ NỘP & LƯU KHO</span>
            <FolderArchive :size="19" class="text-success" />
          </div>
          <div class="kpi-value text-success">{{ stats.completedOrArchived }} <small>/ {{ stats.total }}</small></div>
          <div class="kpi-desc">{{ stats.archivedCount }} hồ sơ đã niêm phong vào kho theo năm/kỳ</div>
        </div>
      </div>

      <!-- Tab chuyển giữa Đang theo dõi và Kho lưu trữ -->
      <div class="tab-switcher">
        <button
          class="tab-btn"
          :class="{ active: activeTab === 'active' }"
          @click="activeTab = 'active'"
        >
          <Calendar :size="16" />
          Tờ khai định kỳ & Đếm ngược ({{ declarations.filter(d => d.status !== 'archived').length }})
        </button>
        <button
          class="tab-btn"
          :class="{ active: activeTab === 'archive' }"
          @click="activeTab = 'archive'"
        >
          <FolderArchive :size="16" />
          Kho lưu trữ hồ sơ theo kỳ / năm ({{ stats.completedOrArchived }})
        </button>
      </div>
    </section>

    <!-- Bộ lọc chung -->
    <div class="controls-bar panel">
      <div class="filter-row-top">
        <label class="search">
          <Search :size="17" />
          <input
            v-model="searchQuery"
            placeholder="Tìm mã tờ khai, tên tờ khai, cơ quan tiếp nhận, kỳ kê khai, số biên nhận..."
          />
        </label>

        <select v-model="filterCategory" class="filter-select">
          <option value="all">Tất cả lĩnh vực</option>
          <option v-for="c in declarationCategories" :key="c.id" :value="c.id">{{ c.name }}</option>
        </select>

        <select v-if="activeTab === 'active'" v-model="filterFrequency" class="filter-select">
          <option value="all">Tất cả tần suất</option>
          <option v-for="f in declarationFrequencies" :key="f.id" :value="f.id">{{ f.name }}</option>
        </select>

        <select v-if="activeTab === 'active'" v-model="filterStatus" class="filter-select">
          <option value="all">Chưa lưu kho (Đang theo dõi)</option>
          <option value="pending">Đang chuẩn bị hồ sơ</option>
          <option value="ready">Đủ hồ sơ · Sẵn sàng nộp</option>
          <option value="submitted">Đã nộp · Chờ lưu kho</option>
        </select>

        <select v-else v-model="filterArchiveYear" class="filter-select">
          <option value="all">Tất cả các năm</option>
          <option v-for="yr in archiveYears" :key="yr" :value="yr">Năm {{ yr }}</option>
        </select>

        <button class="icon-button" title="Khôi phục dữ liệu mẫu" @click="resetDemoData">
          <RotateCcw :size="17" />
        </button>
      </div>
    </div>

    <!-- ==================== TAB 1: TỜ KHAI ĐỊNH KỲ & ĐẾM NGƯỢC ==================== -->
    <div v-if="activeTab === 'active'" class="declarations-list">
      <div v-if="!activeDeclarations.length" class="panel empty-state">
        <FileCheck2 :size="36" class="text-info" />
        <h3>Không có tờ khai phù hợp bộ lọc</h3>
        <p class="muted">Hãy thay đổi bộ lọc hoặc bấm "Thêm tờ khai" để tạo nghĩa vụ kê khai mới.</p>
      </div>

      <article
        v-for="dec in activeDeclarations"
        :key="dec.id || dec.declarationCode"
        class="panel dec-card"
        :class="{
          'is-overdue': !['submitted', 'archived'].includes(dec.status) && calculateDaysRemaining(dec.dueDate, today) < 0,
          'is-due-soon': !['submitted', 'archived'].includes(dec.status) && calculateDaysRemaining(dec.dueDate, today) >= 0 && calculateDaysRemaining(dec.dueDate, today) <= 7,
          'is-submitted': dec.status === 'submitted'
        }"
      >
        <div class="dec-card-top">
          <div class="dec-title-block">
            <div class="dec-tags">
              <span class="code-pill">{{ dec.declarationCode }}</span>
              <span
                class="cat-pill"
                :style="{
                  color: declarationCategories.find(c => c.id === dec.category)?.color || '#38bdf8',
                  backgroundColor: (declarationCategories.find(c => c.id === dec.category)?.color || '#38bdf8') + '20'
                }"
              >
                {{ declarationCategories.find(c => c.id === dec.category)?.name || dec.category }}
              </span>
              <span class="freq-pill">
                {{ declarationFrequencies.find(f => f.id === dec.frequency)?.name || dec.frequency }} · {{ dec.periodLabel }}
              </span>
              <span
                class="status-pill"
                :style="{
                  color: declarationStatusMeta[dec.status]?.color,
                  background: declarationStatusMeta[dec.status]?.bg
                }"
              >
                {{ declarationStatusMeta[dec.status]?.label || dec.status }}
              </span>
            </div>
            <h3>{{ dec.title }}</h3>
          </div>

          <!-- Đếm ngược hạn nộp -->
          <div class="countdown-wrap">
            <span
              class="countdown-badge"
              :style="{
                color: evaluateDeclarationCountdown(dec, today).color,
                background: evaluateDeclarationCountdown(dec, today).bg
              }"
            >
              <Clock :size="14" />
              <b>{{ evaluateDeclarationCountdown(dec, today).label }}</b>
            </span>
          </div>
        </div>

        <!-- Thông tin chi tiết -->
        <div class="dec-meta-grid">
          <div class="meta-item">
            <span class="meta-label"><Building2 :size="13" /> Cơ quan tiếp nhận:</span>
            <span class="meta-val"><b>{{ dec.authority }}</b></span>
          </div>
          <div class="meta-item">
            <span class="meta-label"><Calendar :size="13" /> Hạn nộp quy định:</span>
            <span class="meta-val">
              <b>{{ dec.dueDate }}</b>
              <small class="muted-hint">({{ evaluateDeclarationCountdown(dec, today).daysText }})</small>
            </span>
          </div>
          <div class="meta-item">
            <span class="meta-label"><FileText :size="13" /> Bộ phận thực hiện:</span>
            <span class="meta-val">{{ dec.responsibleDepartment }}</span>
          </div>
          <div class="meta-item">
            <span class="meta-label"><ShieldAlert :size="13" /> Căn cứ pháp lý:</span>
            <span class="meta-val">{{ dec.legalBasis || 'Theo quy định hiện hành' }}</span>
          </div>
        </div>

        <!-- Checklist kiểm tra hồ sơ trước khi nộp -->
        <div class="precheck-box">
          <div class="precheck-header">
            <div class="precheck-title">
              <ClipboardCheck :size="15" />
              <b>Kiểm tra hồ sơ trước khi nộp:</b>
              <span
                class="precheck-count"
                :class="evaluateDeclarationPreCheck(dec, today).checklistPassed ? 'ok' : 'missing'"
              >
                {{ evaluateDeclarationPreCheck(dec, today).readyCount }}/{{ evaluateDeclarationPreCheck(dec, today).totalCount }} tài liệu sẵn sàng
              </span>
            </div>
            <button
              v-if="!['submitted', 'archived'].includes(dec.status)"
              class="mini-link-btn"
              @click="addChecklistDocPrompt(dec)"
            >
              + Thêm giấy tờ
            </button>
          </div>

          <p
            class="precheck-summary"
            :class="`level-${evaluateDeclarationPreCheck(dec, today).warningLevel}`"
          >
            {{ evaluateDeclarationPreCheck(dec, today).summaryText }}
          </p>

          <div class="doc-checklist">
            <label
              v-for="(doc, idx) in (dec.requiredDocuments || [])"
              :key="idx"
              class="doc-check-row"
              :class="{ done: doc.ready }"
            >
              <input
                type="checkbox"
                :checked="doc.ready"
                :disabled="['submitted', 'archived'].includes(dec.status)"
                @change="toggleDocumentReady(dec, idx)"
              />
              <span class="doc-name">{{ doc.name }}</span>
              <span v-if="doc.note" class="doc-note">— {{ doc.note }}</span>
            </label>
          </div>
        </div>

        <div v-if="dec.estimatedPenalty || dec.notes" class="penalty-note-row">
          <div v-if="dec.estimatedPenalty" class="penalty-chip">
            <AlertTriangle :size="13" />
            <span><b>Rủi ro chậm nộp:</b> {{ dec.estimatedPenalty }}</span>
          </div>
          <p v-if="dec.notes" class="dec-notes">{{ dec.notes }}</p>
        </div>

        <!-- Footer thao tác -->
        <div class="dec-card-footer">
          <div class="footer-left-info">
            <span v-if="dec.status === 'submitted'" class="receipt-badge">
              <CheckCircle2 :size="14" /> Đã nộp · Biên nhận: <b>{{ dec.submissionReceipt }}</b>
            </span>
            <span v-else class="muted small-hint">
              Năm kê khai {{ dec.declarationYear }} · Kỳ {{ dec.periodLabel }}
            </span>
          </div>

          <div class="footer-actions">
            <button
              v-if="dec.status !== 'submitted'"
              class="action-btn"
              :disabled="isCheckingWf14"
              @click="runWf14PreCheck(dec, false)"
            >
              <Sparkles :size="13" /> Kiểm tra trước khi nộp
            </button>
            <button
              v-if="dec.status !== 'submitted'"
              class="action-btn primary-action"
              @click="openSubmitModal(dec)"
            >
              <Send :size="13" /> Đánh dấu đã nộp
            </button>
            <button
              v-if="dec.status === 'submitted'"
              class="action-btn primary-action"
              @click="archiveSubmittedDeclaration(dec)"
            >
              <Archive :size="13" /> Lưu trữ vào kho
            </button>
            <button class="action-btn" @click="openEditModal(dec)">
              <Edit2 :size="13" /> Sửa
            </button>
            <button class="action-btn text-danger" @click="deleteDeclaration(dec)">
              <Trash2 :size="13" />
            </button>
          </div>
        </div>
      </article>
    </div>

    <!-- ==================== TAB 2: KHO LƯU TRỮ HỒ SƠ THEO KỲ / NĂM ==================== -->
    <div v-else class="archive-view">
      <div v-if="!archivedGroups.length" class="panel empty-state">
        <FolderArchive :size="36" class="text-success" />
        <h3>Kho lưu trữ chưa có hồ sơ nào</h3>
        <p class="muted">Sau khi đánh dấu Đã nộp tờ khai, hồ sơ và biên nhận điện tử sẽ được phân loại lưu kho tại đây.</p>
      </div>

      <section
        v-for="group in archivedGroups"
        :key="group.year"
        class="panel archive-year-group"
      >
        <div class="archive-year-head">
          <div class="year-title">
            <FolderArchive :size="20" class="text-success" />
            <h3>Kho hồ sơ kê khai Năm {{ group.year }}</h3>
          </div>
          <span class="year-count">{{ group.items.length }} bộ hồ sơ</span>
        </div>

        <div class="archive-grid">
          <article
            v-for="item in group.items"
            :key="item.id || item.declarationCode"
            class="archive-card"
            :class="{ 'awaiting-archive': item.status === 'submitted' }"
          >
            <div class="archive-card-head">
              <span class="folder-tag">
                📁 {{ item.archiveFolder || `${item.declarationYear}/${item.periodLabel}` }}
              </span>
              <span
                class="status-pill"
                :style="{
                  color: declarationStatusMeta[item.status]?.color,
                  background: declarationStatusMeta[item.status]?.bg
                }"
              >
                {{ item.status === 'archived' ? 'Đã niêm phong lưu kho' : 'Đã nộp · Chờ lưu kho' }}
              </span>
            </div>

            <h4>{{ item.title }}</h4>
            <p class="archive-sub">{{ item.declarationCode }} · {{ item.authority }}</p>

            <div class="archive-facts">
              <div><span>Kỳ kê khai:</span> <b>{{ item.periodLabel }}</b></div>
              <div><span>Số biên nhận:</span> <b>{{ item.submissionReceipt || '—' }}</b></div>
              <div><span>Ngày nộp:</span> <b>{{ item.submittedAt || '—' }}</b></div>
              <div><span>Ngày lưu kho:</span> <b>{{ item.archivedAt || 'Chưa lưu kho' }}</b></div>
              <div><span>Hồ sơ đính kèm:</span> <b>{{ (item.requiredDocuments || []).length }} tài liệu đã kiểm chứng</b></div>
            </div>

            <div class="archive-card-actions">
              <button class="action-btn" @click="downloadDeclarationDossier(item)">
                <Download :size="13" /> Tải phiếu hồ sơ (.TXT)
              </button>
              <button
                v-if="item.status === 'submitted'"
                class="action-btn primary-action"
                @click="archiveSubmittedDeclaration(item)"
              >
                <Archive :size="13" /> Đưa vào kho lưu trữ
              </button>
            </div>
          </article>
        </div>
      </section>
    </div>

    <!-- Modal Thêm / Sửa tờ khai -->
    <Teleport to="body">
      <div v-if="formModalOpen" class="modal-backdrop" @click.self="formModalOpen = false">
        <div class="modal-card dec-modal">
          <div class="modal-head">
            <h3>{{ isEditing ? 'Chỉnh sửa tờ khai bắt buộc' : 'Thêm tờ khai định kỳ mới' }}</h3>
            <button class="icon-button" @click="formModalOpen = false">✕</button>
          </div>

          <div class="modal-form">
            <div class="form-row-2">
              <label>
                <span>Tên tờ khai / Báo cáo bắt buộc *</span>
                <input v-model="formData.title" placeholder="vd: Tờ khai Thuế GTGT Quý 1/2027" />
              </label>
              <label>
                <span>Mã tờ khai (tự sinh nếu bỏ trống)</span>
                <input v-model="formData.declarationCode" :disabled="isEditing" placeholder="vd: DEC-2027-Q1-GTGT" />
              </label>
            </div>

            <div class="form-row-2">
              <label>
                <span>Cơ quan tiếp nhận *</span>
                <input v-model="formData.authority" placeholder="vd: Cục Thuế / Sở LĐTBXH / BHXH" />
              </label>
              <label>
                <span>Lĩnh vực kê khai</span>
                <select v-model="formData.category">
                  <option v-for="c in declarationCategories" :key="c.id" :value="c.id">{{ c.name }}</option>
                </select>
              </label>
            </div>

            <div class="form-row-3">
              <label>
                <span>Tần suất</span>
                <select v-model="formData.frequency">
                  <option v-for="f in declarationFrequencies" :key="f.id" :value="f.id">{{ f.name }}</option>
                </select>
              </label>
              <label>
                <span>Kỳ kê khai *</span>
                <input v-model="formData.periodLabel" placeholder="vd: Tháng 12/2026 hoặc Quý 4/2026" />
              </label>
              <label>
                <span>Năm kê khai</span>
                <input v-model.number="formData.declarationYear" type="number" min="2020" max="2035" />
              </label>
            </div>

            <div class="form-row-2">
              <label>
                <span>Hạn chót nộp tờ khai *</span>
                <input v-model="formData.dueDate" type="date" />
              </label>
              <label>
                <span>Bộ phận phụ trách</span>
                <input v-model="formData.responsibleDepartment" placeholder="Phòng Pháp chế & Kế toán" />
              </label>
            </div>

            <div class="form-row-2">
              <label>
                <span>Căn cứ pháp lý</span>
                <input v-model="formData.legalBasis" placeholder="vd: Luật Quản lý thuế 2019, NĐ 126/2020" />
              </label>
              <label>
                <span>Chế tài nếu chậm nộp</span>
                <input v-model="formData.estimatedPenalty" placeholder="vd: Phạt 2–25 triệu đồng theo NĐ 125/2020" />
              </label>
            </div>

            <!-- Danh mục hồ sơ kiểm tra trước khi nộp -->
            <div class="modal-docs-section">
              <div class="modal-docs-head">
                <span>Danh mục hồ sơ cần kiểm tra trước khi nộp</span>
                <button type="button" class="mini-link-btn" @click="addFormDocRow">+ Thêm tài liệu</button>
              </div>
              <div
                v-for="(doc, i) in formData.requiredDocuments"
                :key="i"
                class="modal-doc-row"
              >
                <input type="checkbox" v-model="doc.ready" title="Đã chuẩn bị xong" />
                <input v-model="doc.name" placeholder="Tên tài liệu bắt buộc..." />
                <input v-model="doc.note" placeholder="Ghi chú (tuỳ chọn)" class="doc-note-input" />
                <button type="button" class="icon-button" @click="removeFormDocRow(i)">✕</button>
              </div>
            </div>

            <label>
              <span>Ghi chú thực hiện</span>
              <textarea v-model="formData.notes" rows="2" placeholder="Hướng dẫn cổng nộp, token ký số..."></textarea>
            </label>
          </div>

          <div class="form-actions">
            <button class="button secondary" @click="formModalOpen = false">Hủy</button>
            <button class="button primary" @click="saveDeclarationForm">
              {{ isEditing ? 'Cập nhật tờ khai' : 'Lưu tờ khai mới' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- Modal Đánh dấu Đã nộp & Lưu trữ -->
    <Teleport to="body">
      <div v-if="submitModalOpen && submittingItem" class="modal-backdrop" @click.self="submitModalOpen = false">
        <div class="modal-card">
          <div class="modal-head">
            <h3>Xác nhận đã nộp tờ khai bắt buộc</h3>
            <button class="icon-button" @click="submitModalOpen = false">✕</button>
          </div>

          <div class="modal-form">
            <p class="submit-target-name">
              <b>{{ submittingItem.title }}</b><br />
              <small class="muted">{{ submittingItem.authority }} · Kỳ {{ submittingItem.periodLabel }}</small>
            </p>

            <label>
              <span>Số biên nhận / Mã giao dịch điện tử *</span>
              <input v-model="submitForm.submissionReceipt" placeholder="vd: ETAX-2026-Q4-12345" />
            </label>

            <label class="checkbox-inline">
              <input type="checkbox" v-model="submitForm.archiveImmediately" />
              <span>Đồng thời niêm phong & lưu trữ vào Kho hồ sơ theo kỳ/năm ngay sau khi nộp</span>
            </label>

            <label v-if="submitForm.archiveImmediately">
              <span>Thư mục lưu trữ theo năm / kỳ</span>
              <input v-model="submitForm.archiveFolder" placeholder="vd: 2026/Quý 4" />
            </label>

            <label>
              <span>Ghi chú bàn giao / lưu trữ</span>
              <textarea v-model="submitForm.notes" rows="2" placeholder="Ghi nhận người ký số, thời điểm cơ quan thuế/BHXH xác nhận..."></textarea>
            </label>
          </div>

          <div class="form-actions">
            <button class="button secondary" @click="submitModalOpen = false">Hủy</button>
            <button class="button primary" @click="confirmSubmitDeclaration">
              <CheckCircle2 :size="16" /> Xác nhận đã nộp
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.declarations-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.wf-intro-panel {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-left: 4px solid #8b5cf6;
}

.wf-badge-tag {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: rgba(139, 92, 246, 0.14);
  color: var(--color-accent-indigo);
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 700;
  margin-bottom: 8px;
}

.wf-code {
  background: rgba(139, 92, 246, 0.28);
  color: var(--color-text-main);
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
  background: var(--color-surface-elevated);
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
  border: 1px solid rgba(59, 130, 246, 0.28);
  color: var(--color-primary-hover);
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 12px;
  margin-top: 14px;
}

.dec-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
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
  border-color: rgba(239, 68, 68, 0.45);
  background: rgba(239, 68, 68, 0.1);
}

.kpi-card.has-soon {
  border-color: rgba(245, 158, 11, 0.45);
  background: rgba(245, 158, 11, 0.1);
}

.kpi-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 10px;
  font-weight: 700;
  color: var(--color-text-muted);
  letter-spacing: 0.4px;
}

.kpi-value {
  font-size: 26px;
  font-weight: 700;
  line-height: 1.2;
}

.kpi-value small {
  font-size: 14px;
  color: var(--color-text-muted);
  font-weight: 500;
}

.kpi-desc {
  font-size: 11px;
  color: var(--color-text-muted);
  line-height: 1.4;
}

.tab-switcher {
  display: flex;
  gap: 10px;
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--color-border);
  flex-wrap: wrap;
}

.tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 16px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-surface-elevated);
  color: var(--color-text-muted);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
}

.tab-btn.active {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: #ffffff;
}

.controls-bar {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.filter-row-top {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
}

.filter-row-top .search {
  flex: 1;
  min-width: 240px;
}

.filter-select {
  font-size: 12px;
}

.small-btn {
  padding: 6px 12px;
  min-height: 36px;
}

.declarations-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.dec-card {
  border-left: 4px solid #64748b;
}

.dec-card.is-overdue {
  border-left-color: #ef4444;
}

.dec-card.is-due-soon {
  border-left-color: #f59e0b;
}

.dec-card.is-submitted {
  border-left-color: #8b5cf6;
}

.dec-card-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.dec-title-block h3 {
  margin: 6px 0 0;
  font-size: 15.5px;
  color: var(--color-text-main);
}

.dec-tags {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.code-pill,
.cat-pill,
.freq-pill,
.status-pill {
  font-size: 10.5px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 5px;
}

.code-pill {
  background: rgba(56, 189, 248, 0.14);
  color: var(--color-accent-cyan);
}

.freq-pill {
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
  color: var(--color-text-muted);
}

.countdown-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 12px;
  border: 1px solid currentColor;
}

.dec-meta-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 10px 16px;
  padding: 12px 14px;
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  margin-bottom: 12px;
}

.meta-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.meta-label {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: var(--color-text-muted);
}

.meta-val {
  font-size: 12px;
  color: var(--color-text-main);
}

.muted-hint {
  color: var(--color-text-muted);
  margin-left: 4px;
}

.precheck-box {
  border: 1px solid var(--color-border);
  border-radius: 8px;
  padding: 12px 14px;
  background: rgba(99, 102, 241, 0.04);
  margin-bottom: 10px;
}

.precheck-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.precheck-title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  color: var(--color-text-main);
}

.precheck-count {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
}

.precheck-count.ok {
  background: rgba(16, 185, 129, 0.16);
  color: #10b981;
}

.precheck-count.missing {
  background: rgba(245, 158, 11, 0.18);
  color: #d97706;
}

.mini-link-btn {
  background: transparent;
  border: 1px dashed var(--color-border-hover);
  color: var(--color-primary-hover);
  padding: 3px 9px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.precheck-summary {
  margin: 6px 0 10px;
  font-size: 12px;
  font-weight: 600;
}

.precheck-summary.level-critical { color: #ef4444; }
.precheck-summary.level-warning { color: #d97706; }
.precheck-summary.level-ok { color: #10b981; }
.precheck-summary.level-info { color: var(--color-text-muted); }

.doc-checklist {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.doc-check-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12px;
  color: var(--color-text-main);
  cursor: pointer;
}

.doc-check-row.done .doc-name {
  text-decoration: line-through;
  color: var(--color-text-muted);
}

.doc-note {
  color: var(--color-text-muted);
  font-size: 11.5px;
}

.penalty-note-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 10px;
}

.penalty-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: #f87171;
  background: rgba(239, 68, 68, 0.1);
  border: 1px solid rgba(239, 68, 68, 0.25);
  padding: 6px 10px;
  border-radius: 6px;
}

.dec-notes {
  margin: 0;
  font-size: 12px;
  color: var(--color-text-muted);
}

.dec-card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  border-top: 1px solid var(--color-border);
  padding-top: 10px;
}

.receipt-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #a78bfa;
  font-size: 12px;
}

.small-hint {
  font-size: 11.5px;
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
  gap: 5px;
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
  border-radius: 6px;
  padding: 6px 11px;
  font-size: 11.5px;
  color: var(--color-text-main);
  font-weight: 600;
  cursor: pointer;
  transition: all 0.18s ease;
}

.action-btn:hover {
  border-color: var(--color-border-hover);
  background: var(--color-surface-hover);
}

.action-btn.primary-action {
  background: var(--color-primary-light);
  border-color: rgba(59, 130, 246, 0.45);
  color: var(--color-primary-hover);
}

.action-btn.text-danger {
  color: #f87171;
}

.archive-view {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.archive-year-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 14px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--color-border);
}

.year-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.year-title h3 {
  margin: 0;
  font-size: 16px;
}

.year-count {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-muted);
}

.archive-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
  gap: 14px;
}

.archive-card {
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.archive-card.awaiting-archive {
  border-color: rgba(167, 139, 250, 0.45);
}

.archive-card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.folder-tag {
  font-size: 11px;
  font-weight: 700;
  color: var(--color-text-main);
  background: rgba(16, 185, 129, 0.14);
  padding: 3px 8px;
  border-radius: 6px;
}

.archive-card h4 {
  margin: 0;
  font-size: 14px;
  color: var(--color-text-main);
}

.archive-sub {
  margin: 0;
  font-size: 11.5px;
  color: var(--color-text-muted);
}

.archive-facts {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  padding: 10px;
  border-radius: 8px;
  background: var(--color-surface);
  border: 1px solid var(--color-border-subtle);
}

.archive-facts div {
  display: flex;
  justify-content: space-between;
  gap: 10px;
}

.archive-facts span {
  color: var(--color-text-muted);
}

.archive-card-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: auto;
}

.empty-state {
  text-align: center;
  padding: 40px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.dec-modal {
  max-width: 760px;
}

.form-row-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.form-row-3 {
  display: grid;
  grid-template-columns: 1fr 1fr 120px;
  gap: 12px;
}

.modal-docs-section {
  border: 1px solid var(--color-border);
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.modal-docs-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
  font-weight: 600;
}

.modal-doc-row {
  display: grid;
  grid-template-columns: 20px 1.2fr 1fr 30px;
  gap: 8px;
  align-items: center;
}

.checkbox-inline {
  display: flex !important;
  flex-direction: row !important;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}

.submit-target-name {
  margin: 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
}

.text-success { color: #10b981; }
.text-warning { color: #f59e0b; }
.text-danger { color: #ef4444; }
.text-info { color: #38bdf8; }

@media (max-width: 900px) {
  .dec-kpi-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .form-row-2,
  .form-row-3 {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 600px) {
  .dec-kpi-grid {
    grid-template-columns: 1fr;
  }
}
</style>
