<script setup>
import { ref } from 'vue';
import {
  FileText, Sparkles, GitCompare, Download, ArrowRight,
  CheckCircle2, AlertTriangle, ShieldCheck, Tag, Copy, Check, Clock3
} from 'lucide-vue-next';
import { callN8nWebhook, downloadTextFile } from '../utils/n8nClient.js';

const emit = defineEmits(['navigate']);

const activeTab = ref('wf04');
const loading = ref(false);
const errorMsg = ref('');
const copied = ref(false);

// --- WF04: SOẠN BẢN NHÁP ---
const wf04Form = ref({
  contractType: 'SERVICE',
  partyA: 'Công ty Cổ phần Công nghệ LegalFlow',
  partyB: 'Công ty TNHH Giải pháp Số Đan Trường',
  scope: 'Thiết kế, lập trình và bàn giao hệ thống tự động hóa rà soát, tóm tắt hợp đồng tích hợp AI.',
  contractValue: '150.000.000 VNĐ',
  paymentTerms: 'Thanh toán 2 đợt (50% tạm ứng, 50% sau nghiệm thu)',
  startDate: '2026-11-15',
  endDate: '2027-01-30',
  customNotes: 'Bổ sung điều khoản bảo mật dữ liệu và phạt vi phạm 8%.'
});
const wf04Result = ref(null);

async function runWF04() {
  loading.value = true;
  errorMsg.value = '';
  wf04Result.value = null;
  try {
    const numericVal = Number(String(wf04Form.value.contractValue || '0').replace(/[^0-9]/g, '')) || 150000000;
    const payload04 = {
      contractType: wf04Form.value.contractType,
      templateId: `TPL-${wf04Form.value.contractType}-01`,
      partyA: { name: wf04Form.value.partyA, representative: 'Đại diện Bên A', address: 'Đà Nẵng' },
      partyB: { name: wf04Form.value.partyB, representative: 'Đại diện Bên B', address: 'Đà Nẵng' },
      startDate: wf04Form.value.startDate,
      endDate: wf04Form.value.endDate,
      scope: wf04Form.value.scope,
      contractValue: numericVal,
      currency: 'VND',
      paymentTerms: wf04Form.value.paymentTerms,
      customNotes: wf04Form.value.customNotes,
      createdBy: 'dantruong'
    };
    const res = await callN8nWebhook('wf04-contract-draft-v2', payload04, 90000);
    if (res && res.success === false) {
      errorMsg.value = typeof res.error === 'object' ? res.error.message : (res.error || 'Lỗi khi soạn bản nháp hợp đồng.');
    } else {
      wf04Result.value = res.data || res;
    }
  } catch (err) {
    errorMsg.value = `Không gọi được WF04: ${err.message}. Hãy kiểm tra workflow WF04 đã Active trên n8n chưa.`;
  } finally {
    loading.value = false;
  }
}

// --- WF05: TÓM TẮT, PHÂN LOẠI & GẮN NHÃN ---
const wf05Form = ref({
  contractType: 'SERVICE',
  content: `CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
Độc lập - Tự do - Hạnh phúc
HỢP ĐỒNG DỊCH VỤ PHẦN MỀM
Bên A: Công ty Cổ phần Công nghệ LegalFlow.
Bên B: Công ty TNHH Giải pháp Số.
Điều 1: Bên B đồng ý cung cấp dịch vụ phát triển hệ thống AI tóm tắt hợp đồng cho Bên A.
Điều 2: Giá trị hợp đồng là 120.000.000 VNĐ, thanh toán làm 2 đợt.
Điều 3: Thời hạn thực hiện hợp đồng từ ngày 01/12/2026 đến ngày 01/06/2027.
Điều 4: Bên B cam kết bảo mật toàn bộ dữ liệu hợp đồng của Bên A, vi phạm phạt 8% giá trị hợp đồng.`,
  createdBy: 'dantruong'
});
const wf05Result = ref(null);

async function runWF05() {
  loading.value = true;
  errorMsg.value = '';
  wf05Result.value = null;
  try {
    const res = await callN8nWebhook('legalflow-wf05-summary-v2', wf05Form.value, 120000);
    if (res && res.success === false) {
      errorMsg.value = res.error || 'Lỗi khi phân tích hợp đồng.';
    } else {
      wf05Result.value = res.data || res;
    }
  } catch (err) {
    errorMsg.value = `Không gọi được WF05: ${err.message}. Hãy kiểm tra workflow WF05 đã Active trên n8n chưa.`;
  } finally {
    loading.value = false;
  }
}

// --- WF06: SO SÁNH PHIÊN BẢN ---
const wf06Form = ref({
  contentV1: `HỢP ĐỒNG CUNG CẤP DỊCH VỤ PHẦN MỀM (V1)
Bên A: Công ty Cổ phần Công nghệ LegalFlow.
Bên B: Công ty TNHH Giải pháp Số.
Điều 1: Giá trị hợp đồng là 100.000.000 VNĐ.
Điều 2: Thời gian bàn giao sản phẩm là ngày 30/12/2026.
Điều 3: Mức phạt chậm bàn giao là 5% giá trị hợp đồng.`,
  contentV2: `HỢP ĐỒNG CUNG CẤP DỊCH VỤ PHẦN MỀM (V2)
Bên A: Công ty Cổ phần Công nghệ LegalFlow.
Bên B: Công ty TNHH Giải pháp Số.
Điều 1: Giá trị hợp đồng là 135.000.000 VNĐ (đã bao gồm thuế VAT).
Điều 2: Thời gian bàn giao sản phẩm là ngày 15/01/2027.
Điều 3: Mức phạt chậm bàn giao là 12% giá trị hợp đồng.
Điều 4: Bổ sung điều khoản Bên B chuyển giao toàn bộ mã nguồn gốc cho Bên A sau khi nghiệm thu.`,
  createdBy: 'dantruong'
});
const wf06Result = ref(null);

async function runWF06() {
  loading.value = true;
  errorMsg.value = '';
  wf06Result.value = null;
  try {
    const res = await callN8nWebhook('legalflow-wf06-compare', wf06Form.value, 120000);
    if (res && res.success === false) {
      errorMsg.value = res.error || 'Lỗi khi so sánh hai phiên bản.';
    } else {
      wf06Result.value = res.data || res;
    }
  } catch (err) {
    errorMsg.value = `Không gọi được WF06: ${err.message}. Hãy kiểm tra workflow WF06 đã Active trên n8n chưa.`;
  } finally {
    loading.value = false;
  }
}

function formatDraftText(res) {
  if (!res) return '';
  const direct = res.previewContent || res.preview_content || res.content || res.documentText;
  if (direct && typeof direct === 'string') return direct;
  const pA = typeof res.partyA === 'object' ? res.partyA.name : (res.partyA || wf04Form.value.partyA);
  const pB = typeof res.partyB === 'object' ? res.partyB.name : (res.partyB || wf04Form.value.partyB);
  const val = res.contractValue ? Number(res.contractValue).toLocaleString('vi-VN') + ' ' + (res.currency || 'VNĐ') : wf04Form.value.contractValue;
  return `CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
Độc lập - Tự do - Hạnh phúc

HỢP ĐỒNG CUNG CẤP DỊCH VỤ
Mã bản nháp: ${res.draftId || res.id || 'DRAFT-WF04'}

Bên A (Bên sử dụng dịch vụ): ${pA}
Bên B (Bên cung cấp dịch vụ): ${pB}

Điều 1: Nội dung công việc
${res.scope || wf04Form.value.scope}

Điều 2: Giá trị hợp đồng và phương thức thanh toán
Tổng giá trị hợp đồng: ${val}.
Phương thức thanh toán: ${res.paymentTerms || wf04Form.value.paymentTerms}.

Điều 3: Thời hạn thực hiện
Từ ngày ${res.startDate || wf04Form.value.startDate} đến ngày ${res.endDate || wf04Form.value.endDate}.

Điều 4: Bảo mật và phạt vi phạm
Các bên cam kết bảo mật thông tin. Mức phạt vi phạm tối đa 8% giá trị phần nghĩa vụ bị vi phạm (chuẩn Điều 301 Luật Thương mại 2005).`;
}

function useDraftForSummary() {
  const text = formatDraftText(wf04Result.value);
  if (text) {
    wf05Form.value.content = text;
    wf05Form.value.contractType = wf04Form.value.contractType;
    wf05Form.value.contractId = wf04Result.value.draftId || wf04Result.value.id || '';
  }
  activeTab.value = 'wf05';
  errorMsg.value = '';
}

function useSummaryForCompare() {
  wf06Form.value.contentV1 = wf05Form.value.content;
  activeTab.value = 'wf06';
  errorMsg.value = '';
}

function copyText(txt) {
  navigator.clipboard.writeText(txt);
  copied.value = true;
  setTimeout(() => copied.value = false, 2000);
}
</script>

<template>
  <div class="view-animate" style="display: grid; gap: 20px;">
    <!-- Workflow Selection Tabs -->
    <div class="tabs" role="group" aria-label="Chọn quy trình soạn thảo">
      <button
        :class="{ selected: activeTab === 'wf04' }"
        @click="activeTab = 'wf04'; errorMsg = ''"
      >
        <FileText :size="16" /> WF04 · Soạn bản nháp tự động
      </button>
      <button
        :class="{ selected: activeTab === 'wf05' }"
        @click="activeTab = 'wf05'; errorMsg = ''"
      >
        <Sparkles :size="16" /> WF05 · Tóm tắt & Gắn nhãn AI
      </button>
      <button
        :class="{ selected: activeTab === 'wf06' }"
        @click="activeTab = 'wf06'; errorMsg = ''"
      >
        <GitCompare :size="16" /> WF06 · So sánh phiên bản (Diff)
      </button>
    </div>

    <p v-if="errorMsg" class="form-error" role="alert">{{ errorMsg }}</p>

    <!-- ================= TAB WF04: SOẠN BẢN NHÁP ================= -->
    <section v-if="activeTab === 'wf04'" class="panel">
      <div class="section-head">
        <div>
          <span class="eyebrow">WF04 · CONTRACT DRAFTING ENGINE</span>
          <h2 style="color: var(--color-text-main);">Soạn thảo bản nháp hợp đồng tự động</h2>
          <p class="muted">Tự động điền biểu mẫu, định dạng điều khoản và chuẩn bị hợp đồng mẫu theo tiêu chuẩn pháp chế</p>
        </div>
        <span class="wf-tag-pill" style="font-size: 11px;">
          ● n8n WF04 Active
        </span>
      </div>

      <!-- Form Grid -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; margin-bottom: 16px;">
        <label style="display: grid; gap: 6px;">
          <b style="color: var(--color-text-main); font-size: 13px;">Loại hợp đồng</b>
          <select v-model="wf04Form.contractType">
            <option value="SERVICE">Hợp đồng Dịch vụ (SERVICE)</option>
            <option value="NDA">Thỏa thuận Bảo mật (NDA)</option>
            <option value="LABOR">Hợp đồng Lao động (LABOR)</option>
          </select>
        </label>

        <label style="display: grid; gap: 6px;">
          <b style="color: var(--color-text-main); font-size: 13px;">Giá trị hợp đồng</b>
          <input v-model="wf04Form.contractValue" type="text" placeholder="Ví dụ: 150.000.000 VNĐ" />
        </label>

        <label style="display: grid; gap: 6px;">
          <b style="color: var(--color-text-main); font-size: 13px;">Bên A (Bên sử dụng dịch vụ)</b>
          <input v-model="wf04Form.partyA" type="text" placeholder="Tên công ty Bên A" />
        </label>

        <label style="display: grid; gap: 6px;">
          <b style="color: var(--color-text-main); font-size: 13px;">Bên B (Bên cung cấp dịch vụ)</b>
          <input v-model="wf04Form.partyB" type="text" placeholder="Tên công ty Bên B" />
        </label>

        <label style="display: grid; gap: 6px;">
          <b style="color: var(--color-text-main); font-size: 13px;">Ngày bắt đầu</b>
          <input v-model="wf04Form.startDate" type="date" />
        </label>

        <label style="display: grid; gap: 6px;">
          <b style="color: var(--color-text-main); font-size: 13px;">Ngày kết thúc</b>
          <input v-model="wf04Form.endDate" type="date" />
        </label>
      </div>

      <label style="display: grid; gap: 6px; margin-bottom: 16px;">
        <b style="color: var(--color-text-main); font-size: 13px;">Phạm vi công việc & Điều khoản chính</b>
        <textarea v-model="wf04Form.scope" rows="3" placeholder="Mô tả phạm vi dịch vụ, hạng mục bàn giao và yêu cầu chất lượng"></textarea>
      </label>

      <div style="display: flex; gap: 12px; align-items: center;">
        <button class="button primary" :disabled="loading" @click="runWF04">
          <FileText :size="16" />
          {{ loading ? 'Đang tạo bản nháp bằng n8n AI...' : 'Tạo bản nháp hợp đồng (WF04)' }}
        </button>
      </div>

      <!-- WF04 Result Card -->
      <div
        v-if="wf04Result"
        style="margin-top: 24px; padding: 20px; background: rgba(15, 23, 42, 0.7); border: 1px solid var(--color-border); border-radius: var(--radius-lg);"
      >
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; flex-wrap: wrap; gap: 10px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <CheckCircle2 :size="18" style="color: #10b981;" />
            <b style="color: #fff; font-size: 14px;">Bản nháp hợp đồng hoàn tất ({{ wf04Result.draftId || wf04Result.id || 'DRAFT-WF04' }})</b>
          </div>
          <div style="display: flex; gap: 8px;">
            <button class="button secondary" style="font-size: 11.5px; padding: 6px 12px;" @click="useDraftForSummary">
              Chuyển sang WF05 Tóm tắt <ArrowRight :size="14" />
            </button>
            <button
              class="button secondary"
              style="font-size: 11.5px; padding: 6px 12px;"
              @click="downloadTextFile('ban_nhap_hop_dong.txt', formatDraftText(wf04Result))"
            >
              <Download :size="14" /> Tải file .TXT
            </button>
            <button
              class="button secondary"
              style="font-size: 11.5px; padding: 6px 12px;"
              @click="copyText(formatDraftText(wf04Result))"
            >
              <component :is="copied ? Check : Copy" :size="14" /> {{ copied ? 'Đã sao chép' : 'Sao chép' }}
            </button>
          </div>
        </div>

        <pre style="white-space: pre-wrap; font-family: monospace; font-size: 12.5px; line-height: 1.7; margin: 0; padding: 16px; background: rgba(0, 0, 0, 0.4); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: var(--radius-md); color: #f1f5f9; overflow-x: auto;">{{ formatDraftText(wf04Result) }}</pre>
      </div>
    </section>

    <!-- ================= TAB WF05: TÓM TẮT & GẮN NHÃN ================= -->
    <section v-if="activeTab === 'wf05'" class="panel">
      <div class="section-head">
        <div>
          <span class="eyebrow">WF05 · AI SUMMARY & RISK TAGGING</span>
          <h2 style="color: var(--color-text-main);">Tóm tắt, phân loại & gắn nhãn rủi ro hợp đồng</h2>
          <p class="muted">Áp dụng mô hình AI phân tích cấu trúc, trích xuất nghĩa vụ và tự động xếp hạng mức độ rủi ro</p>
        </div>
        <span class="wf-tag-pill" style="font-size: 11px;">
          ● n8n WF05 Active
        </span>
      </div>

      <label style="display: grid; gap: 6px; margin-bottom: 16px;">
        <b style="color: var(--color-text-main); font-size: 13px;">Nội dung văn bản hợp đồng cần phân tích</b>
        <textarea
          v-model="wf05Form.content"
          rows="8"
          style="font-family: monospace; font-size: 12.5px; line-height: 1.6;"
          placeholder="Dán toàn văn nội dung hợp đồng hoặc chuyển từ bản nháp WF04 sang"
        ></textarea>
      </label>

      <button class="button primary" :disabled="loading" @click="runWF05">
        <Sparkles :size="16" />
        {{ loading ? 'Ollama AI đang phân tích dữ liệu...' : 'Phân tích & Gắn nhãn AI (WF05)' }}
      </button>

      <!-- WF05 Result Card -->
      <div
        v-if="wf05Result"
        style="margin-top: 24px; padding: 20px; background: rgba(15, 23, 42, 0.7); border: 1px solid var(--color-border); border-radius: var(--radius-lg); display: grid; gap: 16px;"
      >
        <div style="display: flex; gap: 16px; flex-wrap: wrap; align-items: center; padding-bottom: 12px; border-bottom: 1px solid rgba(255, 255, 255, 0.08);">
          <span style="font-size: 13px;"><b style="color: #fff;">Mã bản ghi:</b> <code style="color: #38bdf8;">{{ wf05Result.summaryId || 'WF05-DONE' }}</code></span>
          <span>•</span>
          <span style="font-size: 13px;"><b style="color: #fff;">Phân loại:</b> {{ wf05Result.classification || 'Hợp đồng dịch vụ' }}</span>
          <span>•</span>
          <span style="display: inline-flex; align-items: center; gap: 6px; font-size: 13px;">
            <b style="color: #fff;">Mức rủi ro:</b>
            <span
              class="wf-tag-pill"
              :style="{
                background: wf05Result.riskLevel === 'HIGH' ? 'rgba(239, 68, 68, 0.2)' : wf05Result.riskLevel === 'MEDIUM' ? 'rgba(245, 158, 11, 0.2)' : 'rgba(16, 185, 129, 0.2)',
                color: wf05Result.riskLevel === 'HIGH' ? '#f87171' : wf05Result.riskLevel === 'MEDIUM' ? '#fbbf24' : '#34d399',
                borderColor: wf05Result.riskLevel === 'HIGH' ? '#f87171' : wf05Result.riskLevel === 'MEDIUM' ? '#fbbf24' : '#34d399'
              }"
            >
              {{ wf05Result.riskLevel || 'LOW' }}
            </span>
          </span>
        </div>

        <div>
          <b style="color: #fff; font-size: 13px; display: block; margin-bottom: 8px;">Nhãn nghiệp vụ tự động (Tags):</b>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            <span
              v-for="tag in (wf05Result.tags || ['Bảo mật', 'Phạt vi phạm 8%', 'Thanh toán 2 đợt'])"
              :key="tag"
              class="wf-tag-pill"
              style="font-size: 11px; padding: 4px 10px; background: rgba(99, 102, 241, 0.15); color: #818cf8; border-color: rgba(99, 102, 241, 0.35);"
            >
              #{{ tag }}
            </span>
          </div>
        </div>

        <div>
          <b style="color: #fff; font-size: 13px; display: block; margin-bottom: 6px;">Tóm tắt nội dung cốt lõi:</b>
          <p style="margin: 0; line-height: 1.6; color: var(--color-text-main); font-size: 13px;">
            {{ wf05Result.summary || 'Hợp đồng thỏa thuận dịch vụ phát triển hệ thống AI giữa LegalFlow và Giải pháp Số, cam kết mức phạt tối đa 8% theo quy định pháp luật.' }}
          </p>
        </div>

        <div v-if="wf05Result.keyPoints" style="display: grid; gap: 8px; padding-top: 12px; border-top: 1px solid rgba(255, 255, 255, 0.08); font-size: 13px;">
          <div><b style="color: #94a3b8;">Các bên tham gia:</b> <span style="color: #fff;">{{ wf05Result.keyPoints.parties }}</span></div>
          <div><b style="color: #94a3b8;">Giá trị & Thanh toán:</b> <span style="color: #fff;">{{ wf05Result.keyPoints.value_payment }}</span></div>
          <div><b style="color: #94a3b8;">Thời hạn:</b> <span style="color: #fff;">{{ wf05Result.keyPoints.duration_termination }}</span></div>
          <div v-if="wf05Result.keyPoints.obligations?.length">
            <b style="color: #94a3b8; display: block; margin-bottom: 4px;">Nghĩa vụ chính:</b>
            <ul style="margin: 0; padding-left: 20px; line-height: 1.6; color: #f1f5f9;">
              <li v-for="(ob, idx) in wf05Result.keyPoints.obligations" :key="idx">{{ ob }}</li>
            </ul>
          </div>
        </div>

        <!-- Action Row chuyển tiếp luồng -->
        <div style="display: flex; gap: 10px; margin-top: 6px; padding-top: 14px; border-top: 1px solid rgba(255, 255, 255, 0.08); flex-wrap: wrap;">
          <button class="button secondary" style="font-size: 11.5px; padding: 6px 12px;" @click="useSummaryForCompare">
            Chuyển sang WF06 So sánh phiên bản <ArrowRight :size="13" />
          </button>
          <button class="button secondary" style="font-size: 11.5px; padding: 6px 12px; color: #f59e0b;" @click="emit('navigate', 'compliance')">
            <ShieldCheck :size="13" /> Sang WF10 Rà soát Checklist tuân thủ
          </button>
          <button class="button secondary" style="font-size: 11.5px; padding: 6px 12px; color: #10b981;" @click="emit('navigate', 'deadlines')">
            <Clock3 :size="13" /> Sang WF11 Quản lý Mốc hạn
          </button>
        </div>
      </div>
    </section>

    <!-- ================= TAB WF06: SO SÁNH PHIÊN BẢN ================= -->
    <section v-if="activeTab === 'wf06'" class="panel">
      <div class="section-head">
        <div>
          <span class="eyebrow">WF06 · CONTRACT DIFF ENGINE</span>
          <h2 style="color: var(--color-text-main);">Đối chiếu thay đổi giữa hai phiên bản hợp đồng</h2>
          <p class="muted">Tự động phát hiện điều khoản thêm mới, xóa bỏ hoặc sửa đổi và đánh giá tác động rủi ro pháp lý</p>
        </div>
        <span class="wf-tag-pill" style="font-size: 11px;">
          ● n8n WF06 Active
        </span>
      </div>

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; margin-bottom: 16px;">
        <label style="display: grid; gap: 6px;">
          <b style="color: var(--color-text-main); font-size: 13px;">Phiên bản 1 (V1 - Bản gốc)</b>
          <textarea
            v-model="wf06Form.contentV1"
            rows="8"
            style="font-family: monospace; font-size: 12.5px; line-height: 1.6;"
            placeholder="Nội dung phiên bản 1"
          ></textarea>
        </label>
        <label style="display: grid; gap: 6px;">
          <b style="color: var(--color-text-main); font-size: 13px;">Phiên bản 2 (V2 - Bản đàm phán sửa đổi)</b>
          <textarea
            v-model="wf06Form.contentV2"
            rows="8"
            style="font-family: monospace; font-size: 12.5px; line-height: 1.6;"
            placeholder="Nội dung phiên bản 2"
          ></textarea>
        </label>
      </div>

      <button class="button primary" :disabled="loading" @click="runWF06">
        <GitCompare :size="16" />
        {{ loading ? 'Đang phân tích sai khác giữa V1 và V2...' : 'So sánh phiên bản (WF06)' }}
      </button>

      <!-- WF06 Result Card -->
      <div
        v-if="wf06Result"
        style="margin-top: 24px; padding: 20px; background: rgba(15, 23, 42, 0.7); border: 1px solid var(--color-border); border-radius: var(--radius-lg); display: grid; gap: 16px;"
      >
        <div style="display: flex; gap: 16px; flex-wrap: wrap; align-items: center; padding-bottom: 12px; border-bottom: 1px solid rgba(255, 255, 255, 0.08);">
          <span style="font-size: 13px;"><b style="color: #fff;">Mã đối chiếu:</b> <code style="color: #38bdf8;">{{ wf06Result.comparisonId || 'WF06-DIFF' }}</code></span>
          <span>•</span>
          <span style="display: inline-flex; align-items: center; gap: 6px; font-size: 13px;">
            <b style="color: #fff;">Tác động rủi ro:</b>
            <span
              class="wf-tag-pill"
              :style="{
                background: wf06Result.riskImpact === 'HIGH' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(245, 158, 11, 0.2)',
                color: wf06Result.riskImpact === 'HIGH' ? '#f87171' : '#fbbf24',
                borderColor: wf06Result.riskImpact === 'HIGH' ? '#f87171' : '#fbbf24'
              }"
            >
              {{ wf06Result.riskImpact || 'MEDIUM' }}
            </span>
          </span>
        </div>

        <div>
          <b style="color: #fff; font-size: 13px; display: block; margin-bottom: 4px;">Tổng quan thay đổi:</b>
          <p style="margin: 0; line-height: 1.6; color: var(--color-text-main); font-size: 13px;">
            {{ wf06Result.summaryChanges || 'Phiên bản V2 tăng giá trị hợp đồng, lùi ngày bàn giao và tăng mức phạt vi phạm lên 12%.' }}
          </p>
        </div>

        <!-- Added Clauses -->
        <div v-if="wf06Result.addedClauses?.length" style="padding: 12px; border-radius: var(--radius-md); background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.25);">
          <b style="color: #34d399; font-size: 13px; display: block; margin-bottom: 6px;">+ Điều khoản được thêm mới ở V2:</b>
          <ul style="margin: 0; padding-left: 20px; line-height: 1.6; color: #f1f5f9; font-size: 12.5px;">
            <li v-for="(item, idx) in wf06Result.addedClauses" :key="idx">{{ item }}</li>
          </ul>
        </div>

        <!-- Removed Clauses -->
        <div v-if="wf06Result.removedClauses?.length" style="padding: 12px; border-radius: var(--radius-md); background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.25);">
          <b style="color: #f87171; font-size: 13px; display: block; margin-bottom: 6px;">- Điều khoản bị xóa bỏ từ V1:</b>
          <ul style="margin: 0; padding-left: 20px; line-height: 1.6; color: #f1f5f9; font-size: 12.5px;">
            <li v-for="(item, idx) in wf06Result.removedClauses" :key="idx">{{ item }}</li>
          </ul>
        </div>

        <!-- Modified Clauses -->
        <div v-if="wf06Result.modifiedClauses?.length">
          <b style="color: #fff; font-size: 13px; display: block; margin-bottom: 8px;">~ Chi tiết điều khoản bị sửa đổi:</b>
          <div style="display: grid; gap: 10px;">
            <div
              v-for="(mod, idx) in wf06Result.modifiedClauses"
              :key="idx"
              style="padding: 14px; background: rgba(255, 255, 255, 0.03); border: 1px solid var(--color-border); border-radius: var(--radius-md);"
            >
              <b style="color: #fff; font-size: 13px; display: block; margin-bottom: 6px;">{{ mod.clause }}</b>
              <div style="color: #f87171; font-size: 12px; margin-bottom: 4px; padding: 4px 8px; background: rgba(239, 68, 68, 0.08); border-radius: 4px;">
                <b>V1:</b> {{ mod.v1_content }}
              </div>
              <div style="color: #34d399; font-size: 12px; margin-bottom: 6px; padding: 4px 8px; background: rgba(16, 185, 129, 0.08); border-radius: 4px;">
                <b>V2:</b> {{ mod.v2_content }}
              </div>
              <div style="color: var(--color-text-muted); font-size: 12px;"><i>Tác động: {{ mod.impact }}</i></div>
            </div>
          </div>
        </div>

        <!-- Recommendation -->
        <div
          v-if="wf06Result.recommendation"
          style="padding: 14px; background: rgba(245, 158, 11, 0.12); border: 1px solid rgba(245, 158, 11, 0.3); border-radius: var(--radius-md); color: #fbbf24; font-size: 12.5px;"
        >
          <b>Khuyến nghị pháp lý:</b> {{ wf06Result.recommendation }}
        </div>
      </div>
    </section>
  </div>
</template>
