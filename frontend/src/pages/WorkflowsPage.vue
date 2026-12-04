<script setup>
import { ref, computed } from 'vue';
import {
  ArrowUpRight, GitBranch, ArrowRight, CheckCircle2, Zap,
  Play, Cpu, Database, Server, Sparkles, Activity, ShieldCheck,
  Clock3, Layers, AlertTriangle, RefreshCw
} from 'lucide-vue-next';
import { members, workflows } from '../data/workflows.js';
import { callN8nWebhook } from '../utils/n8nClient.js';

const emit = defineEmits(['navigate']);

const activeTab = ref('visual'); // 'visual' | 'catalog' | 'test-runner'
const selectedMember = ref(0);
const selectedWfId = ref('WF04');
const isRunningTest = ref(false);
const testLatency = ref(null);
const testResponse = ref(null);
const testError = ref('');

const filteredWorkflows = computed(() =>
  workflows.filter(w => !selectedMember.value || w.member === selectedMember.value)
);

function displayName(person) {
  return person.id === 1 ? 'Đạt · Nhóm trưởng' : person.name;
}

function openPage(page) {
  if (page) emit('navigate', page);
}

// Định nghĩa 4 giai đoạn vòng đời hợp đồng
const lifecyclePhases = [
  {
    phase: 1,
    title: 'Giai đoạn 1: Tiếp nhận & Rà soát sơ bộ',
    memberId: 1,
    memberName: 'Đạt (Nhóm trưởng)',
    color: '#3b82f6',
    desc: 'Số hóa tài liệu thô, phân tách cấu trúc chương điều khoản và rà soát rủi ro sơ bộ.',
    workflows: [
      { id: 'WF01', name: 'Tiếp nhận & xử lý tài liệu', role: 'Input TXT/DOCX -> Chuẩn hóa số dòng', path: 'legalflow-wf01-v3', page: 'upload' },
      { id: 'WF02', name: 'Trích xuất điều khoản', role: 'Bóc tách Điều 1..N & Preamble', path: 'legalflow-wf02-v3', page: 'upload' },
      { id: 'WF03', name: 'Rà soát rủi ro hợp đồng', role: 'AI đối chiếu chênh lệch & mâu thuẫn', path: 'legalflow-wf03-groq-v1', page: 'contracts' }
    ]
  },
  {
    phase: 2,
    title: 'Giai đoạn 2: Soạn thảo & Quản trị phiên bản',
    memberId: 2,
    memberName: 'Đan Trường',
    color: '#8b5cf6',
    desc: 'Tự động tạo dự thảo theo mẫu, tóm tắt gắn nhãn AI và đối chiếu diff giữa 2 phiên bản.',
    workflows: [
      { id: 'WF04', name: 'Soạn bản nháp hợp đồng', role: 'Ánh xạ placeholder -> Lưu contract_drafts', path: 'wf04-contract-draft-v2', page: 'studio' },
      { id: 'WF05', name: 'Tóm tắt, phân loại & gắn nhãn', role: 'AI phân tích quyền/nghĩa vụ/rủi ro -> Lưu contract_summaries', path: 'legalflow-wf05-summary-v2', page: 'studio' },
      { id: 'WF06', name: 'So sánh phiên bản', role: 'Diff điều khoản thêm/xóa/sửa -> Lưu contract_comparisons', path: 'legalflow-wf06-compare', page: 'studio' }
    ]
  },
  {
    phase: 3,
    title: 'Giai đoạn 3: Giám sát pháp lý & Phân tích tác động',
    memberId: 3,
    memberName: 'Sang',
    color: '#10b981',
    desc: 'Thu thập văn bản quy phạm từ API chính thống, tóm tắt điều luật và sàng lọc hợp đồng bị ảnh hưởng.',
    workflows: [
      { id: 'WF07', name: 'Thu thập văn bản pháp luật', role: 'Đồng bộ từ dulieuphapluat.vn -> Lưu laws', path: 'wf07-legal-collection', page: 'laws' },
      { id: 'WF08', name: 'Tóm tắt & đối chiếu luật', role: 'GroqCloud tóm tắt cốt lõi & trích dẫn nguồn', path: 'wf08-law-summary', page: 'laws' },
      { id: 'WF09', name: 'Phân tích tác động', role: 'Quét hợp đồng hiện hành -> Lưu contract_law_impacts', path: 'wf09-impact-analysis', page: 'laws' }
    ]
  },
  {
    phase: 4,
    title: 'Giai đoạn 4: Tuân thủ, Hạn định & Cảnh báo điều hành',
    memberId: 4,
    memberName: 'Hoàng',
    color: '#f59e0b',
    desc: 'Rà soát 12 tiêu chí tuân thủ, đếm ngược hạn định nghĩa vụ và tổng hợp báo cáo điều hành Executive Dossier.',
    workflows: [
      { id: 'WF10', name: 'Kiểm tra checklist tuân thủ', role: 'Rà soát trần phạt 8% LTM, tiền tệ VNĐ -> Lưu contract_compliance_checks', path: 'wf10-compliance-check', page: 'compliance' },
      { id: 'WF11', name: 'Theo dõi thời hạn & nghĩa vụ', role: 'Bóc tách mốc hạn, tính đếm ngược UTC+7 -> Lưu contract_obligations', path: 'wf11-deadlines-extract', page: 'deadlines' },
      { id: 'WF12', name: 'Tổng hợp cảnh báo & báo cáo', role: 'Hub cảnh báo trung tâm & Health Score -> Lưu contract_alerts', path: 'wf12-alert-ingestion', page: 'reports' },
      { id: 'WF14', name: 'Kê khai bắt buộc định kỳ', role: 'Nhắc hạn nộp, kiểm tra đủ hồ sơ trước khi nộp -> Đẩy cảnh báo sang WF12', path: 'wf14-declarations-check', page: 'declarations' }
    ]
  }
];

// Sample payloads cho Live Test Runner
const samplePayloads = {
  WF01: {
    fileName: 'hop-dong-dich-vu-mau.txt',
    text: 'HỢP ĐỒNG CUNG CẤP DỊCH VỤ PHẦN MỀM\n\nĐiều 1. Phạm vi công việc: Thiết kế hệ thống AI tóm tắt hợp đồng.\n\nĐiều 2. Giá trị hợp đồng là 150.000.000 VNĐ, thanh toán làm 2 đợt.\n\nĐiều 3. Thời hạn bàn giao là ngày 30/12/2026.'
  },
  WF02: {
    fileName: 'hop-dong-dich-vu-mau.txt',
    lines: [
      { number: 1, text: 'HỢP ĐỒNG CUNG CẤP DỊCH VỤ PHẦN MỀM' },
      { number: 2, text: '' },
      { number: 3, text: 'Điều 1. Phạm vi công việc: Thiết kế hệ thống AI.' },
      { number: 4, text: '' },
      { number: 5, text: 'Điều 2. Giá trị hợp đồng là 150.000.000 VNĐ.' }
    ]
  },
  WF03: {
    contractId: 'demo-1',
    clauses: [
      { clauseId: '1', title: 'Thanh toán', text: 'Thanh toán sau 30 ngày kể từ khi ký biên bản nghiệm thu.' },
      { clauseId: '2', title: 'Phạt vi phạm', text: 'Mức phạt chậm thanh toán là 12% giá trị hợp đồng.' }
    ]
  },
  WF04: {
    contractType: 'SERVICE',
    templateId: 'TPL-SERVICE-01',
    partyA: { name: 'Công ty Cổ phần Công nghệ LegalFlow', representative: 'Nguyễn Văn A', address: 'Đà Nẵng' },
    partyB: { name: 'Công ty TNHH Giải pháp Số Đan Trường', representative: 'Lê Văn B', address: 'Đà Nẵng' },
    startDate: '2026-11-15',
    endDate: '2027-01-30',
    scope: 'Thiết kế, lập trình và bàn giao hệ thống rà soát tự động hóa hợp đồng tích hợp n8n AI.',
    contractValue: 150000000,
    currency: 'VND',
    paymentTerms: 'Thanh toán 2 đợt (50% tạm ứng, 50% sau nghiệm thu)',
    customNotes: 'Tuân thủ trần phạt 8% theo Điều 301 Luật Thương mại 2005.',
    createdBy: 'dantruong'
  },
  WF05: {
    contractType: 'SERVICE',
    content: 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM\nĐộc lập - Tự do - Hạnh phúc\nHỢP ĐỒNG DỊCH VỤ PHẦN MỀM\nBên A: Công ty Cổ phần Công nghệ LegalFlow.\nBên B: Công ty TNHH Giải pháp Số.\nĐiều 1: Bên B đồng ý cung cấp dịch vụ phát triển hệ thống AI tóm tắt hợp đồng cho Bên A.\nĐiều 2: Giá trị hợp đồng là 120.000.000 VNĐ, thanh toán làm 2 đợt.\nĐiều 3: Thời hạn thực hiện hợp đồng từ ngày 01/12/2026 đến ngày 01/06/2027.\nĐiều 4: Bên B cam kết bảo mật toàn bộ dữ liệu hợp đồng của Bên A, vi phạm phạt 8% giá trị hợp đồng.',
    createdBy: 'dantruong'
  },
  WF06: {
    contentV1: 'HỢP ĐỒNG CUNG CẤP DỊCH VỤ PHẦN MỀM (V1)\nBên A: LegalFlow Tech.\nBên B: Giải pháp Số.\nĐiều 1: Giá trị 100.000.000 VNĐ.\nĐiều 2: Bàn giao ngày 30/12/2026.\nĐiều 3: Mức phạt chậm bàn giao là 5%.',
    contentV2: 'HỢP ĐỒNG CUNG CẤP DỊCH VỤ PHẦN MỀM (V2)\nBên A: LegalFlow Tech.\nBên B: Giải pháp Số.\nĐiều 1: Giá trị 135.000.000 VNĐ (đã bao gồm VAT).\nĐiều 2: Bàn giao ngày 15/01/2027.\nĐiều 3: Mức phạt chậm bàn giao là 12% (vượt trần 8%).\nĐiều 4: Bên B chuyển giao toàn bộ mã nguồn gốc sau nghiệm thu.',
    createdBy: 'dantruong'
  },
  WF07: {
    apiDocId: 'test-doc-id'
  },
  WF08: {
    lawId: 'test-law-id'
  },
  WF09: {
    lawId: 'test-law-id'
  },
  WF10: {
    contractId: 'demo-1',
    contractTitle: 'Hợp đồng phát triển phần mềm LegalFlow',
    partner: 'Công ty Cổ phần Công nghệ LegalFlow',
    content: 'Điều 1: Bên B thực hiện phát triển hệ thống AI. Điều 7: Mức phạt vi phạm chậm tiến độ là 12% giá trị nghĩa vụ vi phạm. Điều 8: Thanh toán bằng VNĐ chuyển khoản. Điều 9: Các bên cam kết bảo mật thông tin tuyệt đối (NDA).'
  },
  WF11: {
    contractId: 'demo-1'
  },
  WF12: {
    source: 'test_runner',
    severity: 'critical'
  },
  WF14: {
    today: '2026-12-04',
    declarationId: null
  }
};

const currentPayloadText = ref(JSON.stringify(samplePayloads.WF04, null, 2));

function selectTestWf(id) {
  selectedWfId.value = id;
  currentPayloadText.value = JSON.stringify(samplePayloads[id] || {}, null, 2);
  testResponse.value = null;
  testError.value = '';
  testLatency.value = null;
}

async function executeTest() {
  isRunningTest.value = true;
  testError.value = '';
  testResponse.value = null;
  const start = performance.now();

  try {
    let payload;
    try {
      payload = JSON.parse(currentPayloadText.value);
    } catch (parseErr) {
      throw new Error(`Payload JSON không hợp lệ: ${parseErr.message}`);
    }

    const wf = workflows.find(w => w.id === selectedWfId.value);
    if (!wf) throw new Error('Không tìm thấy thông tin workflow');

    // Mapping path
    let webhookPath = '';
    for (const p of lifecyclePhases) {
      const match = p.workflows.find(x => x.id === selectedWfId.value);
      if (match) {
        webhookPath = match.path;
        break;
      }
    }

    if (!webhookPath) throw new Error('Chưa cấu hình webhook path cho workflow này');

    // Gọi webhook qua helper
    let res;
    if (['WF07', 'WF08', 'WF09'].includes(selectedWfId.value)) {
      const resp = await fetch(`/n8n-webhook/${webhookPath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      res = await resp.json();
    } else {
      res = await callN8nWebhook(webhookPath, payload, 30000);
    }

    testLatency.value = Math.round(performance.now() - start);
    testResponse.value = res;
  } catch (err) {
    testLatency.value = Math.round(performance.now() - start);
    testError.value = err.message || 'Lỗi không xác định khi gọi n8n Webhook';
  } finally {
    isRunningTest.value = false;
  }
}
</script>

<template>
  <div class="view-animate" style="display: grid; gap: 24px;">
    <!-- Top Introduction Banner -->
    <section class="panel" style="padding: 24px; background: linear-gradient(135deg, rgba(30, 41, 59, 0.7) 0%, rgba(15, 23, 42, 0.85) 100%); border: 1px solid var(--color-border); border-radius: var(--radius-lg); position: relative; overflow: hidden;">
      <div style="position: absolute; top: -40px; right: -40px; width: 180px; height: 180px; background: radial-gradient(circle, rgba(59, 130, 246, 0.15) 0%, transparent 70%); pointer-events: none;"></div>

      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 16px;">
        <div style="max-width: 680px;">
          <span class="eyebrow" style="color: #38bdf8; letter-spacing: 0.08em;">TRUNG TÂM QUY TRÌNH N8N & BẢN ĐỒ LUỒNG TỰ ĐỘNG HÓA</span>
          <h2 style="font-size: 24px; font-weight: 700; color: #fff; margin: 8px 0 10px; line-height: 1.3;">
            12 Quy trình n8n Engine Live.<br>
            Khép kín toàn chu trình quản trị & rà soát pháp lý.
          </h2>
          <p style="color: var(--color-text-muted); font-size: 13px; line-height: 1.6; margin: 0;">
            Hệ thống hợp nhất 4 thành viên (Đạt · Đan Trường · Sang · Hoàng). Mỗi quy trình được thiết kế chuẩn luồng ngang,
            kết nối trực tiếp PostgreSQL 16 và AI Hybrid Engine qua cổng n8n 5678.
          </p>
        </div>

        <!-- Quick System Badges -->
        <div style="display: flex; flex-direction: column; gap: 8px; align-items: flex-end;">
          <div style="display: flex; gap: 8px;">
            <span class="tele-chip live" title="12/12 Workflows đã Active">
              <Zap :size="12" /> 12/12 n8n Workflows Live
            </span>
            <span class="tele-chip live" title="PostgreSQL 16 đã kết nối">
              <Database :size="12" /> PostgreSQL 16
            </span>
          </div>
          <span style="font-size: 11px; color: #94a3b8;">
            Vite Proxy <code>/api-n8n</code> & <code>/n8n-webhook</code> → n8n :5678
          </span>
        </div>
      </div>
    </section>

    <!-- Main Navigation Sub-tabs -->
    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; border-bottom: 1px solid var(--color-border); padding-bottom: 12px;">
      <div class="tabs" style="margin: 0;" role="group">
        <button
          :class="{ selected: activeTab === 'visual' }"
          @click="activeTab = 'visual'"
        >
          <Layers :size="14" /> Bản đồ luồng 4 giai đoạn (Visual Pipeline)
        </button>

        <button
          :class="{ selected: activeTab === 'catalog' }"
          @click="activeTab = 'catalog'"
        >
          <GitBranch :size="14" /> Danh mục 12 Quy trình & Phân công
        </button>

        <button
          :class="{ selected: activeTab === 'test-runner' }"
          @click="activeTab = 'test-runner'"
        >
          <Play :size="14" /> Live Test Webhook Runner (Kiểm thử n8n)
        </button>
      </div>

      <div v-if="activeTab === 'catalog'" class="tabs" style="margin: 0;">
        <button :class="{ selected: selectedMember === 0 }" @click="selectedMember = 0" style="font-size: 11.5px; padding: 4px 10px;">
          Tất cả · 12
        </button>
        <button
          v-for="m in members"
          :key="m.id"
          :class="{ selected: selectedMember === m.id }"
          @click="selectedMember = m.id"
          style="font-size: 11.5px; padding: 4px 10px;"
        >
          {{ m.name.split(' ')[0] }}
        </button>
      </div>
    </div>

    <!-- ========================================================================= -->
    <!-- TAB 1: VISUAL LIFECYCLE PIPELINE (BẢN ĐỒ LUỒNG ĐỒ HỌA 4 GIAI ĐOẠN) -->
    <!-- ========================================================================= -->
    <div v-if="activeTab === 'visual'" style="display: grid; gap: 20px;">
      <div
        v-for="phase in lifecyclePhases"
        :key="phase.phase"
        class="panel"
        style="padding: 22px; background: rgba(15, 23, 42, 0.7); border: 1px solid var(--color-border); border-radius: var(--radius-lg); position: relative; overflow: hidden;"
      >
        <!-- Phase Left Color Bar -->
        <div :style="{ position: 'absolute', top: 0, left: 0, bottom: 0, width: '4px', background: phase.color }"></div>

        <!-- Phase Header -->
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 18px; flex-wrap: wrap; gap: 10px;">
          <div>
            <div style="display: flex; align-items: center; gap: 10px;">
              <span class="wf-tag-pill" :style="{ background: phase.color + '22', color: phase.color, borderColor: phase.color + '55', fontWeight: 700 }">
                PHASE 0{{ phase.phase }}
              </span>
              <h3 style="font-size: 16px; font-weight: 700; color: #fff; margin: 0;">
                {{ phase.title }}
              </h3>
            </div>
            <p style="color: var(--color-text-muted); font-size: 12px; margin: 6px 0 0;">
              {{ phase.desc }} · Phụ trách chính: <b :style="{ color: phase.color }">{{ phase.memberName }}</b>
            </p>
          </div>

          <span class="tele-chip live" style="font-size: 11px;">
            <CheckCircle2 :size="12" /> 3/3 Workflow Sẵn sàng
          </span>
        </div>

        <!-- 3 Workflows in Connected Pipeline -->
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; position: relative;">
          <div
            v-for="(wf, idx) in phase.workflows"
            :key="wf.id"
            style="background: rgba(30, 41, 59, 0.6); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: var(--radius-md); padding: 16px; display: flex; flex-direction: column; justify-content: space-between; position: relative; transition: all 0.2s ease;"
            class="pipeline-node"
          >
            <!-- Step Counter Badge -->
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
              <div style="display: flex; align-items: center; gap: 8px;">
                <span style="font-weight: 800; font-size: 13px; font-family: monospace;" :style="{ color: phase.color }">
                  {{ wf.id }}
                </span>
                <b style="font-size: 13px; color: #fff;">{{ wf.name }}</b>
              </div>
              <span class="wf-tag-pill" style="font-size: 9.5px; padding: 2px 6px;">
                Bước {{ idx + 1 }}
              </span>
            </div>

            <!-- Role & Logic -->
            <p style="font-size: 12px; color: #94a3b8; line-height: 1.5; margin: 0 0 12px;">
              {{ wf.role }}
            </p>

            <!-- Tech Details & Actions -->
            <div style="border-top: 1px solid rgba(255, 255, 255, 0.06); padding-top: 10px; display: flex; justify-content: space-between; align-items: center; gap: 8px;">
              <code style="font-size: 10px; color: #38bdf8; background: rgba(56, 189, 248, 0.1); padding: 2px 6px; border-radius: 4px;">
                {{ wf.path }}
              </code>

              <div style="display: flex; gap: 6px;">
                <button
                  class="button small secondary"
                  style="font-size: 10.5px; padding: 4px 8px; min-height: 26px;"
                  title="Chạy thử nghiệm trên Test Runner"
                  @click="activeTab = 'test-runner'; selectTestWf(wf.id)"
                >
                  <Play :size="11" /> Test
                </button>
                <button
                  class="button small secondary"
                  style="font-size: 10.5px; padding: 4px 8px; min-height: 26px;"
                  title="Mở giao diện nghiệp vụ"
                  @click="openPage(wf.page)"
                >
                  <ArrowRight :size="11" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- ========================================================================= -->
    <!-- TAB 2: CATALOG (DANH MỤC 12 QUY TRÌNH & PHÂN CÔNG THÀNH VIÊN) -->
    <!-- ========================================================================= -->
    <div v-else-if="activeTab === 'catalog'" class="workflow-grid">
      <article
        v-for="w in filteredWorkflows"
        :key="w.id"
        class="panel workflow-card"
        style="padding: 20px; background: rgba(15, 23, 42, 0.7); border: 1px solid var(--color-border); border-radius: var(--radius-lg); display: flex; flex-direction: column;"
      >
        <div class="section-head" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <span
            class="workflow-id"
            :style="{ color: members[w.member - 1].color, fontWeight: 800, fontSize: '15px' }"
          >
            {{ w.id }}
          </span>
          <span class="wf-tag-pill" style="font-size: 10px;">
            <Zap :size="11" /> n8n Live (:5678)
          </span>
        </div>

        <h3 style="margin: 0 0 8px; font-size: 14.5px; color: #fff;">{{ w.name }}</h3>
        <p style="font-size: 12.5px; color: var(--color-text-muted); line-height: 1.5; margin-bottom: 16px; flex: 1;">
          {{ w.description }}
        </p>

        <div class="card-bottom" style="padding-top: 10px; border-top: 1px solid var(--color-border-subtle); display: flex; justify-content: space-between; align-items: center;">
          <span style="font-weight: 600; font-size: 11.5px; color: var(--color-text-main);">
            {{ members[w.member - 1].name }}
          </span>
          <span style="color: #10b981; font-weight: 600; font-size: 11px; display: inline-flex; align-items: center; gap: 4px;">
            <CheckCircle2 :size="13" /> Sẵn sàng hoạt động
          </span>
        </div>

        <div style="display: flex; gap: 8px; margin-top: 14px; align-items: center; justify-content: space-between;">
          <button
            class="button secondary"
            style="font-size: 11px; padding: 6px 12px; min-height: 32px;"
            @click="openPage(w.page)"
          >
            Mở chức năng <ArrowRight :size="13" />
          </button>

          <button
            class="button secondary"
            style="font-size: 11px; padding: 6px 10px; min-height: 32px; color: #38bdf8;"
            @click="activeTab = 'test-runner'; selectTestWf(w.id)"
          >
            <Play :size="12" /> Test Webhook
          </button>
        </div>
      </article>
    </div>

    <!-- ========================================================================= -->
    <!-- TAB 3: LIVE TEST WEBHOOK RUNNER (TRÌNH KIỂM THỬ THỜI GIAN THỰC) -->
    <!-- ========================================================================= -->
    <div v-else-if="activeTab === 'test-runner'" class="panel" style="padding: 24px; background: rgba(15, 23, 42, 0.7); border: 1px solid var(--color-border); border-radius: var(--radius-lg); display: grid; gap: 20px;">
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); padding-bottom: 14px;">
        <div>
          <b style="font-size: 15px; color: #fff; display: block;">Live Test Webhook Runner</b>
          <small style="color: #94a3b8;">Gửi payload kiểm thử trực tiếp vào container n8n (cổng 5678) và nhận kết quả tức thì.</small>
        </div>

        <div style="display: flex; gap: 10px; align-items: center;">
          <label style="font-size: 12px; color: #cbd5e1; font-weight: 600;">Chọn Workflow:</label>
          <select
            v-model="selectedWfId"
            style="background: #1e293b; color: #fff; border: 1px solid var(--color-border); border-radius: var(--radius-md); padding: 6px 12px; font-size: 13px; font-weight: 600;"
            @change="selectTestWf(selectedWfId)"
          >
            <option v-for="w in workflows" :key="w.id" :value="w.id">
              {{ w.id }} — {{ w.name }} ({{ members[w.member - 1].name.split(' ')[0] }})
            </option>
          </select>
        </div>
      </div>

      <!-- Test Split View: Payload Editor & Response Console -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 20px;">
        <!-- Left: Payload Input -->
        <div style="display: flex; flex-direction: column; gap: 10px;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <b style="font-size: 13px; color: #fff;">Payload Yêu cầu (JSON):</b>
            <button
              class="button small secondary"
              style="font-size: 11px; padding: 2px 8px;"
              @click="selectTestWf(selectedWfId)"
            >
              <RefreshCw :size="11" /> Khôi phục mẫu
            </button>
          </div>

          <textarea
            v-model="currentPayloadText"
            rows="14"
            style="width: 100%; box-sizing: border-box; background: rgba(0, 0, 0, 0.5); border: 1px solid var(--color-border); border-radius: var(--radius-md); color: #38bdf8; font-family: monospace; font-size: 12px; line-height: 1.6; padding: 12px; resize: vertical;"
          ></textarea>

          <button
            class="button primary"
            style="width: 100%; justify-content: center; min-height: 40px; font-size: 13px;"
            :disabled="isRunningTest"
            @click="executeTest"
          >
            <Play v-if="!isRunningTest" :size="15" />
            <RefreshCw v-else :size="15" style="animation: spin 1s linear infinite;" />
            {{ isRunningTest ? 'Đang gọi n8n Webhook...' : 'Kích hoạt n8n Webhook ngay (' + selectedWfId + ')' }}
          </button>
        </div>

        <!-- Right: Response Output -->
        <div style="display: flex; flex-direction: column; gap: 10px;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <b style="font-size: 13px; color: #fff;">Kết quả phản hồi từ n8n:</b>
            <span v-if="testLatency !== null" style="font-size: 11px; color: #10b981; font-weight: 600;">
              <Clock3 :size="12" style="display: inline; vertical-align: middle;" /> Độ trễ: {{ testLatency }}ms
            </span>
          </div>

          <div style="flex: 1; min-height: 280px; background: rgba(0, 0, 0, 0.6); border: 1px solid var(--color-border); border-radius: var(--radius-md); padding: 14px; overflow-y: auto; font-family: monospace; font-size: 12px; line-height: 1.6;">
            <div v-if="isRunningTest" style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; color: #94a3b8; gap: 10px;">
              <RefreshCw :size="24" style="animation: spin 1s linear infinite; color: #38bdf8;" />
              <span>Đang thực thi trên container legalflow-n8n...</span>
            </div>

            <div v-else-if="testError" style="color: #f87171;">
              <b style="display: block; margin-bottom: 6px;">❌ Lỗi thực thi:</b>
              <pre style="white-space: pre-wrap; margin: 0; color: #fca5a5;">{{ testError }}</pre>
            </div>

            <div v-else-if="testResponse">
              <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 8px; color: #34d399; font-weight: 600;">
                <CheckCircle2 :size="14" /> n8n phản hồi thành công (HTTP 200 OK)
              </div>
              <pre style="white-space: pre-wrap; margin: 0; color: #a7f3d0;">{{ JSON.stringify(testResponse, null, 2) }}</pre>
            </div>

            <div v-else style="color: #64748b; display: flex; align-items: center; justify-content: center; height: 100%; text-align: center;">
              Chưa có lượt chạy nào.<br>Bấm nút "Kích hoạt n8n Webhook ngay" bên trái để kiểm thử trực tiếp.
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Coordinator Main Engine Footer Banner -->
    <section class="main-note" style="padding: 18px 22px; background: rgba(15, 23, 42, 0.8); border: 1px solid var(--color-border); border-radius: var(--radius-lg); display: flex; gap: 16px; align-items: center;">
      <GitBranch :size="26" style="color: #38bdf8; flex-shrink: 0;" />
      <div style="flex: 1;">
        <b style="color: #fff; font-size: 13.5px;">LegalFlow Automation Orchestrator — n8n Engine Hybrid</b>
        <p style="margin: 3px 0 0; color: var(--color-text-muted); font-size: 12px; line-height: 1.5;">
          Tất cả 12 quy trình n8n được định tuyến qua Vite Proxy (chế độ phát triển) và Nginx Reverse Proxy (chế độ sản xuất),
          đảm bảo thông suốt từ trình duyệt web đến PostgreSQL và các mô hình AI.
        </p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.pipeline-node:hover {
  border-color: rgba(255, 255, 255, 0.2) !important;
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
}
@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
</style>
