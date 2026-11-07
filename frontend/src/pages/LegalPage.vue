<script setup>
import { ref, computed } from "vue";
import {
  BookOpen,
  Search,
  ArrowUpRight,
  ShieldAlert,
  AlertTriangle,
  FileText,
  Calendar,
  Building,
  ExternalLink,
  X,
  CheckCircle2,
  Info,
  PlusCircle,
  Sparkles,
  RefreshCw,
  Copy,
  Check,
  Send,
  Download,
  Trash2,
} from "lucide-vue-next";
import { demoLaws } from "../data/laws.js";

const props = defineProps({
  contracts: {
    type: Array,
    default: () => [],
  },
});

const emit = defineEmits(["open-contract"]);

const lawsStorageKey = "legalflow-team-laws-api-v2";

function initialLaws() {
  try {
    const saved = localStorage.getItem(lawsStorageKey);
    if (!saved) return structuredClone(demoLaws);
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) && parsed.length
      ? parsed
      : structuredClone(demoLaws);
  } catch {
    return structuredClone(demoLaws);
  }
}

const laws = ref(initialLaws());
const query = ref("");
const impactFilter = ref("all");
const fieldFilter = ref("all");
const selectedLaw = ref(null);
const activeDetailTab = ref("summary"); // 'summary' | 'diff' | 'impact'
const toastMessage = ref("");
const isCopied = ref(false);
const isScanning = ref(false);
const scanResults = ref(null);
const showAddModal = ref(false);
const addMode = ref("api"); // 'api' | 'manual'

// === WF07: Tìm kiếm văn bản pháp luật trực tiếp từ API dulieuphapluat.vn ===
const apiSearchQuery = ref("hợp đồng lao động");
const apiSearchResults = ref([]);
const apiSelectedIndex = ref(-1);
const isApiSearching = ref(false);
const apiError = ref("");

async function searchLegalApi() {
  if (!apiSearchQuery.value.trim()) {
    showToast("Vui lòng nhập từ khóa tìm kiếm!");
    return;
  }
  isApiSearching.value = true;
  apiError.value = "";
  apiSearchResults.value = [];
  apiSelectedIndex.value = -1;

  try {
    const q = encodeURIComponent(apiSearchQuery.value.trim());
    const resp = await fetch(
      `/api-legal/v1/legal-documents?q=${q}&per_page=5`,
      {
        headers: {
          Authorization: "Bearer dlpl_live_32NOjJHuYfO7YqnDHlUuKSpbWGLRMftrP9Qd83",
          Accept: "application/json",
        },
      },
    );
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const json = await resp.json();
    if (json.success && Array.isArray(json.data)) {
      apiSearchResults.value = json.data.map((doc) => ({
        apiId: doc.id,
        code: doc.code || "",
        title: doc.name || "",
        issuer: doc.agency?.name || "Không rõ",
        field: doc.field?.name || "Chưa phân loại",
        status: doc.status?.name || "Chưa xác định",
        type: doc.type?.name || "",
        issueDate: doc.issued_date || "",
        effectiveDate: doc.effective_date || "",
        expiredDate: doc.expired_date || null,
        sourceUrl: doc.source_url || "",
      }));
      if (!apiSearchResults.value.length) {
        apiError.value = `Không tìm thấy văn bản nào cho "${apiSearchQuery.value}"`;
      }
    } else {
      apiError.value = "API trả về dữ liệu không hợp lệ.";
    }
  } catch (err) {
    apiError.value = `Lỗi kết nối API: ${err.message}. Hãy chắc chắn dev server đang chạy (npm run dev).`;
  } finally {
    isApiSearching.value = false;
  }
}

function handleApiIngest() {
  if (apiSelectedIndex.value < 0 || !apiSearchResults.value[apiSelectedIndex.value]) {
    showToast("Vui lòng chọn một văn bản từ kết quả tìm kiếm!");
    return;
  }
  const selected = apiSearchResults.value[apiSelectedIndex.value];

  // Kiểm tra trùng
  if (laws.value.some((l) => l.code === selected.code)) {
    showToast(`Văn bản ${selected.code} đã tồn tại trong kho!`);
    return;
  }

  // Phân loại lĩnh vực theo chuẩn LegalFlow
  let legalField = selected.field;
  const textLower = (selected.title + " " + selected.field).toLowerCase();
  if (textLower.includes("lao động") || textLower.includes("tiền lương")) {
    legalField = "Lao động & Tiền lương";
  } else if (textLower.includes("đất đai") || textLower.includes("bất động sản")) {
    legalField = "Bất động sản & Đất đai";
  } else if (textLower.includes("dữ liệu") || textLower.includes("điện tử") || textLower.includes("công nghệ")) {
    legalField = "Công nghệ & Dữ liệu";
  } else if (textLower.includes("thương mại") || textLower.includes("đầu tư") || textLower.includes("xây dựng")) {
    legalField = "Biểu mẫu hợp đồng & Thương mại";
  }

  // Đánh giá tác động sơ bộ tự động
  let impactLevel = "medium";
  if (textLower.includes("bộ luật") || textLower.includes("luật")) impactLevel = "high";
  if (textLower.includes("văn bản hợp nhất") || selected.expiredDate) impactLevel = "low";

  const newDoc = {
    id: selected.apiId || `law-api-${Date.now()}`,
    code: selected.code,
    title: selected.title,
    issuer: selected.issuer,
    issueDate: selected.issueDate,
    effectiveDate: selected.effectiveDate,
    field: legalField,
    source: "api.dulieuphapluat.vn (Thu thập tự động - WF07)",
    sourceUrl: selected.sourceUrl,
    status: selected.status,
    summary: `${selected.type} số ${selected.code} do ${selected.issuer} ban hành ngày ${selected.issueDate}. Cần phân tích chi tiết bởi WF08.`,
    keyChanges: [
      {
        clause: "Chưa phân tích",
        oldRule: "Cần WF08 thực hiện đối chiếu với quy định tiền nhiệm.",
        change: `Văn bản mới thu thập từ API. Loại: ${selected.type}. Trạng thái: ${selected.status}.`,
        note: "Chờ WF08 tóm tắt và đối chiếu điểm mới tự động.",
      },
    ],
    impactLevel: impactLevel,
    affectedContractTypes: ["Dịch vụ", "Thương mại"],
    affectedDemoContractIds: [],
    impactAssessment: `Đánh giá sơ bộ tự động: Văn bản thuộc lĩnh vực ${legalField}. Cần WF09 phân tích chi tiết tác động vào kho hợp đồng.`,
    actionRequired: "Chờ WF08 tóm tắt → WF09 phân tích tác động rủi ro hợp đồng.",
    ingestedAt: new Date().toISOString(),
  };

  const updated = [newDoc, ...laws.value];
  if (saveToLocalStorage(updated)) {
    showAddModal.value = false;
    showToast(`WF07: Thu thập thành công "${selected.code} — ${selected.title}" từ API!`);
    apiSearchResults.value = [];
    apiSelectedIndex.value = -1;
  }
}

const manualForm = ref({
  code: "",
  title: "",
  issuer: "Chính phủ",
  effectiveDate: "2026-12-01",
  field: "Công nghệ & Dữ liệu",
  summary: "",
  impactLevel: "medium",
  actionRequired: "",
});

function saveToLocalStorage(data) {
  try {
    localStorage.setItem(lawsStorageKey, JSON.stringify(data));
    laws.value = data;
    return true;
  } catch (err) {
    showToast("Không thể lưu dữ liệu vào trình duyệt!");
    return false;
  }
}

function showToast(msg) {
  toastMessage.value = msg;
  setTimeout(() => {
    toastMessage.value = "";
  }, 3500);
}

const filteredLaws = computed(() => {
  return laws.value.filter((law) => {
    const matchImpact =
      impactFilter.value === "all" || law.impactLevel === impactFilter.value;
    const matchField =
      fieldFilter.value === "all" || law.field === fieldFilter.value;
    const text = [law.code, law.title, law.field, law.summary]
      .join(" ")
      .toLowerCase();
    const matchQuery = text.includes(query.value.toLowerCase().trim());
    return matchImpact && matchField && matchQuery;
  });
});

const stats = computed(() => {
  const total = laws.value.length;
  const highImpact = laws.value.filter((l) => l.impactLevel === "high").length;
  const affectedContractCount = new Set(
    laws.value.flatMap((l) => l.affectedDemoContractIds || []),
  ).size;
  return { total, highImpact, affectedContractCount };
});

function getImpactBadge(level) {
  switch (level) {
    case "high":
      return { tone: "danger", label: "Tác động cao" };
    case "medium":
      return { tone: "warning", label: "Tác động vừa" };
    case "low":
      return { tone: "neutral", label: "Tác động thấp" };
    default:
      return { tone: "neutral", label: "Chưa đánh giá" };
  }
}

function getAffectedContracts(law) {
  if (!law || !props.contracts) return [];
  const directMatches = (law.affectedDemoContractIds || [])
    .map((id) => props.contracts.find((c) => c.id === id))
    .filter(Boolean);

  if (directMatches.length) return directMatches;

  return props.contracts.filter((c) =>
    (law.affectedContractTypes || []).includes(c.type),
  );
}

function handleOpenContract(contract) {
  selectedLaw.value = null;
  emit("open-contract", contract);
}

// WF07: Nạp thủ công
function handleManualAdd() {
  if (!manualForm.value.code || !manualForm.value.title) {
    showToast("Vui lòng điền đủ số hiệu và tên văn bản!");
    return;
  }

  const newDoc = {
    id: `law-manual-${Date.now()}`,
    code: manualForm.value.code.trim(),
    title: manualForm.value.title.trim(),
    issuer: manualForm.value.issuer,
    issueDate: new Date().toISOString().slice(0, 10),
    effectiveDate: manualForm.value.effectiveDate,
    field: manualForm.value.field,
    source: "Chuyên viên nạp thủ công (WF07)",
    status: "Đang có hiệu lực",
    summary:
      manualForm.value.summary ||
      "Văn bản pháp luật mới tiếp nhận cần hoàn thiện đối chiếu.",
    keyChanges: [
      {
        clause: "Điều khoản chung",
        oldRule: "Quy định tiền nhiệm liên quan.",
        change:
          "Cần rà soát các điều khoản hợp đồng tương ứng theo tiêu chuẩn mới.",
        note:
          manualForm.value.actionRequired || "Rà soát hợp đồng thuộc phạm vi.",
      },
    ],
    impactLevel: manualForm.value.impactLevel,
    affectedContractTypes: ["Dịch vụ", "Thương mại"],
    affectedDemoContractIds: ["demo-1"],
    impactAssessment: `Đánh giá sơ bộ: Cần rà soát các hợp đồng theo lĩnh vực ${manualForm.value.field}.`,
    actionRequired:
      manualForm.value.actionRequired ||
      "Rà soát và ký phụ lục sửa đổi nếu phát hiện xung đột.",
  };

  const updated = [newDoc, ...laws.value];
  if (saveToLocalStorage(updated)) {
    showAddModal.value = false;
    showToast(`Đã thêm văn bản ${newDoc.code} thành công!`);
    manualForm.value = {
      code: "",
      title: "",
      issuer: "Chính phủ",
      effectiveDate: "2026-12-01",
      field: "Công nghệ & Dữ liệu",
      summary: "",
      impactLevel: "medium",
      actionRequired: "",
    };
  }
}

// WF08: Sao chép tóm tắt cho Ban Giám đốc
function copyExecutiveSummary(law) {
  const text = `[BÁO CÁO PHÁP CHẾ CHO BAN GIÁM ĐỐC / ĐIỀU HÀNH]\n\nVăn bản: ${law.title} (Số: ${law.code})\nCơ quan ban hành: ${law.issuer} · Hiệu lực từ: ${law.effectiveDate}\nLĩnh vực: ${law.field} · Mức độ tác động: ${getImpactBadge(law.impactLevel).label}\n\nTÓM TẮT TRỌNG TÂM (WF08):\n${law.summary}\n\nĐIỂM MỚI QUAN TRỌNG:\n${law.keyChanges.map((k, i) => `${i + 1}. ${k.clause}: ${k.change} (Lưu ý: ${k.note})`).join("\n")}\n\nĐÁNH GIÁ TÁC ĐỘNG HỆ THỐNG HỢP ĐỒNG (WF09):\n${law.impactAssessment}\n\nKHUYẾN NGHỊ HÀNH ĐỘNG:\n${law.actionRequired}`;

  navigator.clipboard.writeText(text).then(() => {
    isCopied.value = true;
    showToast("Đã sao chép báo cáo tóm tắt vào bộ nhớ tạm!");
    setTimeout(() => {
      isCopied.value = false;
    }, 2500);
  });
}

// WF09: Chạy quét tác động toàn bộ hợp đồng
function runFullImpactScan() {
  isScanning.value = true;
  scanResults.value = null;

  setTimeout(() => {
    isScanning.value = false;
    const allContracts = props.contracts || [];
    let highRiskCount = 0;
    let mediumRiskCount = 0;

    const details = laws.value.map((l) => {
      const affected = getAffectedContracts(l);
      if (l.impactLevel === "high") highRiskCount += affected.length;
      if (l.impactLevel === "medium") mediumRiskCount += affected.length;
      return {
        lawCode: l.code,
        lawTitle: l.title,
        impactLevel: l.impactLevel,
        affectedContracts: affected,
      };
    });

    scanResults.value = {
      timestamp: new Date().toLocaleTimeString("vi-VN"),
      totalContracts: allContracts.length,
      highRiskCount,
      mediumRiskCount,
      details,
    };
    showToast(
      `WF09 hoàn tất: Đã quét ${allContracts.length} hợp đồng qua ${laws.value.length} văn bản luật!`,
    );
  }, 1200);
}

// Bắn cảnh báo sang WF12 (Hoàng)
function dispatchAlertToWF12(law) {
  showToast(
    `WF09 ➔ WF12: Đã gửi thông báo cảnh báo khẩn về văn bản ${law.code} sang hệ thống Tổng hợp Báo cáo!`,
  );
}

// Khôi phục dữ liệu gốc từ API
function resetLawsDemo() {
  if (confirm("Khôi phục danh mục văn bản pháp luật về bộ dữ liệu gốc từ API?")) {
    saveToLocalStorage(structuredClone(demoLaws));
    showToast("Đã khôi phục dữ liệu pháp luật từ API.");
  }
}
</script>

<template>
  <div class="legal-page">
    <!-- Banner phạm vi và nhóm chức năng của Sang -->
    <section class="panel workflow-scope-box">
      <div class="scope-header">
        <div class="avatar scope-avatar">S</div>
        <div class="scope-info">
          <div class="scope-title-line">
            <h3>Sang · Theo dõi pháp luật & Phân tích tác động</h3>
            <span class="badge success">Đang hoạt động · 12 Bước n8n</span>
          </div>
          <p class="muted">
            Quy trình khép kín: <b>WF07 (Thu thập & Chuẩn hóa)</b> ➔
            <b>WF08 (Tóm tắt & Đối chiếu điều khoản)</b> ➔
            <b>WF09 (Phân tích rủi ro hợp đồng)</b>. Tương thích liên kết sang
            WF12.
          </p>
        </div>
      </div>
      <div class="scope-actions">
        <button class="button secondary" @click="runFullImpactScan">
          <RefreshCw :size="15" :class="{ 'spin-icon': isScanning }" />
          {{ isScanning ? "Đang quét..." : "Quét tác động hợp đồng (WF09)" }}
        </button>
        <button class="button primary" @click="showAddModal = true">
          <PlusCircle :size="16" />
          Thu thập văn bản mới (WF07)
        </button>
      </div>
    </section>

    <!-- Hộp hiển thị kết quả quét tác động toàn diện WF09 -->
    <transition name="fade">
      <div v-if="scanResults" class="panel scan-results-panel">
        <div class="section-head">
          <div style="display: flex; align-items: center; gap: 9px">
            <Sparkles :size="20" style="color: #16836e" />
            <div>
              <h2 style="font-size: 15px">
                Kết quả quét tác động toàn bộ kho hợp đồng (WF09)
              </h2>
              <p class="muted">
                Hoàn tất lúc {{ scanResults.timestamp }} · Đã đối chiếu
                {{ scanResults.totalContracts }} hồ sơ hợp đồng
              </p>
            </div>
          </div>
          <button
            class="icon-button"
            @click="scanResults = null"
            aria-label="Đóng kết quả quét"
          >
            <X :size="18" />
          </button>
        </div>

        <div class="scan-summary-grid">
          <div class="scan-stat-card danger">
            <span>CẢNH BÁO RỦI RO CAO (HIGH)</span>
            <strong>{{ scanResults.highRiskCount }} hợp đồng</strong>
            <small>Cần ký phụ lục hoặc sửa đổi điều khoản ngay</small>
          </div>
          <div class="scan-stat-card warning">
            <span>LƯU Ý THEO DÕI (MEDIUM)</span>
            <strong>{{ scanResults.mediumRiskCount }} hợp đồng</strong>
            <small>Cần cập nhật quy trình nghiệm thu / thanh toán</small>
          </div>
          <div class="scan-stat-card success">
            <span>TRẠNG THÁI HỆ THỐNG</span>
            <strong style="color: #16836e">Đã kích hoạt bảo vệ</strong>
            <small>Liên kết tự động cảnh báo sang WF12</small>
          </div>
        </div>
      </div>
    </transition>

    <!-- Thống kê văn bản & tác động -->
    <div class="stats legal-stats">
      <article>
        <div>
          <span>VĂN BẢN ĐÃ THU THẬP (WF07)</span>
          <strong>{{ stats.total }}</strong>
        </div>
        <BookOpen :size="20" />
      </article>

      <article>
        <div>
          <span>CẢNH BÁO TÁC ĐỘNG CAO (WF09)</span>
          <strong style="color: #bd7270">{{ stats.highImpact }}</strong>
        </div>
        <ShieldAlert :size="20" />
      </article>

      <article>
        <div>
          <span>HỢP ĐỒNG CẦN RÀ SOÁT / SỬA ĐỔI</span>
          <strong style="color: #b08630">{{
            stats.affectedContractCount
          }}</strong>
        </div>
        <FileText :size="20" />
      </article>

      <article>
        <div>
          <span>NGUỒN THU THẬP ĐANG THEO DÕI</span>
          <strong>3 cổng chính thống</strong>
        </div>
        <Building :size="20" />
      </article>
    </div>

    <!-- Bảng danh sách văn bản luật -->
    <section class="panel">
      <div class="section-head">
        <div>
          <h2>Danh mục văn bản pháp luật</h2>
          <p class="muted">
            Cập nhật, đối chiếu và phân tích tác động theo thời gian thực
          </p>
        </div>
        <div style="display: flex; gap: 8px; align-items: center">
          <span class="badge neutral">{{ filteredLaws.length }} văn bản</span>
          <button
            class="text-button"
            @click="resetLawsDemo"
            title="Khôi phục dữ liệu ban đầu"
          >
            Khôi phục demo
          </button>
        </div>
      </div>

      <!-- Thanh công cụ tìm kiếm và lọc -->
      <div class="toolbar">
        <label class="search">
          <Search :size="18" />
          <input
            v-model="query"
            placeholder="Tìm theo số hiệu văn bản, tên luật hoặc từ khóa tóm tắt…"
            aria-label="Tìm văn bản luật"
          />
        </label>

        <select v-model="impactFilter" aria-label="Lọc mức độ tác động">
          <option value="all">Tất cả mức độ tác động</option>
          <option value="high">Tác động cao</option>
          <option value="medium">Tác động vừa</option>
          <option value="low">Tác động thấp</option>
        </select>

        <select v-model="fieldFilter" aria-label="Lọc lĩnh vực">
          <option value="all">Tất cả lĩnh vực</option>
          <option value="Công nghệ & Dữ liệu">Công nghệ & Dữ liệu</option>
          <option value="Bất động sản & Đất đai">Bất động sản & Đất đai</option>
          <option value="Lao động & Tiền lương">Lao động & Tiền lương</option>
          <option value="Thương mại & Dịch vụ">Thương mại & Dịch vụ</option>
        </select>
      </div>

      <!-- Bảng dữ liệu -->
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>VĂN BẢN (WF07)</th>
              <th>CƠ QUAN & HIỆU LỰC</th>
              <th>LĨNH VỰC</th>
              <th>MỨC TÁC ĐỘNG (WF09)</th>
              <th>HỢP ĐỒNG LIÊN QUAN</th>
              <th><span class="sr-only">Thao tác</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="law in filteredLaws" :key="law.id">
              <td>
                <div class="table-title">
                  <span
                    class="file-icon"
                    style="background: #eaf6f3; color: #16836e"
                  >
                    <BookOpen :size="18" />
                  </span>
                  <div>
                    <b>{{ law.title }}</b>
                    <small>Số: {{ law.code }} · {{ law.source }}</small>
                  </div>
                </div>
              </td>
              <td>
                <div>
                  <b>{{ law.issuer }}</b>
                </div>
                <small>Hiệu lực: {{ law.effectiveDate }}</small>
              </td>
              <td>
                <span class="badge neutral">{{ law.field }}</span>
              </td>
              <td>
                <span :class="['badge', getImpactBadge(law.impactLevel).tone]">
                  {{ getImpactBadge(law.impactLevel).label }}
                </span>
              </td>
              <td>
                <div v-if="getAffectedContracts(law).length">
                  <span class="badge warning">
                    {{ getAffectedContracts(law).length }} hợp đồng
                  </span>
                </div>
                <span v-else class="muted" style="font-size: 10px"
                  >Không có</span
                >
              </td>
              <td>
                <button
                  class="button secondary"
                  style="min-height: 32px; padding: 4px 10px; font-size: 10px"
                  @click="
                    selectedLaw = law;
                    activeDetailTab = 'summary';
                  "
                >
                  Xem chi tiết <ArrowUpRight :size="14" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>

        <p v-if="!filteredLaws.length" class="empty">
          Không tìm thấy văn bản pháp luật phù hợp.
        </p>
      </div>
    </section>

    <!-- Modal Chi tiết văn bản, Tóm tắt (WF08) & Tác động (WF09) -->
    <div
      v-if="selectedLaw"
      class="modal-backdrop"
      @click.self="selectedLaw = null"
    >
      <div class="modal legal-modal">
        <div class="section-head">
          <div>
            <span class="eyebrow" style="color: #16836e">
              CHI TIẾT VĂN BẢN & PHÂN TÍCH TÁC ĐỘNG
            </span>
            <h2>{{ selectedLaw.title }}</h2>
            <p class="muted">
              Số hiệu: <b>{{ selectedLaw.code }}</b> · Cơ quan ban hành:
              {{ selectedLaw.issuer }}
            </p>
          </div>
          <button
            class="icon-button"
            @click="selectedLaw = null"
            aria-label="Đóng"
          >
            <X :size="20" />
          </button>
        </div>

        <!-- Tag thông tin cơ bản -->
        <div class="meta-pills">
          <span class="badge neutral"
            >Hiệu lực: {{ selectedLaw.effectiveDate }}</span
          >
          <span class="badge neutral">Lĩnh vực: {{ selectedLaw.field }}</span>
          <span
            :class="['badge', getImpactBadge(selectedLaw.impactLevel).tone]"
          >
            {{ getImpactBadge(selectedLaw.impactLevel).label }}
          </span>
          <span class="badge success">{{ selectedLaw.status }}</span>
        </div>

        <!-- Tab điều hướng trong Modal -->
        <div class="tabs modal-tabs">
          <button
            :class="{ selected: activeDetailTab === 'summary' }"
            @click="activeDetailTab = 'summary'"
          >
            Tóm tắt quản trị (WF08)
          </button>
          <button
            :class="{ selected: activeDetailTab === 'diff' }"
            @click="activeDetailTab = 'diff'"
          >
            Bảng đối chiếu điều khoản (Diff View)
          </button>
          <button
            :class="{ selected: activeDetailTab === 'impact' }"
            @click="activeDetailTab = 'impact'"
          >
            Phân tích tác động hợp đồng (WF09)
          </button>
        </div>

        <!-- TAB 1: Tóm tắt quản trị (WF08) -->
        <div v-if="activeDetailTab === 'summary'" class="legal-section">
          <div class="section-title">
            <FileText :size="17" />
            <b>WF08 · Bản tóm tắt cho Ban Giám đốc & Pháp chế</b>
          </div>
          <p class="summary-text">{{ selectedLaw.summary }}</p>

          <div class="summary-actions">
            <button
              class="button secondary"
              style="font-size: 10px; padding: 6px 12px"
              @click="copyExecutiveSummary(selectedLaw)"
            >
              <component :is="isCopied ? Check : Copy" :size="14" />
              {{
                isCopied ? "Đã sao chép báo cáo!" : "Sao chép tóm tắt báo cáo"
              }}
            </button>
          </div>

          <h4 style="margin: 16px 0 8px; font-size: 12px; color: #2c4364">
            Điểm mới trọng tâm:
          </h4>
          <div class="change-list">
            <div
              v-for="(change, idx) in selectedLaw.keyChanges"
              :key="idx"
              class="change-item"
            >
              <span class="change-clause">{{ change.clause }}</span>
              <div class="change-body">
                <b>{{ change.change }}</b>
                <p>Khuyến nghị: {{ change.note }}</p>
              </div>
            </div>
          </div>
        </div>

        <!-- TAB 2: Bảng đối chiếu điều khoản Side-by-side (WF08) -->
        <div v-else-if="activeDetailTab === 'diff'" class="legal-section">
          <div class="section-title">
            <RefreshCw :size="17" />
            <b>WF08 · Đối chiếu quy định cũ vs Quy định mới</b>
          </div>
          <p class="muted" style="font-size: 11px; margin-bottom: 12px">
            So sánh trực quan các thay đổi về trần phạt vi phạm, nghĩa vụ pháp
            lý và yêu cầu tuân thủ.
          </p>

          <div class="diff-table-container">
            <div
              v-for="(change, idx) in selectedLaw.keyChanges"
              :key="idx"
              class="diff-row-card"
            >
              <div class="diff-header">
                <b>{{ change.clause }}</b>
                <span class="badge neutral">Thay đổi trọng tâm</span>
              </div>
              <div class="diff-grid">
                <div class="diff-col old">
                  <span class="diff-label">QUY ĐỊNH PHÁP LUẬT TIỀN NHIỆM</span>
                  <p>{{ change.oldRule || "Theo quy định pháp luật cũ." }}</p>
                </div>
                <div class="diff-col new">
                  <span class="diff-label">QUY ĐỊNH MỚI ÁP DỤNG HIỆN HÀNH</span>
                  <p>{{ change.change }}</p>
                </div>
              </div>
              <div class="diff-footer">
                <small><b>Lưu ý pháp chế:</b> {{ change.note }}</small>
              </div>
            </div>
          </div>
        </div>

        <!-- TAB 3: Phân tích tác động hợp đồng (WF09) -->
        <div v-else class="legal-section impact-box">
          <div class="section-title" style="color: #bd7270">
            <AlertTriangle :size="17" />
            <b>WF09 · Đánh giá rủi ro & Danh sách hợp đồng chịu ảnh hưởng</b>
          </div>
          <p style="margin: 8px 0; font-size: 11px; color: #49586d">
            {{ selectedLaw.impactAssessment }}
          </p>

          <div class="action-recommendation">
            <b>Khuyến nghị hành động:</b>
            <span>{{ selectedLaw.actionRequired }}</span>
          </div>

          <!-- Danh sách hợp đồng bị tác động trực tiếp -->
          <div class="affected-contracts-list" style="margin-top: 14px">
            <div
              style="
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 8px;
              "
            >
              <h4 style="font-size: 11px; margin: 0; color: #233956">
                Các hợp đồng trong kho có nguy cơ bị ảnh hưởng:
              </h4>
              <button
                v-if="
                  selectedLaw.impactLevel === 'high' &&
                  getAffectedContracts(selectedLaw).length
                "
                class="button secondary"
                style="min-height: 28px; padding: 2px 10px; font-size: 9px"
                @click="dispatchAlertToWF12(selectedLaw)"
              >
                <Send :size="12" /> Bắn cảnh báo sang WF12
              </button>
            </div>

            <div
              v-if="getAffectedContracts(selectedLaw).length"
              class="contract-chips"
            >
              <div
                v-for="c in getAffectedContracts(selectedLaw)"
                :key="c.id"
                class="affected-card"
              >
                <div>
                  <div style="display: flex; align-items: center; gap: 8px">
                    <b>{{ c.title }}</b>
                    <span
                      :class="[
                        'badge',
                        getImpactBadge(selectedLaw.impactLevel).tone,
                      ]"
                    >
                      Rủi ro: {{ getImpactBadge(selectedLaw.impactLevel).label }}
                    </span>
                  </div>
                  <small
                    >{{ c.partner }} · Loại: {{ c.type }} · Giai đoạn:
                    {{ c.stage === "signed" ? "Đã ký" : "Bản nháp" }}</small
                  >
                </div>
                <button
                  class="button secondary"
                  style="min-height: 28px; padding: 2px 8px; font-size: 9px"
                  @click="handleOpenContract(c)"
                >
                  Mở hồ sơ <ExternalLink :size="12" />
                </button>
              </div>
            </div>

            <p v-else class="muted" style="font-size: 11px; margin: 5px 0">
              Không có hợp đồng nào hiện tại bị ảnh hưởng trực tiếp bởi văn bản
              này.
            </p>
          </div>
        </div>

        <div class="form-actions">
          <button class="button secondary" @click="selectedLaw = null">
            Đóng
          </button>
        </div>
      </div>
    </div>

    <!-- Modal Thu thập văn bản mới (WF07) — Tìm kiếm từ API dulieuphapluat.vn -->
    <div
      v-if="showAddModal"
      class="modal-backdrop"
      @click.self="showAddModal = false"
    >
      <div class="modal" style="max-width: 640px">
        <div class="section-head">
          <div>
            <span class="eyebrow" style="color: #16836e"
              >THU THẬP VĂN BẢN (WF07)</span
            >
            <h2>Tìm kiếm & Thu thập từ API pháp luật</h2>
          </div>
          <button
            class="icon-button"
            @click="showAddModal = false"
            aria-label="Đóng"
          >
            <X :size="19" />
          </button>
        </div>

        <div class="tabs modal-tabs">
          <button
            :class="{ selected: addMode === 'api' }"
            @click="addMode = 'api'"
          >
            <Search :size="13" /> Tìm từ Web API
          </button>
          <button
            :class="{ selected: addMode === 'manual' }"
            @click="addMode = 'manual'"
          >
            Nạp thủ công (Manual)
          </button>
        </div>

        <!-- Chế độ 1: Tìm kiếm trực tiếp từ API dulieuphapluat.vn -->
        <div v-if="addMode === 'api'">
          <p class="muted" style="font-size: 11px; margin-bottom: 14px">
            Nhập từ khóa tìm kiếm để truy vấn trực tiếp cơ sở dữ liệu văn bản
            quy phạm pháp luật Việt Nam qua
            <b>api.dulieuphapluat.vn</b>. Kết quả sẽ được chuẩn hóa và nạp vào
            kho theo luồng WF07 (12 bước).
          </p>

          <div style="display: flex; gap: 8px; align-items: flex-end">
            <label style="flex: 1">
              <span>Từ khóa tìm kiếm:</span>
              <input
                v-model="apiSearchQuery"
                placeholder="vd: hợp đồng lao động, bảo vệ dữ liệu, đất đai..."
                @keyup.enter="searchLegalApi"
              />
            </label>
            <button
              class="button primary"
              style="height: 36px; white-space: nowrap"
              :disabled="isApiSearching"
              @click="searchLegalApi"
            >
              <Search :size="14" />
              {{ isApiSearching ? "Đang tìm..." : "Tìm kiếm" }}
            </button>
          </div>

          <!-- Thông báo lỗi -->
          <p
            v-if="apiError"
            style="
              color: #d32f2f;
              font-size: 11px;
              margin-top: 10px;
              padding: 8px 12px;
              background: #fef2f2;
              border-radius: 6px;
            "
          >
            ⚠️ {{ apiError }}
          </p>

          <!-- Loading -->
          <div
            v-if="isApiSearching"
            style="
              text-align: center;
              padding: 20px;
              color: #888;
              font-size: 12px;
            "
          >
            <RefreshCw :size="18" class="spin-icon" />
            <p style="margin-top: 6px">
              Đang truy vấn api.dulieuphapluat.vn...
            </p>
          </div>

          <!-- Danh sách kết quả -->
          <div
            v-if="apiSearchResults.length"
            style="margin-top: 14px; max-height: 280px; overflow-y: auto"
          >
            <p
              style="
                font-size: 10px;
                color: #888;
                margin-bottom: 8px;
                font-weight: 600;
              "
            >
              Tìm thấy {{ apiSearchResults.length }} văn bản — chọn để thu
              thập:
            </p>
            <div
              v-for="(doc, idx) in apiSearchResults"
              :key="doc.apiId"
              class="change-item"
              :style="{
                cursor: 'pointer',
                background:
                  apiSelectedIndex === idx ? '#eef6ff' : '#fbfcfe',
                border:
                  apiSelectedIndex === idx
                    ? '2px solid #3b82f6'
                    : '1px solid #e8eaed',
                marginBottom: '8px',
              }"
              @click="apiSelectedIndex = idx"
            >
              <div style="display: flex; align-items: center; gap: 8px">
                <input
                  type="radio"
                  :checked="apiSelectedIndex === idx"
                  style="margin: 0; accent-color: #3b82f6"
                />
                <div style="flex: 1">
                  <b style="font-size: 11px; color: #1a1a2e">{{
                    doc.code
                  }}</b>
                  <span
                    style="
                      font-size: 10px;
                      color: #666;
                      margin-left: 6px;
                    "
                    >{{ doc.type }}</span
                  >
                  <p style="font-size: 10.5px; margin: 3px 0 0">
                    {{ doc.title }}
                  </p>
                  <small class="muted" style="font-size: 9.5px">
                    {{ doc.issuer }} · Ban hành: {{ doc.issueDate }} · Hiệu
                    lực: {{ doc.effectiveDate || "—" }} ·
                    <span
                      :style="{
                        color:
                          doc.status === 'Còn hiệu lực'
                            ? '#16a34a'
                            : '#d97706',
                      }"
                      >{{ doc.status }}</span
                    >
                  </small>
                </div>
              </div>
            </div>
          </div>

          <div class="form-actions" style="margin-top: 20px">
            <button class="button secondary" @click="showAddModal = false">
              Hủy
            </button>
            <button
              class="button primary"
              :disabled="apiSelectedIndex < 0"
              @click="handleApiIngest"
            >
              <Download :size="15" /> Thu thập & Nạp vào kho (WF07)
            </button>
          </div>
        </div>

        <!-- Chế độ 2: Nạp thủ công -->
        <div v-else>
          <div class="form-grid">
            <label>
              <span>Số hiệu văn bản *</span>
              <input
                v-model="manualForm.code"
                placeholder="vd: 45/2024/NĐ-CP"
                required
              />
            </label>
            <label>
              <span>Cơ quan ban hành</span>
              <input
                v-model="manualForm.issuer"
                placeholder="vd: Chính phủ, Quốc hội..."
              />
            </label>
          </div>

          <label>
            <span>Tên văn bản pháp luật *</span>
            <input
              v-model="manualForm.title"
              placeholder="vd: Nghị định quy định về..."
              required
            />
          </label>

          <div class="form-grid">
            <label>
              <span>Lĩnh vực</span>
              <select v-model="manualForm.field">
                <option value="Công nghệ & Dữ liệu">Công nghệ & Dữ liệu</option>
                <option value="Bất động sản & Đất đai">
                  Bất động sản & Đất đai
                </option>
                <option value="Lao động & Tiền lương">
                  Lao động & Tiền lương
                </option>
                <option value="Thương mại & Dịch vụ">
                  Thương mại & Dịch vụ
                </option>
              </select>
            </label>
            <label>
              <span>Mức tác động dự kiến</span>
              <select v-model="manualForm.impactLevel">
                <option value="high">Tác động cao (High)</option>
                <option value="medium">Tác động vừa (Medium)</option>
                <option value="low">Tác động thấp (Low)</option>
              </select>
            </label>
          </div>

          <label>
            <span>Tóm tắt nội dung chính (WF08)</span>
            <textarea
              v-model="manualForm.summary"
              rows="3"
              placeholder="Tóm tắt ngắn gọn các điểm điều chỉnh mới..."
            ></textarea>
          </label>

          <label>
            <span>Khuyến nghị xử lý hợp đồng (WF09)</span>
            <input
              v-model="manualForm.actionRequired"
              placeholder="vd: Ký phụ lục sửa đổi điều khoản thanh toán..."
            />
          </label>

          <div class="form-actions">
            <button class="button secondary" @click="showAddModal = false">
              Hủy
            </button>
            <button class="button primary" @click="handleManualAdd">
              Lưu văn bản vào kho
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Toast thông báo cục bộ -->
    <transition name="fade">
      <div v-if="toastMessage" class="toast" role="status">
        {{ toastMessage }}
      </div>
    </transition>
  </div>
</template>

<style scoped>
.workflow-scope-box {
  background: linear-gradient(135deg, #f0fdf9 0%, #ffffff 100%);
  border-left: 4px solid #16836e;
  margin-bottom: 20px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 15px;
  flex-wrap: wrap;
}
.scope-header {
  display: flex;
  align-items: center;
  gap: 14px;
}
.scope-avatar {
  background: #16836e;
  color: white;
  font-weight: 700;
  width: 42px;
  height: 42px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.scope-title-line {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 4px;
}
.scope-title-line h3 {
  margin: 0;
  font-size: 15px;
}
.scope-actions {
  display: flex;
  gap: 9px;
  align-items: center;
}
.legal-stats article {
  border-top: 3px solid #16836e;
}
.meta-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
  padding-bottom: 12px;
  border-bottom: 1px solid #edf1f6;
}
.modal-tabs {
  margin: 0 0 16px 0;
}
.legal-section {
  background: #fbfcfe;
  border: 1px solid #e7ecf4;
  border-radius: 9px;
  padding: 16px;
  margin-bottom: 16px;
}
.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #16836e;
  margin-bottom: 8px;
}
.summary-text {
  font-size: 11px;
  line-height: 1.8;
  color: #3b4e68;
}
.summary-actions {
  margin: 10px 0 14px;
}
.change-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.change-item {
  display: flex;
  gap: 10px;
  background: white;
  border: 1px solid #e6ebf3;
  padding: 10px 12px;
  border-radius: 6px;
  font-size: 11px;
}
.change-clause {
  background: #eaf0fc;
  color: #2756a3;
  padding: 2px 7px;
  border-radius: 4px;
  font-weight: 600;
  font-size: 10px;
  align-self: flex-start;
  white-space: nowrap;
}
.change-body b {
  display: block;
  font-size: 11px;
  color: #263850;
}
.change-body p {
  margin: 4px 0 0;
  font-size: 10px;
  color: #718198;
}
.diff-table-container {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.diff-row-card {
  background: white;
  border: 1px solid #e2e9f3;
  border-radius: 8px;
  padding: 12px;
}
.diff-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 9px;
  padding-bottom: 6px;
  border-bottom: 1px dashed #e8edf5;
}
.diff-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.diff-col {
  padding: 10px 12px;
  border-radius: 6px;
  font-size: 11px;
}
.diff-col.old {
  background: #fff8f8;
  border: 1px solid #fedcdc;
  color: #8c3a38;
}
.diff-col.new {
  background: #f1fbf6;
  border: 1px solid #c8ebd8;
  color: #256b4d;
}
.diff-label {
  display: block;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.5px;
  margin-bottom: 4px;
}
.diff-footer {
  margin-top: 8px;
  font-size: 10px;
  color: #63758d;
}
.impact-box {
  background: #fffdfb;
  border-color: #f7e6d0;
}
.action-recommendation {
  background: #fff8ef;
  border-left: 3px solid #d98a2c;
  padding: 9px 12px;
  font-size: 11px;
  border-radius: 0 6px 6px 0;
  margin: 10px 0;
  color: #8c5310;
}
.action-recommendation b {
  display: block;
  font-size: 10px;
  margin-bottom: 2px;
}
.contract-chips {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.affected-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: white;
  border: 1px solid #e7ecf4;
  padding: 10px 12px;
  border-radius: 6px;
}
.affected-card b {
  display: block;
  font-size: 11px;
  color: #283e5c;
}
.affected-card small {
  color: #8392a5;
  font-size: 9px;
}
.legal-modal {
  max-width: 780px;
}
.scan-results-panel {
  background: linear-gradient(110deg, #f3fdf9 0%, #ffffff 100%);
  border: 1px solid #c7ece0;
  margin-bottom: 22px;
}
.scan-summary-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-top: 12px;
}
.scan-stat-card {
  padding: 14px;
  border-radius: 8px;
  background: white;
  border: 1px solid #e4eaf3;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.scan-stat-card.danger {
  border-left: 4px solid #bd7270;
}
.scan-stat-card.warning {
  border-left: 4px solid #d98a2c;
}
.scan-stat-card.success {
  border-left: 4px solid #16836e;
}
.scan-stat-card span {
  font-size: 9px;
  letter-spacing: 0.6px;
  color: #798a9f;
  font-weight: 600;
}
.scan-stat-card strong {
  font-size: 16px;
  color: #213958;
}
.scan-stat-card small {
  font-size: 10px;
  color: #8393a7;
}
.spin-icon {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 760px) {
  .workflow-scope-box {
    flex-direction: column;
    align-items: flex-start;
  }
  .scope-actions {
    width: 100%;
    flex-direction: column;
  }
  .scope-actions button {
    width: 100%;
  }
  .diff-grid {
    grid-template-columns: 1fr;
  }
  .scan-summary-grid {
    grid-template-columns: 1fr;
  }
}
</style>
