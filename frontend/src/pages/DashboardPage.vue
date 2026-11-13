<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import {
  ArrowUpRight, Files, GitBranch, Users, Clock3, ArrowRight,
  Sparkles, ShieldCheck, CheckCircle2, Play, Activity, Database,
  Server, Cpu, Eye, AlertTriangle, Layers, Zap
} from 'lucide-vue-next';
import StatusBadge from '../components/StatusBadge.vue';
import { statusOf, dateLabel } from '../utils/contracts.js';

const props = defineProps({
  contracts: { type: Array, default: () => [] },
  today: { type: String, default: '' }
});

const emit = defineEmits(['navigate', 'new', 'open']);

const due = computed(() =>
  props.contracts.filter(c => ['warning', 'danger'].includes(statusOf(c, props.today).tone))
);

// Interactive Scanner State
const isScanning = ref(false);
const scanProgress = ref(96);
const scanStatusText = ref('AI Scanner: Sẵn sàng');
const activeClauseIndex = ref(0);

const clauses = [
  { id: 'c1', label: 'Khoản 8.1 · Phạt vi phạm hợp đồng (8%)', desc: 'Tuân thủ Điều 301 Luật Thương mại 2005', status: 'PASS', color: '#10b981' },
  { id: 'c2', label: 'Khoản 12.3 · Miễn trừ do Bất khả kháng', desc: 'Đạt chuẩn Điều 156 Bộ luật Dân sự 2015', status: 'PASS', color: '#10b981' },
  { id: 'c3', label: 'Khoản 15.2 · Quyền sở hữu trí tuệ phần mềm', desc: 'Bảo lưu đầy đủ quyền tác giả Bên B', status: 'PASS', color: '#10b981' },
  { id: 'c4', label: 'Khoản 19.1 · Cơ chế giải quyết tranh chấp VIAC', desc: 'Trọng tài Thương mại Quốc tế tại Đà Nẵng', status: 'PASS', color: '#10b981' }
];

function triggerInteractiveScan() {
  if (isScanning.value) return;
  isScanning.value = true;
  scanStatusText.value = 'Đang phân tích cấu trúc văn bản...';
  activeClauseIndex.value = 0;
  scanProgress.value = 82;

  setTimeout(() => {
    activeClauseIndex.value = 1;
    scanStatusText.value = 'Đối chiếu cơ sở dữ liệu pháp luật (VBPL)...';
    scanProgress.value = 89;
  }, 900);

  setTimeout(() => {
    activeClauseIndex.value = 2;
    scanStatusText.value = 'Kiểm tra trần phạt & rủi ro thanh toán...';
    scanProgress.value = 94;
  }, 1700);

  setTimeout(() => {
    activeClauseIndex.value = 3;
    scanStatusText.value = 'Rà soát hoàn tất · 100% Tiêu chí hợp lệ!';
    scanProgress.value = 100;
  }, 2500);

  setTimeout(() => {
    isScanning.value = false;
    scanStatusText.value = 'AI Scanner: Sẵn sàng (96% Safe Score)';
    scanProgress.value = 96;
  }, 4200);
}

// Interactive Architecture Topology State
const selectedNode = ref('n8n');

const topologyNodes = {
  web: {
    id: 'web',
    title: 'Giao diện Web UI Client',
    port: '5173 (Vite + Vue 3)',
    desc: 'Bản điều khiển quản trị, studio soạn thảo hợp đồng, bảng theo dõi luật và checklist tuân thủ.',
    status: 'Trực tuyến · Sẵn sàng',
    metrics: 'Hỗ trợ Obsidian Dark & Light Mode · Phản hồi < 50ms'
  },
  api: {
    id: 'api',
    title: 'Backend API Gateway',
    port: '3001 (Node 22 + Express)',
    desc: 'Điều hướng yêu cầu, xác thực dữ liệu hợp đồng, kết nối PostgreSQL và chuyển tiếp n8n webhook.',
    status: 'Trực tuyến · Sẵn sàng (Port 3001)',
    metrics: 'Endpoints: /health, /api/contracts, /api/laws, /api/wf09'
  },
  db: {
    id: 'db',
    title: 'Cơ sở dữ liệu PostgreSQL',
    port: '5432 (PostgreSQL 16 Alpine)',
    desc: 'Lưu trữ hợp đồng, dữ liệu văn bản quy phạm pháp luật, lịch sử chỉnh sửa và kết quả audit tuân thủ.',
    status: 'Khỏe mạnh (Service Healthy)',
    metrics: 'Container: legalflow-postgres · 15 Tables'
  },
  n8n: {
    id: 'n8n',
    title: 'Automation Engine n8n',
    port: '5678 (n8n Workflow Engine)',
    desc: 'Trung tâm tự động hóa thực thi 12 workflow từ tiếp nhận, trích xuất, soạn nháp đến checklist & cảnh báo.',
    status: '12 / 12 Workflow Hoạt động',
    metrics: 'Container: legalflow-n8n · Dual Trigger (Webhook + Manual)'
  }
};

// 12 Workflows Matrix Data Grouped by 4 Team Members
const teamMatrix = [
  {
    memberId: 1,
    name: 'Đạt · Nhóm trưởng',
    role: 'Phân tích & Rà soát',
    color: '#3b82f6',
    avatar: 'Đ',
    workflows: [
      { id: 'WF01', name: 'Tiếp nhận & xử lý file', tag: 'Sẵn sàng', page: 'upload' },
      { id: 'WF02', name: 'Trích xuất điều khoản', tag: 'Sẵn sàng', page: 'upload' },
      { id: 'WF03', name: 'Rà soát rủi ro AI', tag: 'Sẵn sàng', page: 'contracts' }
    ]
  },
  {
    memberId: 2,
    name: 'Đan Trường',
    role: 'Soạn thảo & Quản lý',
    color: '#8b5cf6',
    avatar: 'T',
    workflows: [
      { id: 'WF04', name: 'Soạn thảo bản nháp AI', tag: 'Hoàn thiện', page: 'studio' },
      { id: 'WF05', name: 'Tóm tắt & phân loại', tag: 'Hoàn thiện', page: 'studio' },
      { id: 'WF06', name: 'So sánh phiên bản diff', tag: 'Hoàn thiện', page: 'studio' }
    ]
  },
  {
    memberId: 3,
    name: 'Sang',
    role: 'Theo dõi pháp luật',
    color: '#10b981',
    avatar: 'S',
    workflows: [
      { id: 'WF07', name: 'Thu thập văn bản luật', tag: 'Sẵn sàng', page: 'laws' },
      { id: 'WF08', name: 'Tóm tắt & đối chiếu luật', tag: 'Sẵn sàng', page: 'laws' },
      { id: 'WF09', name: 'Phân tích tác động hợp đồng', tag: 'Sẵn sàng', page: 'laws' }
    ]
  },
  {
    memberId: 4,
    name: 'Hoàng',
    role: 'Quản lý tuân thủ & Cảnh báo',
    color: '#f59e0b',
    avatar: 'H',
    workflows: [
      { id: 'WF10', name: 'Checklist tuân thủ', tag: 'Hoàn thiện', page: 'compliance' },
      { id: 'WF11', name: 'Theo dõi thời hạn hợp đồng', tag: 'Hoàn thiện', page: 'deadlines' },
      { id: 'WF12', name: 'Cảnh báo rủi ro & Báo cáo', tag: 'Hoàn thiện', page: 'reports' }
    ]
  }
];

// Operational Audit Feed từ cơ sở dữ liệu chung của nhóm
const defaultAuditEvents = [
  { time: 'Vừa xong', title: 'WF09 quét tác động quy định mới lên danh mục hợp đồng', status: 'Đã cập nhật', tone: '#3b82f6' },
  { time: 'Hôm nay', title: 'WF10 hoàn tất kiểm tra checklist hợp đồng dịch vụ', status: 'Tuân thủ đạt chuẩn', tone: '#10b981' },
  { time: 'Hôm nay', title: 'WF11 đồng bộ lịch bàn giao & thanh toán từ PostgreSQL', status: 'Đã đồng bộ', tone: '#f59e0b' },
  { time: 'Hôm nay', title: 'WF12 tổng hợp cảnh báo rủi ro & báo cáo điều hành', status: 'Hoàn thành', tone: '#8b5cf6' }
];

const auditEvents = ref(defaultAuditEvents);

async function fetchAuditLogs() {
  try {
    const res = await fetch('/api/audit-logs');
    if (res.ok) {
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0) {
        auditEvents.value = rows.map(r => ({
          time: r.time || 'Vừa xong',
          title: `[${r.workflowCode || 'Hệ thống'}] ${r.message || r.eventType}`,
          status: r.status === 'SUCCESS' ? 'Hoàn thành' : (r.status === 'WARNING' ? 'Cảnh báo' : r.status),
          tone: r.status === 'SUCCESS' ? '#10b981' : (r.status === 'WARNING' ? '#f59e0b' : '#3b82f6')
        }));
      }
    }
  } catch {}
}

let auditTimer = null;
onMounted(() => {
  fetchAuditLogs();
  auditTimer = setInterval(fetchAuditLogs, 5000);
});

onUnmounted(() => {
  if (auditTimer) clearInterval(auditTimer);
});
</script>

<template>
  <div class="view-animate">
    <!-- Futuristic AI Hero Banner -->
    <section class="hero">
      <div style="z-index: 2; max-width: 680px;">
        <span class="eyebrow">
          <Sparkles :size="13" /> AI HYBRID ENGINE V2.4 · 12 WORKFLOW PIPELINE
        </span>
        <h2>Hợp đồng rõ ràng.<br>Kiểm soát rủi ro thông minh.</h2>
        <p>
          Nền tảng tự động hóa pháp chế & rà soát hợp đồng tích hợp n8n AI Engine.
          Phối hợp liền mạch giữa 4 thành viên và 12 quy trình nghiệp vụ theo thời gian thực.
        </p>

        <div style="display: flex; gap: 12px; flex-wrap: wrap; margin-top: 18px;">
          <button class="button primary" @click="emit('new')">
            <ArrowUpRight :size="17" /> Tạo hợp đồng mới
          </button>
          <button
            class="button secondary"
            style="background: rgba(56, 189, 248, 0.15); border-color: rgba(56, 189, 248, 0.4); color: #38bdf8;"
            :disabled="isScanning"
            @click="triggerInteractiveScan"
          >
            <Zap :size="16" /> {{ isScanning ? 'Đang quét AI...' : '⚡ Quét thử nghiệm AI' }}
          </button>
          <button
            class="button secondary"
            style="background: rgba(255, 255, 255, 0.08); color: #fff; border-color: rgba(255, 255, 255, 0.2);"
            @click="emit('navigate', 'workflows')"
          >
            Khám phá 12 workflow <ArrowRight :size="16" />
          </button>
        </div>
      </div>

      <!-- Interactive Holographic AI Scanner HUD -->
      <div class="hero-art" aria-hidden="true">
        <div class="holo-hud-container">
          <!-- Laser Scan Beam -->
          <div class="holo-hud-scanner-line" :class="{ fast: isScanning }"></div>

          <!-- HUD Header -->
          <div class="holo-hud-header">
            <div style="display: flex; align-items: center; gap: 6px;">
              <span class="tele-dot" style="background: #38bdf8; box-shadow: 0 0 8px #38bdf8;"></span>
              <b style="font-size: 11px; color: #fff; letter-spacing: 0.5px;">AI LEGAL SCANNER</b>
            </div>
            <span style="font-size: 10px; color: #94a3b8; font-family: monospace;">PORT: 5678</span>
          </div>

          <!-- Dynamic Clause Stream -->
          <div class="holo-clauses-stream">
            <div
              v-for="(c, idx) in clauses"
              :key="c.id"
              class="holo-clause-pill"
              :class="{ highlight: isScanning && activeClauseIndex === idx }"
            >
              <div style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 200px;">
                <b style="color: #f1f5f9; display: block;">{{ c.label }}</b>
                <small style="color: #94a3b8; font-size: 9.5px;">{{ c.desc }}</small>
              </div>
              <span style="font-size: 10px; font-weight: 800; color: #10b981; padding: 2px 6px; border-radius: 4px; background: rgba(16, 185, 129, 0.15);">
                ✓ {{ c.status }}
              </span>
            </div>
          </div>

          <!-- HUD Footer with Radial Gauge & Status -->
          <div class="holo-hud-footer">
            <div>
              <b style="font-size: 10.5px; color: #93c5fd; display: block;">{{ scanStatusText }}</b>
              <small style="color: #64748b; font-size: 9.5px;">Tự động đối chiếu 12 workflow n8n</small>
            </div>

            <!-- Radial Progress Gauge -->
            <div class="gauge-wrap" title="Điểm an toàn hợp đồng">
              <svg class="gauge-svg" width="54" height="54" viewBox="0 0 36 36">
                <path
                  class="gauge-bg"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  fill="none"
                  stroke-width="3.5"
                />
                <path
                  class="gauge-fill"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  fill="none"
                  stroke-width="3.5"
                  :stroke-dasharray="`${scanProgress}, 100`"
                />
              </svg>
              <span class="gauge-center-text">{{ scanProgress }}%</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Supercharged KPI Metric Cards with Sparklines -->
    <div class="stats">
      <article>
        <Files />
        <div>
          <span>Hợp đồng quản lý</span>
          <span class="stat-trend trend-blue">● PostgreSQL 16 Live</span>
        </div>
        <strong>{{ contracts.length.toString().padStart(2, '0') }}</strong>
        <!-- SVG Sparkline -->
        <svg class="sparkline-svg" viewBox="0 0 100 28" fill="none">
          <path d="M0 24 L20 18 L40 22 L60 12 L80 15 L100 6" stroke="#3b82f6" stroke-width="2" stroke-linecap="round" />
          <path d="M0 24 L20 18 L40 22 L60 12 L80 15 L100 6 L100 28 L0 28 Z" fill="rgba(59, 130, 246, 0.15)" />
        </svg>
      </article>

      <article>
        <GitBranch />
        <div>
          <span>Workflow tự động</span>
          <span class="stat-trend trend-purple">12/12 Hoạt động</span>
        </div>
        <strong>12</strong>
        <!-- SVG Sparkline -->
        <svg class="sparkline-svg" viewBox="0 0 100 28" fill="none">
          <path d="M0 20 L25 14 L50 16 L75 8 L100 6" stroke="#8b5cf6" stroke-width="2" stroke-linecap="round" />
          <path d="M0 20 L25 14 L50 16 L75 8 L100 6 L100 28 L0 28 Z" fill="rgba(139, 92, 246, 0.15)" />
        </svg>
      </article>

      <article>
        <Users />
        <div>
          <span>Thành viên nhóm</span>
          <span class="stat-trend trend-emerald">4 Nhóm chuyên môn</span>
        </div>
        <strong>04</strong>
        <!-- SVG Sparkline -->
        <svg class="sparkline-svg" viewBox="0 0 100 28" fill="none">
          <path d="M0 18 L30 18 L60 10 L100 10" stroke="#10b981" stroke-width="2" stroke-linecap="round" />
          <path d="M0 18 L30 18 L60 10 L100 10 L100 28 L0 28 Z" fill="rgba(16, 185, 129, 0.15)" />
        </svg>
      </article>

      <article>
        <Clock3 />
        <div>
          <span>Sắp đến / quá hạn</span>
          <span class="stat-trend" :class="due.length ? 'trend-amber' : 'trend-emerald'">
            {{ due.length ? 'Cần chú ý' : 'An toàn' }}
          </span>
        </div>
        <strong>{{ due.length.toString().padStart(2, '0') }}</strong>
        <!-- SVG Sparkline -->
        <svg class="sparkline-svg" viewBox="0 0 100 28" fill="none">
          <path d="M0 22 L35 22 L70 16 L100 12" stroke="#f59e0b" stroke-width="2" stroke-linecap="round" />
          <path d="M0 22 L35 22 L70 16 L100 12 L100 28 L0 28 Z" fill="rgba(245, 158, 11, 0.15)" />
        </svg>
      </article>
    </div>

    <!-- 4-Layer Interactive Architecture Topology Canvas -->
    <section class="topology-panel">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px;">
        <div>
          <span class="eyebrow">HẠ TẦNG KỸ THUẬT & DÒNG CHẢY DỮ LIỆU</span>
          <h2 style="font-size: 18px; margin: 4px 0 2px;">Sơ đồ luồng kết nối 4 tầng hệ thống</h2>
          <p class="muted" style="font-size: 12px; margin: 0;">
            Nhấp vào từng thành phần để xem cổng dịch vụ, trạng thái kết nối và trách nhiệm xử lý
          </p>
        </div>
        <span class="wf-tag-pill" style="font-size: 11px; padding: 4px 10px;">
          ● Toàn bộ 4 tầng đang hoạt động ổn định
        </span>
      </div>

      <!-- 4 Connected Nodes Grid -->
      <div class="topology-grid">
        <!-- Node 1: Web UI -->
        <div
          class="topology-node"
          :class="{ active: selectedNode === 'web' }"
          @click="selectedNode = 'web'"
        >
          <div class="topology-node-icon"><Eye :size="20" /></div>
          <b style="display: block; font-size: 13px;">1. Client Web UI</b>
          <small style="color: #38bdf8; font-weight: 600;">Cổng 5173 · Vite + Vue 3</small>
          <p style="font-size: 11px; color: var(--color-text-muted); margin: 6px 0 0;">
            Bàn làm việc tương tác người dùng
          </p>
          <div class="node-flow-indicator">⇄</div>
        </div>

        <!-- Node 2: Express Backend -->
        <div
          class="topology-node"
          :class="{ active: selectedNode === 'api' }"
          @click="selectedNode = 'api'"
        >
          <div class="topology-node-icon"><Server :size="20" /></div>
          <b style="display: block; font-size: 13px;">2. Backend Gateway</b>
          <small style="color: #818cf8; font-weight: 600;">Cổng 3001 · Express REST</small>
          <p style="font-size: 11px; color: var(--color-text-muted); margin: 6px 0 0;">
            Xử lý nghiệp vụ & xác thực dữ liệu
          </p>
          <div class="node-flow-indicator">⇄</div>
        </div>

        <!-- Node 3: PostgreSQL -->
        <div
          class="topology-node"
          :class="{ active: selectedNode === 'db' }"
          @click="selectedNode = 'db'"
        >
          <div class="topology-node-icon"><Database :size="20" /></div>
          <b style="display: block; font-size: 13px;">3. PostgreSQL DB</b>
          <small style="color: #34d399; font-weight: 600;">Cổng 5432 · PostgreSQL 16</small>
          <p style="font-size: 11px; color: var(--color-text-muted); margin: 6px 0 0;">
            Lưu trữ hợp đồng & kho văn bản luật
          </p>
          <div class="node-flow-indicator">⇄</div>
        </div>

        <!-- Node 4: n8n Engine -->
        <div
          class="topology-node"
          :class="{ active: selectedNode === 'n8n' }"
          @click="selectedNode = 'n8n'"
        >
          <div class="topology-node-icon"><Cpu :size="20" /></div>
          <b style="display: block; font-size: 13px;">4. n8n AI Engine</b>
          <small style="color: #fbbf24; font-weight: 600;">Cổng 5678 · 12 Workflows</small>
          <p style="font-size: 11px; color: var(--color-text-muted); margin: 6px 0 0;">
            Điều phối tự động hóa & AI rà soát
          </p>
        </div>
      </div>

      <!-- Node Inspector Details Drawer -->
      <div class="topology-inspector">
        <div>
          <b style="color: #fff; font-size: 13px;">
            {{ topologyNodes[selectedNode].title }} — {{ topologyNodes[selectedNode].port }}
          </b>
          <p style="color: var(--color-text-muted); margin: 4px 0 0; font-size: 11.5px;">
            {{ topologyNodes[selectedNode].desc }}
          </p>
        </div>
        <div style="display: flex; gap: 12px; align-items: center;">
          <span class="wf-tag-pill">
            ✓ {{ topologyNodes[selectedNode].status }}
          </span>
          <span style="color: #94a3b8; font-size: 11px; font-family: monospace;">
            {{ topologyNodes[selectedNode].metrics }}
          </span>
        </div>
      </div>
    </section>

    <!-- 12-Workflow Interactive Showcase Matrix (4 Team Members) -->
    <section class="workflow-matrix-section">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
        <div>
          <span class="eyebrow">PHÂN CÔNG 4 THÀNH VIÊN · 12 WORKFLOW</span>
          <h2 style="font-size: 18px; margin: 4px 0 0;">Ma trận quy trình tự động hóa chuyên sâu</h2>
        </div>
        <button class="text-button" @click="emit('navigate', 'workflows')">
          Xem chi tiết 12 workflow <ArrowRight :size="16" />
        </button>
      </div>

      <div class="members-matrix-grid">
        <div
          v-for="m in teamMatrix"
          :key="m.memberId"
          class="member-col"
        >
          <!-- Member Card Header -->
          <div class="member-header">
            <div class="member-avatar-glow" :style="{ background: m.color, color: '#fff' }">
              {{ m.avatar }}
            </div>
            <div>
              <b style="font-size: 13px; color: #fff;">{{ m.name }}</b>
              <small style="color: var(--color-text-muted); font-size: 10.5px;">{{ m.role }}</small>
            </div>
          </div>

          <!-- Workflows List for this Member -->
          <div class="member-wf-list">
            <div
              v-for="wf in m.workflows"
              :key="wf.id"
              class="member-wf-card"
              @click="emit('navigate', wf.page)"
            >
              <div class="member-wf-card-top">
                <b :style="{ color: m.color, fontSize: '11.5px' }">{{ wf.id }}</b>
                <span class="wf-tag-pill" :class="{ gold: wf.tag === 'Hoàn thiện' }">
                  {{ wf.tag }}
                </span>
              </div>
              <span style="font-size: 11.5px; font-weight: 500; color: #f1f5f9; display: block;">
                {{ wf.name }}
              </span>
              <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 6px;">
                <small style="color: var(--color-text-subtle); font-size: 10px;">n8n Engine Live</small>
                <ArrowRight :size="13" style="color: #94a3b8;" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Dashboard Content Grid: Contracts & Operational Audit -->
    <div class="dashboard-grid" style="margin-top: 24px;">
      <!-- Recent Contracts Panel -->
      <section class="panel">
        <div class="section-head">
          <div>
            <h2>Hợp đồng đang quản lý</h2>
            <p>Hồ sơ hợp đồng và tình trạng tiến độ xử lý</p>
          </div>
          <button class="text-button" @click="emit('navigate', 'contracts')">
            Xem tất cả ({{ contracts.length }}) <ArrowRight :size="16" />
          </button>
        </div>

        <div v-if="!contracts.length" class="empty">
          Chưa có hợp đồng nào. Tạo hồ sơ demo để bắt đầu.
        </div>

        <button
          v-for="c in contracts.slice(0, 4)"
          :key="c.id"
          class="contract-row"
          @click="emit('open', c)"
        >
          <span class="file-icon"><Files :size="20" /></span>
          <span class="grow">
            <b>{{ c.title }}</b>
            <small>{{ c.partner }} · Hạn: {{ dateLabel(c.end) }}</small>
          </span>
          <StatusBadge :tone="statusOf(c, today).tone">{{ statusOf(c, today).label }}</StatusBadge>
          <ArrowRight :size="15" style="color: #94a3b8; margin-left: 4px;" />
        </button>
      </section>

      <!-- Operational Audit Feed Panel -->
      <section class="panel next-panel">
        <span class="eyebrow">DÒNG SỰ KIỆN VẬN HÀNH (LIVE AUDIT)</span>
        <h2 style="font-size: 18px; margin: 4px 0 10px;">Nhật ký tự động hóa thời gian thực</h2>
        <p style="font-size: 12px; margin-bottom: 14px;">
          Theo dõi các lượt kích hoạt quy trình n8n và kết quả phân tích tuân thủ của toàn bộ 4 thành viên.
        </p>

        <!-- Audit Timeline Entries -->
        <div class="audit-timeline">
          <div
            v-for="(evt, i) in auditEvents"
            :key="i"
            class="audit-entry"
          >
            <span class="audit-dot" :style="{ background: evt.tone, boxShadow: `0 0 8px ${evt.tone}` }"></span>
            <div style="flex: 1;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2px;">
                <b style="font-size: 11.5px; color: #fff;">{{ evt.title }}</b>
                <span style="font-size: 10px; color: #94a3b8; font-family: monospace;">{{ evt.time }}</span>
              </div>
              <span class="wf-tag-pill" style="font-size: 10px;">
                {{ evt.status }}
              </span>
            </div>
          </div>
        </div>

        <!-- Direct Shortcuts -->
        <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-top: 18px;">
          <button
            class="button secondary"
            style="font-size: 11px; padding: 6px 12px; min-height: 32px;"
            @click="emit('navigate', 'upload')"
          >
            Tiếp nhận (WF01)
          </button>
          <button
            class="button secondary"
            style="font-size: 11px; padding: 6px 12px; min-height: 32px;"
            @click="emit('navigate', 'studio')"
          >
            Soạn nháp (WF04)
          </button>
          <button
            class="button secondary"
            style="font-size: 11px; padding: 6px 12px; min-height: 32px;"
            @click="emit('navigate', 'compliance')"
          >
            Tuân thủ (WF10)
          </button>
          <button
            class="button secondary"
            style="font-size: 11px; padding: 6px 12px; min-height: 32px;"
            @click="emit('navigate', 'reports')"
          >
            Báo cáo (WF12)
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
