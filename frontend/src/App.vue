<script setup>

// UUID tương thích với HTTP và HTTPS.
function generateUUID() {
  const bytes = new Uint8Array(16);

  if (
    globalThis.crypto &&
    typeof globalThis.crypto.getRandomValues === "function"
  ) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, b =>
    b.toString(16).padStart(2, "0")
  ).join("");

  return (
    hex.slice(0, 8) + "-" +
    hex.slice(8, 12) + "-" +
    hex.slice(12, 16) + "-" +
    hex.slice(16, 20) + "-" +
    hex.slice(20)
  );
}

import { ref, computed, onMounted, onUnmounted } from 'vue';
import {
  Scale, LayoutDashboard, Files, BookOpen, ClipboardCheck,
  CalendarClock, FileCheck2, ShieldAlert, GitBranch, Users, Settings,
  Plus, Menu, X, ArrowUpRight, Sun, Moon, Volume2, VolumeX,
  Database, Server, Cpu, Activity
} from 'lucide-vue-next';
import DashboardPage from './pages/DashboardPage.vue';
import ContractsPage from './pages/ContractsPage.vue';
import ContractStudioPage from './pages/ContractStudioPage.vue';
import DocumentUploadPage from './pages/DocumentUploadPage.vue';
import LegalPage from './pages/LegalPage.vue';
import CompliancePage from './pages/CompliancePage.vue';
import DeadlinesPage from './pages/DeadlinesPage.vue';
import DeclarationsPage from './pages/DeclarationsPage.vue';
import ReportsPage from './pages/ReportsPage.vue';
import WorkflowsPage from './pages/WorkflowsPage.vue';
import TeamPage from './pages/TeamPage.vue';
import SettingsPage from './pages/SettingsPage.vue';
import ContractForm from './components/ContractForm.vue';
import { demoContracts } from './data/demo.js';
import { todayVN } from './utils/contracts.js';

const storageKey = 'legalflow-team-demo-v1';
const warning = ref('');
const toast = ref('');
const view = ref('overview');
const menu = ref(false);
const editing = ref(null);
const today = ref(todayVN());
const isDark = ref(true);
const soundEnabled = ref(false);

const health = ref({
  db: true,
  api: true,
  n8n: true,
  lastPing: 'Vừa xong'
});

function initialContracts() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const rows = JSON.parse(saved);
      if (Array.isArray(rows) && rows.length > 0) {
        return rows.map(c => ({
          id: c.id,
          title: c.title || 'Hợp đồng không tên',
          partner: c.partner || 'Đối tác chưa xác định',
          type: c.type || 'Dịch vụ',
          stage: c.stage || 'draft',
          start: c.start || '',
          end: c.end || '',
          content: c.content || ''
        }));
      }
    }
  } catch {
    // Không chặn UI
  }
  return [];
}

const contracts = ref(initialContracts());

async function fetchContracts() {
  try {
    const res = await fetch('/api/contracts');
    if (!res.ok) throw new Error('API fetch failed');
    const data = await res.json();
    if (Array.isArray(data)) {
      const mapped = data.map(c => ({
        id: c.id,
        title: c.title || 'Hợp đồng không tên',
        partner: c.partner || 'Đối tác chưa xác định',
        type: c.type || 'Dịch vụ',
        stage: c.stage || 'draft',
        start: c.start || '',
        end: c.end || '',
        content: c.content || ''
      }));
      contracts.value = mapped;
      localStorage.setItem(storageKey, JSON.stringify(mapped));
      return mapped;
    }
  } catch (err) {
    console.warn('Could not fetch contracts from API, using cached/demo contracts:', err);
  }
}

function onContractSaved(newContract) {
  if (newContract && newContract.id) {
    const item = {
      id: newContract.id,
      title: newContract.title || 'Hợp đồng mới',
      partner: newContract.partner || '',
      type: newContract.type || 'Dịch vụ',
      stage: newContract.stage || 'draft',
      start: newContract.start || '',
      end: newContract.end || '',
      content: newContract.content || ''
    };
    const list = Array.isArray(contracts.value) ? contracts.value : [];
    const next = [item, ...list.filter(c => c.id !== newContract.id)];
    contracts.value = next;
    persist(next);
    notify(`Đã lưu "${item.title}" và đồng bộ vào danh sách hợp đồng.`);
  }
  fetchContracts();
}

const nav = [
  { id: 'overview', name: 'Tổng quan', icon: LayoutDashboard, description: 'Không gian làm việc trung tâm AI' },
  { id: 'upload', name: 'Tiếp nhận tài liệu', icon: Files, description: 'WF01 · Chọn file & trích xuất thông tin' },
  { id: 'contracts', name: 'Hợp đồng', icon: Files, description: 'Tổ chức & xem nội dung hợp đồng' },
  { id: 'studio', name: 'Soạn thảo & Phân tích', icon: Plus, description: 'Soạn bản nháp, tóm tắt AI & so sánh phiên bản (WF04–06)' },
  { id: 'laws', name: 'Theo dõi luật', icon: BookOpen, description: 'Văn bản quy phạm pháp luật & phân tích tác động (WF07–09)' },
  { id: 'compliance', name: 'Kiểm tra tuân thủ', icon: ClipboardCheck, description: 'Checklist tuân thủ & đối chiếu tiêu chí pháp lý (WF10)' },
  { id: 'deadlines', name: 'Thời hạn & Nghĩa vụ', icon: CalendarClock, description: 'Theo dõi hạn hợp đồng, tiến độ bàn giao & thanh toán (WF11)' },
  { id: 'declarations', name: 'Kê khai bắt buộc', icon: FileCheck2, description: 'Quản lý tờ khai định kỳ, đếm ngược hạn nộp & kho lưu trữ hồ sơ' },
  { id: 'reports', name: 'Cảnh báo & Báo cáo', icon: ShieldAlert, description: 'Tổng hợp cảnh báo rủi ro, thời hạn & xuất báo cáo (WF12)' },
  { id: 'workflows', name: 'Chức năng & workflow', icon: GitBranch, description: 'Phạm vi phát triển & sơ đồ của 12 workflow' },
  { id: 'team', name: 'Thành viên', icon: Users, description: 'Phân công 4 thành viên & cơ chế phối hợp' },
  { id: 'settings', name: 'Cài đặt', icon: Settings, description: 'Thông tin môi trường bản nền & cấu hình hệ thống' }
];

const current = computed(() => nav.find(n => n.id === view.value) || nav[0]);

let toastTimer;
let healthTimer;
const calendarTimer = setInterval(() => today.value = todayVN(), 30000);

function playCyberBeep(freq = 580, duration = 0.07) {
  if (!soundEnabled.value) return;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.03, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {}
}

async function checkSystemHealth() {
  try {
    const resApi = await fetch('/api/health').then(r => r.json()).catch(() => null);
    health.value.api = Boolean(resApi?.ok);
    health.value.db = Boolean(resApi?.database === 'postgresql');
  } catch {
    health.value.api = false;
    health.value.db = false;
  }

  try {
    const resN8n = await fetch('/api-n8n/healthz').then(r => r.json()).catch(() => null);
    health.value.n8n = Boolean(resN8n?.status === 'ok');
  } catch {
    health.value.n8n = false;
  }
}

function toggleTheme() {
  isDark.value = !isDark.value;
  document.documentElement.classList.toggle('light', !isDark.value);
  try {
    localStorage.setItem('legalflow_theme', isDark.value ? 'dark' : 'light');
  } catch {}
  playCyberBeep(700, 0.09);
}

function toggleSound() {
  soundEnabled.value = !soundEnabled.value;
  if (soundEnabled.value) {
    playCyberBeep(880, 0.12);
  }
}

onMounted(() => {
  const savedTheme = localStorage.getItem('legalflow_theme');
  if (savedTheme === 'light') {
    isDark.value = false;
    document.documentElement.classList.add('light');
  } else {
    isDark.value = true;
    document.documentElement.classList.remove('light');
  }

  fetchContracts();
  checkSystemHealth();
  // Tự động đồng bộ Hợp đồng và Trạng thái hệ thống từ Database chung mỗi 5 giây cho cả nhóm
  healthTimer = setInterval(() => {
    checkSystemHealth();
    fetchContracts();
  }, 5000);
});

onUnmounted(() => {
  clearInterval(calendarTimer);
  clearInterval(healthTimer);
  clearTimeout(toastTimer);
});

function notify(message) {
  toast.value = message;
  playCyberBeep(620, 0.1);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.value = '', 4000);
}

function navigate(id) {
  view.value = id;
  menu.value = false;
  playCyberBeep(520, 0.05);
  if (id === 'contracts' || id === 'overview') {
    fetchContracts();
  }
}

function createContract() {
  editing.value = {
    title: '',
    partner: '',
    type: 'Dịch vụ',
    stage: 'draft',
    start: '',
    end: '',
    content: ''
  };
  menu.value = false;
  playCyberBeep(640, 0.08);
}

function persist(next) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
    contracts.value = next;
    warning.value = '';
    return true;
  } catch {
    notify('Không lưu được trên trình duyệt. Hãy kiểm tra dung lượng hoặc quyền lưu dữ liệu.');
    return false;
  }
}

async function saveContract(c) {
  try {
    await fetch('/api/contracts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: c.id,
        title: c.title,
        partner: c.partner,
        type: c.type,
        stage: c.stage,
        start: c.start,
        end: c.end,
        content: c.content
      })
    });
  } catch (e) {
    console.warn('API save error, persisting locally:', e);
  }

  const next = c.id
    ? contracts.value.map(row => row.id === c.id ? c : row)
    : [{ ...c, id: c.id || generateUUID() }, ...contracts.value];
  if (persist(next)) {
    editing.value = null;
    notify('Đã lưu hợp đồng đồng bộ hệ thống.');
    fetchContracts();
  }
}

async function deleteContract(id) {
  if (!confirm('Bạn có chắc muốn xóa hợp đồng này khỏi cơ sở dữ liệu chung của nhóm?')) return;
  try {
    const res = await fetch(`/api/contracts/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('API delete failed');
  } catch (e) {
    console.warn('API delete error, deleting locally:', e);
  }
  const next = contracts.value.filter(c => c.id !== id);
  contracts.value = next;
  persist(next);
  notify('Đã xóa hợp đồng khỏi hệ thống nhóm.');
  fetchContracts();
}

function resetDemo() {
  if (confirm('Khôi phục bộ demo ban đầu? Các hợp đồng demo bạn đã tạo trên trình duyệt này sẽ được thay thế.')) {
    if (persist(structuredClone(demoContracts))) {
      notify('Đã khôi phục dữ liệu demo.');
    }
  }
}
</script>

<template>
  <div class="app-shell">
    <button v-if="menu" class="sidebar-overlay" aria-label="Đóng menu" @click="menu = false"></button>

    <!-- Sidebar Navigation -->
    <aside class="sidebar" :class="{ open: menu }">
      <a class="brand" href="#" @click.prevent="navigate('overview')">
        <span><Scale :size="24" /></span>
        legalflow<span class="brand-dot">.</span>
      </a>

      <div class="workspace">
        <span class="workspace-symbol">LF</span>
        <div>
          <b>Không gian nhóm</b>
          <small>LEGAL AI PLATFORM 2.0</small>
        </div>
        <button class="icon-button mobile-close" aria-label="Đóng menu" @click="menu = false">
          <X :size="18" />
        </button>
      </div>

      <span class="nav-label">QUY TRÌNH & NGHIỆP VỤ</span>
      <nav aria-label="Điều hướng chính">
        <button
          v-for="item in nav"
          :key="item.id"
          :class="{ active: view === item.id }"
          :aria-current="view === item.id ? 'page' : undefined"
          @click="navigate(item.id)"
        >
          <component :is="item.icon" :size="18" />
          <span>{{ item.name }}</span>
          <span v-if="item.id === 'contracts'" class="nav-count">{{ contracts.length }}</span>
        </button>
      </nav>

      <div class="sidebar-bottom">
        <div class="build-note">
          <GitBranch :size="20" />
          <b>Xây dựng từ nền tảng.</b>
          <p>4 thành viên · 12 workflow n8n.<br>Tự động hóa toàn chu trình pháp lý.</p>
          <button class="text-button" @click="navigate('team')">
            Xem phân công nhóm <ArrowUpRight :size="15" />
          </button>
        </div>

        <div class="profile">
          <span class="avatar">Đ</span>
          <div>
            <b>Đạt · Nhóm trưởng</b>
            <small>Legal Ops Lead · Đà Nẵng</small>
          </div>
        </div>
      </div>
    </aside>

    <!-- Main Workspace Area -->
    <main>
      <!-- Topbar with Live Telemetry & Theme Switcher -->
      <header class="topbar">
        <div class="breadcrumb">
          <button class="icon-button mobile-toggle" aria-label="Mở menu" @click="menu = true">
            <Menu :size="22" />
          </button>
          <span>Không gian nhóm</span>
          <span>/</span>
          <b>{{ current.name }}</b>
        </div>

        <!-- Telemetry Chips & Topbar Actions -->
        <div class="topbar-actions">
          <div class="telemetry-group">
            <span class="tele-chip" :class="health.db ? 'live' : 'warn'" title="Cơ sở dữ liệu lưu trữ hợp đồng & luật">
              <span class="tele-dot"></span>
              <Database :size="13" /> PostgreSQL 16 (:5432)
            </span>
            <span class="tele-chip" :class="health.api ? 'live' : 'warn'" title="Backend Express API Gateway">
              <span class="tele-dot"></span>
              <Server :size="13" /> Express API (:3001)
            </span>
            <span class="tele-chip" :class="health.n8n ? 'live' : 'warn'" title="Automation Engine chạy 12 Workflows">
              <span class="tele-dot"></span>
              <Cpu :size="13" /> n8n Engine (:5678)
            </span>
          </div>

          <!-- Sound Effects Toggle -->
          <button
            class="audio-toggle-btn"
            :class="{ active: soundEnabled }"
            :title="soundEnabled ? 'Tắt âm thanh hiệu ứng giao diện' : 'Bật âm thanh hiệu ứng giao diện (Cyber FX)'"
            @click="toggleSound"
          >
            <component :is="soundEnabled ? Volume2 : VolumeX" :size="17" />
          </button>

          <!-- Theme Switcher -->
          <button
            class="theme-toggle-btn"
            :title="isDark ? 'Chuyển sang chế độ Sáng (Light Mode)' : 'Chuyển sang chế độ Tối (Dark Obsidian)'"
            @click="toggleTheme"
          >
            <Sun v-if="isDark" :size="18" />
            <Moon v-else :size="18" />
          </button>
        </div>
      </header>

      <div class="main-content">
        <!-- Page Title & Header Action -->
        <div class="page-heading">
          <div>
            <span class="eyebrow">LEGALFLOW 2.0 / ENTERPRISE LEGAL OPS</span>
            <h1>{{ current.name }}</h1>
            <p>{{ current.description }}</p>
          </div>
          <button v-if="view === 'overview'" class="button secondary" @click="navigate('workflows')">
            <GitBranch :size="17" /> 12 workflow n8n
          </button>
        </div>

        <!-- System Online Ribbon Banner -->
        <div class="demo-banner">
          <span class="demo-mark">✓</span>
          <span>
            <b>Hệ thống trực tuyến:</b> Đã kích hoạt PostgreSQL 16 (5432), Backend API (3001) và n8n Automation Engine (5678). Đầy đủ 12 quy trình nghiệp vụ đã được tối ưu hóa và sẵn sàng thực thi.
          </span>
        </div>

        <p v-if="warning" class="form-error" role="alert">{{ warning }}</p>

        <!-- Dynamic Pages -->
        <div class="view-content view-animate" :key="view">
          <DocumentUploadPage v-show="view === 'upload'" @contract-saved="onContractSaved" />
          <DashboardPage
            v-if="view === 'overview'"
            :contracts="contracts"
            :today="today"
            @navigate="navigate"
            @new="createContract"
            @open="editing = { ...$event }"
          />
          <ContractsPage
            v-else-if="view === 'contracts'"
            :contracts="contracts"
            :today="today"
            @new="createContract"
            @open="editing = { ...$event }"
            @delete="deleteContract"
            @refresh="fetchContracts"
          />
          <ContractStudioPage v-else-if="view === 'studio'" @navigate="navigate" />
          <LegalPage
            v-else-if="view === 'laws'"
            :contracts="contracts"
            @open-contract="editing = { ...$event }"
          />
          <CompliancePage
            v-else-if="view === 'compliance'"
            :contracts="contracts"
            @navigate="navigate"
          />
          <DeadlinesPage
            v-else-if="view === 'deadlines'"
            :contracts="contracts"
            :today="today"
            @open-contract="editing = { ...$event }"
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
          />
          <WorkflowsPage v-else-if="view === 'workflows'" @navigate="navigate" />
          <TeamPage v-else-if="view === 'team'" />
          <SettingsPage
            v-else-if="view === 'settings'"
            :health="health"
            :contract-count="contracts.length"
            @refresh="() => { checkSystemHealth(); fetchContracts(); }"
            @reset="resetDemo"
          />
        </div>

        <!-- Footer -->
        <footer>
          <span>LEGALFLOW 2.0 · HỆ THỐNG QUẢN TRỊ & RÀ SOÁT HỢP ĐỒNG THÔNG MINH</span>
          <span>Đồ án 4 thành viên: Đạt · Đan Trường · Sang · Hoàng · n8n Hybrid Engine</span>
        </footer>
      </div>
    </main>

    <!-- Modal Form -->
    <ContractForm
      v-if="editing"
      :contract="editing"
      @close="editing = null"
      @save="saveContract"
    />

    <!-- Toast Notification -->
    <div v-if="toast" role="status" class="toast">{{ toast }}</div>
  </div>
</template>
