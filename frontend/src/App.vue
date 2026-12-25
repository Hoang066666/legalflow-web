<script setup>
import { ref, computed, watch, onMounted, onUnmounted, defineAsyncComponent } from 'vue';
import {
  Scale, LayoutDashboard, Files, BookOpen, ClipboardCheck,
  CalendarClock, FileCheck2, ShieldAlert, GitBranch, Users, Settings,
  Plus, Menu, X, ArrowUpRight, Sun, Moon, LogOut,
  Database, Server, Cpu, WifiOff, UploadCloud
} from 'lucide-vue-next';
import DashboardPage from './pages/DashboardPage.vue';
import ContractsPage from './pages/ContractsPage.vue';
import ContractWorkspacePage from './pages/ContractWorkspacePage.vue';
import ContractStudioPage from './pages/ContractStudioPage.vue';
import DocumentUploadPage from './pages/DocumentUploadPage.vue';
import LegalPage from './pages/LegalPage.vue';
import CompliancePage from './pages/CompliancePage.vue';
import DeadlinesPage from './pages/DeadlinesPage.vue';
import DeclarationsPage from './pages/DeclarationsPage.vue';
import ReportsPage from './pages/ReportsPage.vue';
import SettingsPage from './pages/SettingsPage.vue';
import ContractForm from './components/ContractForm.vue';
import ConfirmModal from './components/ConfirmModal.vue';
import LoginView from './components/LoginView.vue';
import LegalAssistantWidget from './components/LegalAssistantWidget.vue';
import { todayVN } from './utils/contracts.js';
import {
  authState, isAuthenticated, canEditLegal, isAdmin,
  apiRequest, resolveApiUrl, refreshCurrentUser, clearSession
} from './utils/apiClient.js';

const WorkflowsPage = defineAsyncComponent(() => import('./pages/WorkflowsPage.vue'));

const warning = ref('');
const toast = ref('');
const view = ref('overview');
const workspaceContractId = ref('');
const workspaceTab = ref('overview');
const menu = ref(false);
const editing = ref(null);
const today = ref(todayVN());
const isDark = ref(true);
const contractsLoading = ref(false);
const contractsError = ref('');
const contracts = ref([]);

const confirmDialog = ref({
  open: false,
  title: '',
  message: '',
  danger: true,
  action: null,
});

// Honest initial state before first /api/health probe
const health = ref({
  db: false,
  api: false,
  n8n: false,
  aiEngine: false,
  automationReady: false,
  checked: false,
});

const nav = computed(() => [
  { id: 'overview', name: 'Tổng quan', icon: LayoutDashboard, description: 'Bảng điều khiển tổng hợp tình hình hợp đồng, nghĩa vụ và rủi ro' },
  { id: 'upload', name: 'Tiếp nhận tài liệu', icon: UploadCloud, description: 'Tải lên TXT, DOCX, PDF và tự động nhận diện điều khoản hợp đồng' },
  { id: 'contracts', name: 'Hợp đồng', icon: Files, description: 'Lưu trữ, rà soát nội dung và theo dõi toàn bộ hồ sơ hợp đồng' },
  { id: 'studio', name: 'Soạn thảo & Phân tích', icon: Plus, description: 'Tạo bản nháp từ mẫu chuẩn, tóm tắt thông minh và so sánh phiên bản' },
  { id: 'laws', name: 'Theo dõi luật', icon: BookOpen, description: 'Tra cứu văn bản pháp luật và đánh giá tác động đến hợp đồng' },
  { id: 'compliance', name: 'Kiểm tra tuân thủ', icon: ClipboardCheck, description: 'Đối chiếu hợp đồng theo bộ tiêu chí pháp lý và ghi nhận bằng chứng' },
  { id: 'deadlines', name: 'Thời hạn & Nghĩa vụ', icon: CalendarClock, description: 'Theo dõi mốc thanh toán, nghiệm thu, gia hạn và lịch thực hiện' },
  { id: 'declarations', name: 'Kê khai bắt buộc', icon: FileCheck2, description: 'Quản lý tờ khai định kỳ, chuẩn bị hồ sơ và nhắc hạn nộp' },
  { id: 'reports', name: 'Cảnh báo & Báo cáo', icon: ShieldAlert, description: 'Tổng hợp cảnh báo rủi ro, nhắc việc và xuất báo cáo điều hành' },
  { id: 'workflows', name: 'Vận hành tự động', icon: GitBranch, description: 'Theo dõi trạng thái các luồng xử lý tự động và lịch sử thực thi' },
  {
    id: 'settings',
    name: isAdmin.value ? 'Quản trị & Cài đặt' : 'Tài khoản & Bảo mật',
    icon: Settings,
    description: isAdmin.value
      ? 'Quản lý tài khoản người dùng, sao lưu dữ liệu và trạng thái hệ thống'
      : 'Thông tin tài khoản và bảo mật mật khẩu cá nhân',
  },
]);

const navGroups = computed(() => [
  { label: 'ĐIỀU HÀNH', items: nav.value.filter((item) => item.id === 'overview') },
  { label: 'HỢP ĐỒNG', items: nav.value.filter((item) => ['upload', 'contracts', 'studio'].includes(item.id)) },
  { label: 'PHÁP LÝ & TUÂN THỦ', items: nav.value.filter((item) => ['laws', 'compliance', 'deadlines', 'declarations', 'reports'].includes(item.id)) },
  { label: isAdmin.value ? 'QUẢN TRỊ' : 'VẬN HÀNH & TÀI KHOẢN', items: nav.value.filter((item) => ['settings', 'workflows'].includes(item.id)) },
]);

const current = computed(() => {
  if (view.value === 'workspace') {
    return {
      id: 'workspace',
      name: 'Chi tiết hợp đồng',
      description: 'Quản lý toàn diện nội dung, điều khoản, phiên bản, rủi ro, tuân thủ và nghĩa vụ hợp đồng',
    };
  }
  return nav.value.find((n) => n.id === view.value) || nav.value[0];
});

const roleLabel = computed(() => {
  const map = {
    admin: 'Quản trị viên (Admin)',
    user: 'Người dùng',
    legal: 'Người dùng',
    finance: 'Người dùng',
    viewer: 'Người dùng',
  };
  return map[authState.user?.role] || authState.user?.role || '';
});

let toastTimer;
let healthTimer;
const calendarTimer = setInterval(() => {
  today.value = todayVN();
}, 30000);

function notify(message) {
  toast.value = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.value = '';
  }, 4500);
}

async function checkSystemHealth() {
  try {
    const resApi = await fetch(resolveApiUrl('/api/health'), {
      cache: 'no-store',
      signal: AbortSignal.timeout(65000),
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    health.value.api = Boolean(resApi?.ok);
    health.value.db = Boolean(resApi?.database === 'postgresql');
    health.value.n8n = Boolean(resApi?.n8n);
    health.value.aiEngine = Boolean(resApi?.aiEngine);
    health.value.automationReady = Boolean(resApi?.automationReady ?? (resApi?.n8n || resApi?.aiEngine));
    health.value.checked = true;
    authState.online = health.value.api;
  } catch {
    health.value.api = false;
    health.value.db = false;
    health.value.n8n = false;
    health.value.aiEngine = false;
    health.value.automationReady = false;
    health.value.checked = true;
    authState.online = false;
  }
}

async function fetchContracts(silent = false) {
  if (!isAuthenticated.value) return [];
  if (!silent) contractsLoading.value = true;
  contractsError.value = '';
  try {
    const data = await apiRequest('/api/contracts');
    if (Array.isArray(data)) {
      contracts.value = data.map((c) => ({
        id: c.id,
        title: c.title || 'Hợp đồng không tên',
        partner: c.partner || 'Đối tác chưa xác định',
        type: c.type || 'Dịch vụ',
        stage: c.stage || 'draft',
        start: c.start || '',
        end: c.end || '',
        content: c.content || '',
        contractValue: c.contractValue ?? null,
        currency: c.currency || 'VND',
        riskLevel: c.riskLevel || 'LOW',
        clauseCount: c.clauseCount || 0,
        openAlertCount: c.openAlertCount || 0,
        pendingObligationCount: c.pendingObligationCount || 0,
      }));
      warning.value = '';
      return contracts.value;
    }
  } catch (err) {
    contractsError.value = err.message;
    if (!silent) warning.value = err.message;
  } finally {
    if (!silent) contractsLoading.value = false;
  }
  return contracts.value;
}

let hashReady = false;
let syncingFromHash = false;

function buildHash(v, contractId, tab) {
  if (v === 'workspace' && contractId) {
    const cleanTab = tab && tab !== 'overview' ? `?tab=${encodeURIComponent(tab)}` : '';
    return `#/contracts/${encodeURIComponent(contractId)}${cleanTab}`;
  }
  return `#/${v || 'overview'}`;
}

function applyHash() {
  const raw = (window.location.hash || '').replace(/^#\/?/, '').trim();
  if (!raw) return false;
  const [pathPart, queryPart = ''] = raw.split('?');
  const segments = pathPart.split('/').filter(Boolean);
  const params = new URLSearchParams(queryPart);
  syncingFromHash = true;
  try {
    if ((segments[0] === 'contracts' || segments[0] === 'workspace') && segments[1]) {
      workspaceContractId.value = decodeURIComponent(segments[1]);
      workspaceTab.value = params.get('tab') || 'overview';
      view.value = 'workspace';
      menu.value = false;
      return true;
    }
    const candidate = segments[0] || 'overview';
    const allowedIds = (navGroups.value || []).flatMap((g) => (g.items || []).map((i) => i.id));
    view.value = allowedIds.includes(candidate) ? candidate : 'overview';
    if (view.value !== 'workspace') workspaceContractId.value = '';
    menu.value = false;
    return true;
  } finally {
    syncingFromHash = false;
  }
}

watch([view, workspaceContractId, workspaceTab], ([v, cid, tab]) => {
  if (!isAuthenticated.value || !hashReady || syncingFromHash) return;
  const nextHash = buildHash(v, cid, tab);
  if (window.location.hash !== nextHash) {
    window.location.hash = nextHash;
  }
});

function openWorkspace(contractOrId, tab = 'overview') {
  const id = typeof contractOrId === 'string' ? contractOrId : contractOrId?.id;
  if (!id) return;
  workspaceContractId.value = id;
  workspaceTab.value = tab || 'overview';
  view.value = 'workspace';
  menu.value = false;
}

function onContractSaved(newContract) {
  if (newContract?.id) {
    notify(`Đã lưu hợp đồng "${newContract.title}".`);
  }
  fetchContracts(true);
}

function toggleTheme() {
  isDark.value = !isDark.value;
  document.documentElement.classList.toggle('light', !isDark.value);
  try {
    localStorage.setItem('legalflow_theme', isDark.value ? 'dark' : 'light');
  } catch {}
}

async function initAfterAuth() {
  applyHash();
  hashReady = true;
  const syncedHash = buildHash(view.value, workspaceContractId.value, workspaceTab.value);
  if (window.location.hash !== syncedHash) {
    window.history.replaceState(null, '', syncedHash);
  }
  await Promise.all([checkSystemHealth(), fetchContracts()]);
}

watch(isAuthenticated, (authed) => {
  if (authed) {
    initAfterAuth();
  } else {
    contracts.value = [];
  }
});

function handleVisibilityPoll() {
  if (!document.hidden) {
    checkSystemHealth();
    if (isAuthenticated.value) {
      fetchContracts(true);
    }
  }
}

onMounted(async () => {
  const savedTheme = localStorage.getItem('legalflow_theme');
  if (savedTheme === 'light') {
    isDark.value = false;
    document.documentElement.classList.add('light');
  } else {
    isDark.value = true;
    document.documentElement.classList.remove('light');
  }

  await refreshCurrentUser();
  await checkSystemHealth();
  if (isAuthenticated.value) {
    applyHash();
    hashReady = true;
    const syncedHash = buildHash(view.value, workspaceContractId.value, workspaceTab.value);
    if (window.location.hash !== syncedHash) {
      window.history.replaceState(null, '', syncedHash);
    }
    await fetchContracts();
  }
  window.addEventListener('hashchange', applyHash);
  document.addEventListener('visibilitychange', handleVisibilityPoll);

  healthTimer = setInterval(() => {
    if (document.hidden) return;
    checkSystemHealth();
    if (isAuthenticated.value) {
      fetchContracts(true);
    }
  }, 20000);
});

onUnmounted(() => {
  clearInterval(calendarTimer);
  clearInterval(healthTimer);
  clearTimeout(toastTimer);
  window.removeEventListener('hashchange', applyHash);
  document.removeEventListener('visibilitychange', handleVisibilityPoll);
});

function navigate(id) {
  if (id === 'team' && !isAdmin.value) {
    view.value = 'overview';
    menu.value = false;
    return;
  }
  if (id === 'team') {
    view.value = 'settings';
    menu.value = false;
    return;
  }
  view.value = id;
  menu.value = false;
  if ((id === 'contracts' || id === 'overview') && isAuthenticated.value) {
    fetchContracts(true);
  }
}

function createContract() {
  if (!canEditLegal.value) {
    notify('Tài khoản của bạn không có quyền tạo hợp đồng mới.');
    return;
  }
  editing.value = {
    title: '',
    partner: '',
    type: 'Dịch vụ',
    stage: 'draft',
    start: '',
    end: '',
    contractValue: '',
    currency: 'VND',
    content: '',
  };
  menu.value = false;
}

async function saveContract(c) {
  try {
    const isExisting = Boolean(c.id);
    const url = isExisting ? `/api/contracts/${encodeURIComponent(c.id)}` : '/api/contracts';
    const method = isExisting ? 'PATCH' : 'POST';
    await apiRequest(url, {
      method,
      body: {
        title: c.title,
        partner: c.partner,
        type: c.type,
        stage: c.stage,
        start: c.start || null,
        end: c.end || null,
        contractValue: c.contractValue !== '' && c.contractValue != null ? Number(c.contractValue) : null,
        currency: c.currency || 'VND',
        content: c.content,
        changeNote: isExisting ? 'Cập nhật thông tin hợp đồng' : 'Khởi tạo hợp đồng mới',
      },
    });
    editing.value = null;
    await fetchContracts();
    notify('Đã lưu hợp đồng thành công.');
  } catch (err) {
    warning.value = `Lỗi lưu hợp đồng: ${err.message}`;
  }
}

function requestDeleteContract(id) {
  if (!canEditLegal.value) return;
  const target = contracts.value.find((c) => c.id === id);
  confirmDialog.value = {
    open: true,
    title: 'Xóa hợp đồng?',
    message: `Bạn có chắc muốn xóa "${target?.title || id}"? Toàn bộ điều khoản, lịch sử phiên bản, kiểm tra tuân thủ và cảnh báo liên kết cũng sẽ bị xóa.`,
    danger: true,
    action: async () => {
      await apiRequest(`/api/contracts/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (view.value === 'workspace' && workspaceContractId.value === id) {
        view.value = 'contracts';
      }
      await fetchContracts();
      notify('Đã xóa hợp đồng.');
    },
  };
}

function requestResetDemo() {
  if (!canEditLegal.value) return;
  confirmDialog.value = {
    open: true,
    title: 'Nạp lại dữ liệu hợp đồng mẫu?',
    message: 'Thao tác này sẽ khôi phục 3 hợp đồng mẫu vào không gian làm việc của bạn.',
    danger: false,
    action: async () => {
      await apiRequest('/api/contracts/reset-demo', { method: 'POST' });
      await fetchContracts();
      notify('Đã khôi phục 3 hợp đồng mẫu.');
    },
  };
}

const confirmBusy = ref(false);
async function executeConfirmAction() {
  if (!confirmDialog.value.action || confirmBusy.value) return;
  confirmBusy.value = true;
  try {
    await confirmDialog.value.action();
    confirmDialog.value.open = false;
  } catch (err) {
    warning.value = err.message || 'Thao tác thất bại.';
    confirmDialog.value.open = false;
  } finally {
    confirmBusy.value = false;
  }
}

async function handleLogout() {
  try {
    await apiRequest('/api/auth/logout', { method: 'POST' });
  } catch {}
  clearSession();
  contracts.value = [];
  workspaceContractId.value = '';
  workspaceTab.value = 'overview';
  hashReady = false;
  warning.value = '';
  toast.value = '';
  view.value = 'overview';
  if (window.location.hash) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}
</script>

<template>
  <!-- Login View when Unauthenticated -->
  <LoginView
    v-if="!isAuthenticated"
    @authenticated="() => {}"
  />

  <!-- Main Authenticated Application Shell -->
  <div v-else class="app-shell">
    <button v-if="menu" class="sidebar-overlay" aria-label="Đóng menu" @click="menu = false"></button>

    <!-- Sidebar Navigation -->
    <aside class="sidebar" :class="{ open: menu }">
      <a class="brand" href="#" @click.prevent="navigate('overview')">
        <span><Scale :size="22" /></span>
        legalflow<span class="brand-dot">.</span>
      </a>

      <div class="workspace">
        <span class="workspace-symbol">LF</span>
        <div>
          <b>Không gian làm việc</b>
          <small>{{ isAdmin ? 'Quản trị hệ thống' : 'Trợ lý pháp lý' }}</small>
        </div>
        <button class="icon-button mobile-close" aria-label="Đóng menu" @click="menu = false">
          <X :size="18" />
        </button>
      </div>

      <nav aria-label="Điều hướng chính">
        <section v-for="group in navGroups" :key="group.label" class="nav-group" :aria-label="group.label">
          <span class="nav-label">{{ group.label }}</span>
          <button
            v-for="item in group.items"
            :key="item.id"
            :class="{ active: view === item.id || (view === 'workspace' && item.id === 'contracts') }"
            :aria-current="view === item.id || (view === 'workspace' && item.id === 'contracts') ? 'page' : undefined"
            @click="navigate(item.id)"
          >
            <component :is="item.icon" :size="17" />
            <span>{{ item.name }}</span>
            <span v-if="item.id === 'contracts'" class="nav-count">{{ contracts.length }}</span>
          </button>
        </section>
      </nav>

      <div class="sidebar-bottom">
        <div class="profile" style="justify-content: space-between;">
          <div style="display: flex; align-items: center; gap: 10px; min-width: 0;">
            <span class="avatar">{{ (authState.user?.fullName || authState.user?.username || 'U').slice(0, 1).toUpperCase() }}</span>
            <div style="min-width: 0;">
              <b style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block;">{{ authState.user?.fullName || authState.user?.username }}</b>
              <small>{{ roleLabel }}</small>
            </div>
          </div>
          <button class="icon-button" title="Đăng xuất" aria-label="Đăng xuất" @click="handleLogout">
            <LogOut :size="16" />
          </button>
        </div>
      </div>
    </aside>

    <!-- Main Workspace Area -->
    <main>
      <header class="topbar">
        <div class="breadcrumb">
          <button class="icon-button mobile-toggle" aria-label="Mở menu" @click="menu = true">
            <Menu :size="22" />
          </button>
          <span>LegalFlow</span>
          <span>/</span>
          <b>{{ current.name }}</b>
        </div>

        <div class="topbar-actions">
          <div v-if="isAdmin" class="telemetry-group">
            <span class="tele-chip" :class="health.db ? 'live' : 'warn'" title="Trạng thái cơ sở dữ liệu">
              <span class="tele-dot"></span>
              <Database :size="13" /> Dữ liệu {{ health.checked ? (health.db ? 'OK' : 'Lỗi') : '...' }}
            </span>
            <span class="tele-chip" :class="health.api ? 'live' : 'warn'" title="Trạng thái máy chủ API">
              <span class="tele-dot"></span>
              <Server :size="13" /> Máy chủ {{ health.checked ? (health.api ? 'OK' : 'Lỗi') : '...' }}
            </span>
            <span class="tele-chip" :class="health.automationReady ? 'live' : 'warn'" title="Trạng thái xử lý tự động & AI">
              <span class="tele-dot"></span>
              <Cpu :size="13" /> AI & Tự động {{ health.checked ? (health.automationReady ? 'OK' : 'Tắt') : '...' }}
            </span>
          </div>

          <button
            class="theme-toggle-btn"
            :title="isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'"
            @click="toggleTheme"
          >
            <Sun v-if="isDark" :size="17" />
            <Moon v-else :size="17" />
          </button>
        </div>
      </header>

      <div class="main-content">
        <div class="page-heading">
          <div>
            <span class="eyebrow">{{ isAdmin ? 'QUẢN TRỊ HỆ THỐNG' : 'KHÔNG GIAN LÀM VIỆC' }}</span>
            <h1>{{ current.name }}</h1>
            <p>{{ current.description }}</p>
          </div>
          <button v-if="isAdmin && view === 'overview'" class="button secondary" @click="navigate('workflows')">
            <GitBranch :size="16" /> Quản lý tự động hóa
          </button>
        </div>

        <!-- Real Connection Banner -->
        <div v-if="authState.wakingUp" class="warn-banner" role="status">
          <span>
            <b>Đang khởi động máy chủ:</b> Hệ thống đang thức dậy sau thời gian nghỉ (có thể mất 30–60 giây cho lượt đầu tiên). Vui lòng đợi trong giây lát...
          </span>
        </div>
        <div v-else-if="health.checked && (!health.api || !health.db)" class="offline-banner" role="alert">
          <WifiOff :size="16" />
          <span>
            <b>Mất kết nối máy chủ:</b> Không thể truy cập hệ thống lưu trữ. Vui lòng kiểm tra kết nối và bấm Thử lại.
          </span>
          <button class="button secondary" style="margin-left: auto;" @click="initAfterAuth">Kết nối lại</button>
        </div>
        <div v-else-if="isAdmin && health.checked && !health.automationReady" class="warn-banner">
          <span>
            <b>Lưu ý vận hành:</b> Dịch vụ xử lý AI tự động hiện chưa kết nối — các thao tác quản lý dữ liệu vẫn hoạt động bình thường.
          </span>
        </div>

        <p v-if="warning" class="form-error" role="alert">{{ warning }}</p>

        <!-- Dynamic Views -->
        <div class="view-content view-animate" :key="view + workspaceContractId">
          <DocumentUploadPage
            v-if="view === 'upload'"
            :contracts="contracts"
            @contract-saved="onContractSaved"
            @open-workspace="openWorkspace"
          />
          <DashboardPage
            v-else-if="view === 'overview'"
            :contracts="contracts"
            :today="today"
            @navigate="navigate"
            @new="createContract"
            @open-workspace="openWorkspace"
          />
          <ContractsPage
            v-else-if="view === 'contracts'"
            :contracts="contracts"
            :loading="contractsLoading"
            :error-msg="contractsError"
            :today="today"
            @new="createContract"
            @open="editing = { ...$event }"
            @open-workspace="openWorkspace"
            @open-upload="navigate('upload')"
            @delete="requestDeleteContract"
            @refresh="fetchContracts(false)"
          />
          <ContractWorkspacePage
            v-else-if="view === 'workspace'"
            :contract-id="workspaceContractId"
            :initial-tab="workspaceTab"
            :today="today"
            @back="navigate('contracts')"
            @edit-contract="editing = { ...$event }"
            @navigate="navigate"
            @tab-change="workspaceTab = $event"
            @updated="fetchContracts(true)"
            @notify="notify"
          />
          <ContractStudioPage
            v-else-if="view === 'studio'"
            :contracts="contracts"
            @navigate="navigate"
            @open-workspace="openWorkspace"
            @contract-created="fetchContracts(true)"
          />
          <LegalPage
            v-else-if="view === 'laws'"
            :contracts="contracts"
            @open-contract="openWorkspace($event.id || $event)"
          />
          <CompliancePage
            v-else-if="view === 'compliance'"
            :contracts="contracts"
            @navigate="navigate"
            @open-contract="openWorkspace($event.id || $event)"
          />
          <DeadlinesPage
            v-else-if="view === 'deadlines'"
            :contracts="contracts"
            :today="today"
            @navigate="navigate"
            @open-contract="openWorkspace($event.id || $event)"
          />
          <DeclarationsPage
            v-else-if="view === 'declarations'"
            :today="today"
            @navigate="navigate"
          />
          <ReportsPage
            v-else-if="view === 'reports'"
            :contracts="contracts"
            :today="today"
            @navigate="navigate"
            @open-contract="openWorkspace($event.id || $event)"
          />
          <WorkflowsPage v-else-if="view === 'workflows' && isAdmin" @navigate="navigate" />
          <SettingsPage
            v-else-if="view === 'settings'"
            :health="health"
            :contract-count="contracts.length"
            @refresh="initAfterAuth"
            @reset="requestResetDemo"
            @notify="notify"
          />
        </div>

        <footer>
          <span>LEGALFLOW · TRỢ LÝ QUẢN TRỊ HỢP ĐỒNG & TUÂN THỦ PHÁP LÝ</span>
          <span>Không gian làm việc đồng bộ thời gian thực</span>
        </footer>
      </div>
    </main>

    <ContractForm
      v-if="editing"
      :contract="editing"
      @close="editing = null"
      @save="saveContract"
    />

    <ConfirmModal
      :open="confirmDialog.open"
      :title="confirmDialog.title"
      :message="confirmDialog.message"
      :danger="confirmDialog.danger"
      :loading="confirmBusy"
      @cancel="confirmDialog.open = false"
      @confirm="executeConfirmAction"
    />

    <div v-if="toast" role="status" class="toast">{{ toast }}</div>

    <LegalAssistantWidget
      :contracts="contracts"
      :active-view="view"
      :active-view-label="current.name"
      :workspace-contract-id="workspaceContractId"
      :ai-online="health.aiEngine"
      @navigate="navigate"
    />
  </div>
</template>
