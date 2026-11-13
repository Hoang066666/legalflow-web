<script setup>
import { ref } from 'vue';
import { callN8nWebhook, downloadTextFile } from '../utils/n8nClient.js';

const activeTab = ref('wf04');
const loading = ref(false);
const errorMsg = ref('');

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
      templateId: 'TPL-SERVICE-01',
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
  if (!res) return "";
  const direct = res.previewContent || res.preview_content || res.content || res.documentText;
  if (direct && typeof direct === "string") return direct;
  const pA = typeof res.partyA === "object" ? res.partyA.name : (res.partyA || wf04Form.value.partyA);
  const pB = typeof res.partyB === "object" ? res.partyB.name : (res.partyB || wf04Form.value.partyB);
  const val = res.contractValue ? Number(res.contractValue).toLocaleString("vi-VN") + " " + (res.currency || "VNĐ") : wf04Form.value.contractValue;
  return `CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
Độc lập - Tự do - Hạnh phúc

HỢP ĐỒNG CUNG CẤP DỊCH VỤ
Mã bản nháp: ${res.draftId || res.id || "DRAFT"}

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
Các bên cam kết bảo mật thông tin. Mức phạt vi phạm tối đa 8% giá trị phần nghĩa vụ bị vi phạm.`;
}

function useDraftForSummary() {
  const text = formatDraftText(wf04Result.value);
  if (text) {
    wf05Form.value.content = text;
    wf05Form.value.contractType = wf04Form.value.contractType;
  }
  activeTab.value = "wf05";
  errorMsg.value = "";
}
</script>

<template>
  <div style="display: grid; gap: 1.25rem;">
    <!-- Thanh chọn 3 Workflow của Thành viên 2 -->
    <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
      <button
        class="button"
        :class="activeTab === 'wf04' ? '' : 'secondary'"
        @click="activeTab = 'wf04'; errorMsg = ''"
      >
        WF04 · Soạn bản nháp
      </button>
      <button
        class="button"
        :class="activeTab === 'wf05' ? '' : 'secondary'"
        @click="activeTab = 'wf05'; errorMsg = ''"
      >
        WF05 · Tóm tắt & Gắn nhãn AI
      </button>
      <button
        class="button"
        :class="activeTab === 'wf06' ? '' : 'secondary'"
        @click="activeTab = 'wf06'; errorMsg = ''"
      >
        WF06 · So sánh phiên bản
      </button>
    </div>

    <p v-if="errorMsg" class="form-error" role="alert">{{ errorMsg }}</p>

    <!-- ================= TAB WF04 ================= -->
    <section v-if="activeTab === 'wf04'" class="card" style="padding: 1.5rem; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px;">
      <span class="eyebrow">WF04 · CONTRACT DRAFTING</span>
      <h2 style="margin: 0.25rem 0 1rem;">Soạn thảo bản nháp hợp đồng tự động</h2>

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 1rem; margin-bottom: 1rem;">
        <label style="display: grid; gap: 0.35rem;">
          <b>Loại hợp đồng</b>
          <select v-model="wf04Form.contractType" style="padding: 0.55rem; border: 1px solid #cbd5e1; border-radius: 8px;">
            <option value="SERVICE">Hợp đồng Dịch vụ (SERVICE)</option>
            <option value="NDA">Thỏa thuận Bảo mật (NDA)</option>
            <option value="LABOR">Hợp đồng Lao động (LABOR)</option>
          </select>
        </label>
        <label style="display: grid; gap: 0.35rem;">
          <b>Giá trị hợp đồng</b>
          <input v-model="wf04Form.contractValue" type="text" style="padding: 0.55rem; border: 1px solid #cbd5e1; border-radius: 8px;" />
        </label>
        <label style="display: grid; gap: 0.35rem;">
          <b>Bên A (Bên sử dụng)</b>
          <input v-model="wf04Form.partyA" type="text" style="padding: 0.55rem; border: 1px solid #cbd5e1; border-radius: 8px;" />
        </label>
        <label style="display: grid; gap: 0.35rem;">
          <b>Bên B (Bên cung cấp)</b>
          <input v-model="wf04Form.partyB" type="text" style="padding: 0.55rem; border: 1px solid #cbd5e1; border-radius: 8px;" />
        </label>
        <label style="display: grid; gap: 0.35rem;">
          <b>Ngày bắt đầu</b>
          <input v-model="wf04Form.startDate" type="text" style="padding: 0.55rem; border: 1px solid #cbd5e1; border-radius: 8px;" />
        </label>
        <label style="display: grid; gap: 0.35rem;">
          <b>Ngày kết thúc</b>
          <input v-model="wf04Form.endDate" type="text" style="padding: 0.55rem; border: 1px solid #cbd5e1; border-radius: 8px;" />
        </label>
      </div>

      <label style="display: grid; gap: 0.35rem; margin-bottom: 1rem;">
        <b>Phạm vi công việc & Điều khoản chính</b>
        <textarea v-model="wf04Form.scope" rows="3" style="padding: 0.65rem; border: 1px solid #cbd5e1; border-radius: 8px;"></textarea>
      </label>

      <div style="display: flex; gap: 0.75rem;">
        <button class="button" :disabled="loading" @click="runWF04">
          {{ loading ? 'Đang tạo bản nháp bằng AI...' : 'Tạo bản nháp (WF04)' }}
        </button>
      </div>

      <div v-if="wf04Result" style="margin-top: 1.5rem; padding: 1rem; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; flex-wrap: wrap; gap: 0.5rem;">
          <b>Kết quả bản nháp ({{ wf04Result.draftId || wf04Result.id || 'DRAFT' }})</b>
          <div style="display: flex; gap: 0.5rem;">
            <button class="button secondary" @click="useDraftForSummary">Chuyển sang WF05 Tóm tắt →</button>
            <button
              class="button secondary"
              @click="downloadTextFile('ban_nhap_hop_dong.txt', formatDraftText(wf04Result))"
            >
              Tải file .TXT
            </button>
          </div>
        </div>
        <pre style="white-space: pre-wrap; font-family: inherit; line-height: 1.6; margin: 0;">{{ formatDraftText(wf04Result) }}</pre>
      </div>
    </section>

    <!-- ================= TAB WF05 ================= -->
    <section v-if="activeTab === 'wf05'" class="card" style="padding: 1.5rem; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px;">
      <span class="eyebrow">WF05 · SUMMARY, CLASSIFICATION & TAGGING</span>
      <h2 style="margin: 0.25rem 0 1rem;">Tóm tắt, phân loại & gắn nhãn rủi ro hợp đồng</h2>

      <label style="display: grid; gap: 0.35rem; margin-bottom: 1rem;">
        <b>Nội dung văn bản hợp đồng cần phân tích</b>
        <textarea v-model="wf05Form.content" rows="8" style="padding: 0.65rem; border: 1px solid #cbd5e1; border-radius: 8px; font-family: monospace;"></textarea>
      </label>

      <button class="button" :disabled="loading" @click="runWF05">
        {{ loading ? 'Ollama AI đang phân tích...' : 'Phân tích & Gắn nhãn (WF05)' }}
      </button>

      <div v-if="wf05Result" style="margin-top: 1.5rem; padding: 1.25rem; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; display: grid; gap: 0.85rem;">
        <div style="display: flex; gap: 0.75rem; flex-wrap: wrap; align-items: center;">
          <span><b>Mã bản ghi:</b> {{ wf05Result.summaryId }}</span>
          <span>•</span>
          <span><b>Phân loại:</b> {{ wf05Result.classification }}</span>
          <span>•</span>
          <span>
            <b>Mức rủi ro:</b>
            <strong :style="{ color: wf05Result.riskLevel === 'HIGH' ? '#dc2626' : wf05Result.riskLevel === 'MEDIUM' ? '#d97706' : '#16a34a' }">
              {{ wf05Result.riskLevel }}
            </strong>
          </span>
        </div>

        <div>
          <b>Nhãn nghiệp vụ (Tags):</b>
          <div style="display: flex; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.35rem;">
            <span
              v-for="tag in (wf05Result.tags || [])"
              :key="tag"
              style="background: #e0e7ff; color: #3730a3; padding: 0.2rem 0.65rem; border-radius: 999px; font-size: 0.85rem;"
            >
              #{{ tag }}
            </span>
          </div>
        </div>

        <div>
          <b>Tóm tắt nội dung chính:</b>
          <p style="margin: 0.25rem 0 0;">{{ wf05Result.summary }}</p>
        </div>

        <div v-if="wf05Result.keyPoints" style="display: grid; gap: 0.5rem; border-top: 1px solid #e2e8f0; padding-top: 0.75rem;">
          <div><b>Các bên tham gia:</b> {{ wf05Result.keyPoints.parties }}</div>
          <div><b>Giá trị & Thanh toán:</b> {{ wf05Result.keyPoints.value_payment }}</div>
          <div><b>Thời hạn:</b> {{ wf05Result.keyPoints.duration_termination }}</div>
          <div v-if="wf05Result.keyPoints.obligations?.length">
            <b>Nghĩa vụ & Chế tài chính:</b>
            <ul style="margin: 0.25rem 0 0 1.25rem;">
              <li v-for="(ob, idx) in wf05Result.keyPoints.obligations" :key="idx">{{ ob }}</li>
            </ul>
          </div>
          <div v-if="wf05Result.keyPoints.missing_information?.length" style="color: #b45309;">
            <b>Thông tin còn thiếu / Cần bổ sung:</b>
            <ul style="margin: 0.25rem 0 0 1.25rem;">
              <li v-for="(ms, idx) in wf05Result.keyPoints.missing_information" :key="idx">{{ ms }}</li>
            </ul>
          </div>
        </div>
      </div>
    </section>

    <!-- ================= TAB WF06 ================= -->
    <section v-if="activeTab === 'wf06'" class="card" style="padding: 1.5rem; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px;">
      <span class="eyebrow">WF06 · VERSION COMPARISON</span>
      <h2 style="margin: 0.25rem 0 1rem;">Đối chiếu thay đổi giữa hai phiên bản hợp đồng</h2>

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 1rem; margin-bottom: 1rem;">
        <label style="display: grid; gap: 0.35rem;">
          <b>Phiên bản 1 (V1 - Bản gốc)</b>
          <textarea v-model="wf06Form.contentV1" rows="8" style="padding: 0.65rem; border: 1px solid #cbd5e1; border-radius: 8px; font-family: monospace;"></textarea>
        </label>
        <label style="display: grid; gap: 0.35rem;">
          <b>Phiên bản 2 (V2 - Bản sửa đổi)</b>
          <textarea v-model="wf06Form.contentV2" rows="8" style="padding: 0.65rem; border: 1px solid #cbd5e1; border-radius: 8px; font-family: monospace;"></textarea>
        </label>
      </div>

      <button class="button" :disabled="loading" @click="runWF06">
        {{ loading ? 'Đang đối chiếu V1 và V2...' : 'So sánh phiên bản (WF06)' }}
      </button>

      <div v-if="wf06Result" style="margin-top: 1.5rem; padding: 1.25rem; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; display: grid; gap: 0.85rem;">
        <div style="display: flex; gap: 0.75rem; flex-wrap: wrap; align-items: center;">
          <span><b>Mã đối chiếu:</b> {{ wf06Result.comparisonId }}</span>
          <span>•</span>
          <span>
            <b>Tác động rủi ro:</b>
            <strong :style="{ color: wf06Result.riskImpact === 'HIGH' ? '#dc2626' : wf06Result.riskImpact === 'MEDIUM' ? '#d97706' : '#16a34a' }">
              {{ wf06Result.riskImpact }}
            </strong>
          </span>
        </div>

        <div>
          <b>Tổng quan thay đổi:</b>
          <p style="margin: 0.25rem 0 0;">{{ wf06Result.summaryChanges }}</p>
        </div>

        <div v-if="wf06Result.addedClauses?.length">
          <b style="color: #15803d;">+ Điều khoản được thêm mới ở V2:</b>
          <ul style="margin: 0.25rem 0 0 1.25rem;">
            <li v-for="(item, idx) in wf06Result.addedClauses" :key="idx">{{ item }}</li>
          </ul>
        </div>

        <div v-if="wf06Result.removedClauses?.length">
          <b style="color: #b91c1c;">- Điều khoản bị xóa bỏ từ V1:</b>
          <ul style="margin: 0.25rem 0 0 1.25rem;">
            <li v-for="(item, idx) in wf06Result.removedClauses" :key="idx">{{ item }}</li>
          </ul>
        </div>

        <div v-if="wf06Result.modifiedClauses?.length">
          <b>~ Chi tiết điều khoản bị sửa đổi:</b>
          <div style="display: grid; gap: 0.65rem; margin-top: 0.4rem;">
            <div
              v-for="(mod, idx) in wf06Result.modifiedClauses"
              :key="idx"
              style="padding: 0.75rem; background: #fff; border: 1px solid #e2e8f0; border-radius: 8px;"
            >
              <div><b>{{ mod.clause }}</b></div>
              <div style="color: #b91c1c; font-size: 0.9rem;"><b>V1:</b> {{ mod.v1_content }}</div>
              <div style="color: #15803d; font-size: 0.9rem;"><b>V2:</b> {{ mod.v2_content }}</div>
              <div style="color: #475569; font-size: 0.9rem; margin-top: 0.25rem;"><i>Tác động: {{ mod.impact }}</i></div>
            </div>
          </div>
        </div>

        <div v-if="wf06Result.recommendation" style="padding: 0.75rem; background: #fef3c7; border-radius: 8px; color: #92400e;">
          <b>Khuyến nghị rà soát:</b> {{ wf06Result.recommendation }}
        </div>
      </div>
    </section>
  </div>
</template>
