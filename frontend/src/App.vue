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
import TeamPage from './pages/TeamPage.vue';
import SettingsPage from './pages/SettingsPage.vue';
import ContractForm from './components/ContractForm.vue';
import ConfirmModal from './components/ConfirmModal.vue';
import LoginView from './components/LoginView.vue';
import { todayVN } from './utils/contracts.js';
import {
  authState, isAuthenticated, canEditLegal, isAdmin,
  apiRequest, refreshCurrentUser, clearSession
} from './utils/apiClient.js';

const WorkflowsPage = defineAsyncComponent(() => import('./pages/WorkflowsPage.vue'));

const warning = ref('');
const toast = ref('');
const view = ref('overview');
const workspaceContractId = ref('');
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
  checked: false,
});

const nav = [
  { id: 'overview', name: 'Tổng quan', icon: LayoutDashboard, description: 'Bảng điều hành & chỉ số thực tế PostgreSQL' },
  { id: 'upload', name: 'Tiếp nhận tài liệu', icon: UploadCloud, description: 'WF01–WF02 · Đọc TXT/DOCX/PDF & bóc tách điều khoản' },
  { id: 'contracts', name: 'Hợp đồng', icon: Files, description: 'Kho hợp đồng & Không gian làm việc 13 phân hệ' },
  { id: 'studio', name: 'Soạn thảo & Phân tích', icon: Plus, description: 'WF04–WF06 · Soạn nháp, tóm tắt AI & so sánh phiên bản' },
  { id: 'laws', name: 'Theo dõi luật', icon: BookOpen, description: 'WF07–WF09 · Văn bản pháp luật & phân tích tác động' },
  { id: 'compliance', name: 'Kiểm tra tuân thủ', icon: ClipboardCheck, description: 'WF10 · Checklist tuân thủ & đối chiếu tiêu chí pháp lý' },
  { id: 'deadlines', name: 'Thời hạn & Nghĩa vụ', icon: CalendarClock, description: 'WF11 · Theo dõi hạn hợp đồng, bàn giao & thanh toán' },
  { id: 'declarations', name: 'Kê khai bắt buộc', icon: FileCheck2, description: 'WF14 · Tờ khai định kỳ, đếm ngược hạn nộp & lưu trữ' },
  { id: 'reports', name: 'Cảnh báo & Báo cáo', icon: ShieldAlert, description: 'WF12 · Tổng hợp cảnh báo rủi ro & xuất báo cáo' },
  { id: 'workflows', name: 'Trung tâm quy trình', icon: GitBranch, description: 'Giám sát, trạng thái & thực thi 13 quy trình n8n' },
  { id: 'team', name: 'Thành viên', icon: Users, description: 'Phân công vai trò & cơ chế phối hợp nhóm' },
  { id: 'settings', name: 'Quản trị & Cài đặt', icon: Settings, description: 'Môi trường hệ thống, tài khoản RBAC & sao lưu DB' },
];

const navGroups = [
  { label: 'ĐIỀU HÀNH', items: nav.filter((item) => ['overview', 'workflows'].includes(item.id)) },
  { label: 'HỢP ĐỒNG', items: nav.filter((item) => ['upload', 'contracts', 'studio'].includes(item.id)) },
  { label: 'PHÁP LÝ & TUÂN THỦ', items: nav.filter((item) => ['laws', 'compliance', 'deadlines', 'declarations', 'reports'].includes(item.id)) },
  { label: 'QUẢN TRỊ', items: nav.filter((item) => ['team', 'settings'].includes(item.id)) },
];

const current = computed(() => {
  if (view.value === 'workspace') {
    return {
      id: 'workspace',
      name: 'Không gian quản lý hợp đồng',
      description: 'Xử lý toàn diện nội dung, điều khoản, AI, phiên bản, tuân thủ, nghĩa vụ, luật & cảnh báo',
    };
  }
  return nav.find((n) => n.id === view.value) || nav[0];
});

const roleLabel = computed(() => {
  const map = {
    admin: 'Quản trị viên (Admin)',
    legal: 'Chuyên viên Pháp chế',
    finance: 'Kế toán & Tuân thủ',
    viewer: 'Chỉ xem (Viewer)',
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
    const resApi = await fetch('/api/health', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    health.value.api = Boolean(resApi?.ok);
    health.value.db = Boolean(resApi?.database === 'postgresql');
    health.value.n8n = Boolean(resApi?.n8n);
    health.value.checked = true;
    authState.online = health.value.api;
  } catch {
    health.value.api = false;
    health.value.db = false;
    health.value.n8n = false;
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

function openWorkspace(contractOrId) {
  const id = typeof contractOrId === 'string' ? contractOrId : contractOrId?.id;
  if (!id) return;
  workspaceContractId.value = id;
  view.value = 'workspace';
  menu.value = false;
}

function onContractSaved(newContract) {
  if (newContract?.id) {
    notify(`Đã lưu "${newContract.title}" vào PostgreSQL.`);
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
  await Promise.all([checkSystemHealth(), fetchContracts()]);
}

watch(isAuthenticated, (authed) => {
  if (authed) {
    initAfterAuth();
  } else {
    contracts.value = [];
  }
});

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
    await fetchContracts();
  }

  healthTimer = setInterval(() => {
    checkSystemHealth();
    if (isAuthenticated.value) {
      fetchContracts(true);
    }
  }, 8000);
});

onUnmounted(() => {
  clearInterval(calendarTimer);
  clearInterval(healthTimer);
  clearTimeout(toastTimer);
});

function navigate(id) {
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
    notify('Đã lưu hợp đồng vào PostgreSQL.');
  } catch (err) {
    warning.value = `Lỗi lưu hợp đồng: ${err.message}`;
  }
}

function requestDeleteContract(id) {
  if (!canEditLegal.value) return;
  const target = contracts.value.find((c) => c.id === id);
  confirmDialog.value = {
    open: true,
    title: 'Xóa hợp đồng khỏi PostgreSQL?',
    message: `Bạn có chắc muốn xóa "${target?.title || id}"? Toàn bộ điều khoản, lịch sử phiên bản, kiểm tra tuân thủ và cảnh báo liên kết cũng sẽ bị xóa.`,
    danger: true,
    action: async () => {
      await apiRequest(`/api/contracts/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (view.value === 'workspace' && workspaceContractId.value === id) {
        view.value = 'contracts';
      }
      await fetchContracts();
      notify('Đã xóa hợp đồng khỏi PostgreSQL.');
    },
  };
}

function requestResetDemo() {
  if (!isAdmin.value) return;
  confirmDialog.value = {
    open: true,
    title: 'Khôi phục dữ liệu hợp đồng mẫu?',
    message: 'Thao tác này ghi/cập nhật 3 hợp đồng mẫu (demo-1, demo-2, demo-3) trực tiếp vào bảng contracts trên PostgreSQL.',
    danger: false,
    action: async () => {
      await apiRequest('/api/contracts/reset-demo', { method: 'POST' });
      await fetchContracts();
      notify('Đã khôi phục hợp đồng mẫu trong PostgreSQL.');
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
  warning.value = '';
  toast.value = '';
  view.value = 'overview';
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
          <b>LegalFlow Enterprise</b>
          <small>POSTGRESQL + N8N ENGINE</small>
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
        <div class="build-note">
          <GitBranch :size="18" />
          <b>13 Quy trình tự động</b>
          <p>WF01–WF12 & WF14 đồng bộ trực tiếp với PostgreSQL.</p>
          <button class="text-button" @click="navigate('workflows')">
            Mở Trung tâm quy trình <ArrowUpRight :size="14" />
          </button>
        </div>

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
          <div class="telemetry-group">
            <span class="tele-chip" :class="health.db ? 'live' : 'warn'" title="Trạng thái PostgreSQL">
              <span class="tele-dot"></span>
              <Database :size="13" /> PostgreSQL {{ health.checked ? (health.db ? 'OK' : 'Offline') : '...' }}
            </span>
            <span class="tele-chip" :class="health.api ? 'live' : 'warn'" title="Trạng thái Backend Express API">
              <span class="tele-dot"></span>
              <Server :size="13" /> API {{ health.checked ? (health.api ? 'OK' : 'Offline') : '...' }}
            </span>
            <span class="tele-chip" :class="health.n8n ? 'live' : 'warn'" title="Trạng thái n8n Engine">
              <span class="tele-dot"></span>
              <Cpu :size="13" /> n8n {{ health.checked ? (health.n8n ? 'OK' : 'Offline') : '...' }}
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
            <span class="eyebrow">LEGALFLOW ENTERPRISE · {{ roleLabel.toUpperCase() }}</span>
            <h1>{{ current.name }}</h1>
            <p>{{ current.description }}</p>
          </div>
          <button v-if="view === 'overview'" class="button secondary" @click="navigate('workflows')">
            <GitBranch :size="16" /> Trung tâm quy trình n8n
          </button>
        </div>

        <!-- Real Connection Banner -->
        <div v-if="health.checked && (!health.api || !health.db)" class="offline-banner" role="alert">
          <WifiOff :size="16" />
          <span>
            <b>Mất kết nối máy chủ:</b> Không thể truy cập Backend API hoặc PostgreSQL. Giao diện không sử dụng dữ liệu giả; vui lòng kiểm tra dịch vụ và bấm Thử lại.
          </span>
          <button class="button secondary" style="margin-left: auto;" @click="initAfterAuth">Kết nối lại</button>
        </div>
        <div v-else-if="health.checked && !health.n8n" class="warn-banner">
          <span>
            <b>Lưu ý:</b> PostgreSQL & Backend API đang hoạt động bình thường, nhưng <b>n8n Automation Engine</b> chưa kết nối — các thao tác quản trị DB vẫn hoạt động, còn lệnh kích hoạt workflow AI sẽ báo lỗi cho đến khi n8n trực tuyến.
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
            @delete="requestDeleteContract"
            @refresh="fetchContracts(false)"
          />
          <ContractWorkspacePage
            v-else-if="view === 'workspace'"
            :contract-id="workspaceContractId"
            :today="today"
            @back="navigate('contracts')"
            @edit-contract="editing = { ...$event }"
            @navigate="navigate"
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
          <WorkflowsPage v-else-if="view === 'workflows'" @navigate="navigate" />
          <TeamPage v-else-if="view === 'team'" @navigate="navigate" />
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
          <span>LEGALFLOW · HỆ THỐNG QUẢN TRỊ HỢP ĐỒNG & PHÁP CHẾ DOANH NGHIỆP</span>
          <span>PostgreSQL · Node.js Express · Vue 3 · n8n Engine</span>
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
  </div>
</template>
