<script setup>

// Tạo UUID tương thích với cả HTTP và HTTPS.
function generateUUID() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  if (globalThis.crypto?.getRandomValues) {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);

    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;

    const hex = Array.from(bytes, b =>
      b.toString(16).padStart(2, "0")
    );

    return (
      hex.slice(0, 4).join("") + "-" +
      hex.slice(4, 6).join("") + "-" +
      hex.slice(6, 8).join("") + "-" +
      hex.slice(8, 10).join("") + "-" +
      hex.slice(10, 16).join("")
    );
  }

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(
    /[xy]/g,
    c => {
      const r = Math.random() * 16 | 0;
      const v = c === "x" ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    }
  );
}


import { ref, computed, onMounted } from "vue";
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
  PlusCircle,
  Sparkles,
  RefreshCw,
  Copy,
  Check,
  Download,
  Trash2,
} from "lucide-vue-next";

const props = defineProps({
  contracts: {
    type: Array,
    default: () => [],
  },
});

const emit = defineEmits(["open-contract"]);

const editingLawId = ref(null);
const isManualCreateMode = ref(false);

function defaultManualForm() {
  return {
    code: "",
    title: "",
    issuer: "Chính phủ",
    issueDate: "",
    effectiveDate: "",
    field: "",
    sourceUrl: "",
    status: "Chưa xác định",
    summary: "",
    researchSummary: "",
    researchContent: "",
    researchSources: [],
    contentStatus: "PREVIEW_ONLY",
    impactLevel: "unassessed",
    actionRequired: "",
    content: "",
  };
}

function normalizeLawRecord(record) {
  return {
    id: record.id || `law-${generateUUID()}`,
    code: record.code || "",
    title: record.title || "",
    issuer: record.issuer || "",
    issueDate: record.issueDate || "",
    effectiveDate: record.effectiveDate || "",
    field: record.field || "",
    source: record.source || "",
    sourceUrl: record.sourceUrl || "",
    status: record.status || "Chưa xác định",
    summary: record.summary || "",
    researchSummary: record.researchSummary || "",
    researchContent: record.researchContent || "",
    researchSources: Array.isArray(record.researchSources) ? record.researchSources : [],
    contentStatus: record.contentStatus || "PREVIEW_ONLY",
    summaryStatus: record.summaryStatus || "NOT_SUMMARIZED",
    summaryUpdatedAt: record.summaryUpdatedAt || null,
    keyChanges: Array.isArray(record.keyChanges) ? record.keyChanges : [],
    impactLevel: record.impactLevel || "unassessed",
    affectedContractTypes: Array.isArray(record.affectedContractTypes)
      ? record.affectedContractTypes
      : [],
    affectedDemoContractIds: Array.isArray(record.affectedDemoContractIds)
      ? record.affectedDemoContractIds
      : [],
    impactAssessment: record.impactAssessment || "",
    actionRequired: record.actionRequired || "",
    content: record.content || record.fullText || record.text || "",
    ingestedAt: record.ingestedAt || new Date().toISOString(),
  };
}

const laws = ref([]);
const isLoadingLaws = ref(true);
const lawsError = ref("");
const query = ref("");
const impactFilter = ref("all");
const fieldFilter = ref("all");
const selectedLaw = ref(null);
const activeDetailTab = ref("research");
const toastMessage = ref("");
const isCopied = ref(false);
const isScanning = ref(false);
const scanResults = ref(null);
const showAddModal = ref(false);
const apiSearchQuery = ref("hợp đồng lao động");
const apiSearchResults = ref([]);
const apiSelectedIndex = ref(-1);
const isApiSearching = ref(false);
const isApiIngesting = ref(false);
const apiError = ref("");
const isWf08Running = ref(false);
const wf08Error = ref("");
const isWf07ResearchRunning = ref(false);
const wf07ResearchError = ref("");

async function loadLaws() {
  isLoadingLaws.value = true;
  lawsError.value = "";
  try {
    const response = await fetch("/api/laws", {
      headers: { Accept: "application/json" },
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(payload?.message || `HTTP ${response.status}`);
    }
    if (!Array.isArray(payload)) throw new Error("Backend trả dữ liệu không hợp lệ.");
    laws.value = payload.map((law) => normalizeLawRecord(law));
  } catch (error) {
    lawsError.value = `Không tải được dữ liệu từ database: ${error.message}`;
  } finally {
    isLoadingLaws.value = false;
  }
}

onMounted(loadLaws);

async function runWf08Summary(law) {
  if (isWf08Running.value) return;
  isWf08Running.value = true;
  wf08Error.value = "";

  try {
    const response = await fetch("/n8n-webhook/wf08-law-summary", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ lawId: law.id }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.status !== "SUCCESS") {
      throw new Error(payload?.message || `WF08 trả HTTP ${response.status}`);
    }

    await loadLaws();
    const refreshedLaw = laws.value.find((item) => item.id === law.id);
    if (!refreshedLaw || refreshedLaw.summaryStatus !== "SUMMARIZED") {
      throw new Error("WF08 đã trả thành công nhưng không tải lại được kết quả đã lưu từ PostgreSQL.");
    }
    selectedLaw.value = refreshedLaw;
    activeDetailTab.value = "summary";
    showToast(`WF08 đã tạo tóm tắt có dẫn chứng cho ${law.code}.`);
  } catch (error) {
    wf08Error.value = error.message;
  } finally {
    isWf08Running.value = false;
  }
}

async function refreshWf07Research(law) {
  if (isWf07ResearchRunning.value) return;
  isWf07ResearchRunning.value = true;
  wf07ResearchError.value = "";

  try {
    const researchResponse = await fetch("/api/legal-research", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ code: law.code, title: law.title, issuer: law.issuer, sourceUrl: law.sourceUrl }),
    });
    const researchPayload = await researchResponse.json().catch(() => null);
    if (!researchResponse.ok || !researchPayload?.success || !researchPayload?.data?.researchContent) {
      throw new Error(researchPayload?.message || `Tavily trả HTTP ${researchResponse.status}`);
    }

    const research = researchPayload.data;
    const saveResponse = await fetch(`/api/laws/${encodeURIComponent(law.id)}`, {
      method: "PUT",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ...law,
        researchSummary: "",
        researchContent: research.researchContent,
        researchSources: research.sources,
        contentStatus: research.contentStatus,
        content: research.researchContent,
      }),
    });
    const savePayload = await saveResponse.json().catch(() => null);
    if (!saveResponse.ok) {
      throw new Error(savePayload?.message || `Không lưu được kết quả Tavily (HTTP ${saveResponse.status})`);
    }

    await loadLaws();
    selectedLaw.value = laws.value.find((item) => item.id === law.id) || normalizeLawRecord(savePayload);
    activeDetailTab.value = "research";
    showToast(`Đã lưu ${research.wordCount} từ Tavily vào nội dung nguồn cho ${law.code}.`);
  } catch (error) {
    wf07ResearchError.value = error.message;
  } finally {
    isWf07ResearchRunning.value = false;
  }
}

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
    const response = await fetch(`/api/legal-documents?q=${q}&per_page=3`);
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.message || `HTTP ${response.status}`);
    }
    const docs = Array.isArray(payload.data) ? payload.data : [];
    if (docs.length) {
      apiSearchResults.value = docs.map((doc) => ({
        apiId: doc.apiId || doc.id,
        code: doc.code || "",
        title: doc.title || doc.name || "",
        isStored: Boolean(doc.isStored),
        issuer: doc.issuer || "",
        field: doc.field || "",
        status: doc.status || "",
        type: typeof doc.type === "string" ? doc.type : doc.type?.name || "",
        issueDate: doc.issueDate || doc.issued_date || "",
        effectiveDate: doc.effectiveDate || doc.effective_date || "",
        expiredDate: doc.expiredDate || doc.expired_date || null,
        sourceUrl: doc.sourceUrl || doc.source_url || "",
        summary: doc.summary || "",
        content: doc.content || "",
      }));
    } else {
      apiError.value = "Không tìm thấy văn bản nào với từ khóa này.";
    }
  } catch (err) {
    apiError.value = `Không tìm kiếm được văn bản: ${err.message}`;
  } finally {
    isApiSearching.value = false;
  }
}

async function handleApiIngest() {
  if (apiSelectedIndex.value < 0 || !apiSearchResults.value[apiSelectedIndex.value]) {
    showToast("Vui lòng chọn một văn bản từ kết quả tìm kiếm!");
    return;
  }

  const selected = apiSearchResults.value[apiSelectedIndex.value];
  if (selected.isStored || laws.value.some((l) => l.code === selected.code)) {
    showToast(`Văn bản ${selected.code} đã tồn tại trong kho!`);
    return;
  }

  isApiIngesting.value = true;
  apiError.value = "";
  try {
    const response = await fetch("/n8n-webhook/wf07-legal-collection", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ apiDocId: selected.apiId }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(payload?.message || `WF07 n8n trả HTTP ${response.status}`);
    }

    const result = Array.isArray(payload)
      ? payload[0]?.json || payload[0]
      : payload?.data || payload;
    if (result?.status === "ALREADY_STORED") {
      await loadLaws();
      showToast(`Văn bản ${result.lawCode || selected.code} đã có trong kho.`);
      return;
    }
    if (result?.status !== "SUCCESS" || !result?.lawId) {
      throw new Error(result?.message || "WF07 không trả về kết quả lưu hợp lệ.");
    }

    await loadLaws();
    const saved = laws.value.find((law) => law.id === result.lawId);
    showAddModal.value = false;
    showToast(`WF07 n8n: Đã lưu "${selected.code} — ${selected.title}" vào PostgreSQL.`);
    apiSearchResults.value = [];
    apiSelectedIndex.value = -1;
    if (saved) {
      selectedLaw.value = saved;
      activeDetailTab.value = "research";
    }
  } catch (error) {
    apiError.value = error.message;
  } finally {
    isApiIngesting.value = false;
  }
}

const manualForm = ref(defaultManualForm());

function resetManualForm() {
  manualForm.value = defaultManualForm();
  editingLawId.value = null;
  isManualCreateMode.value = false;
}

function openEditLaw(law) {
  editingLawId.value = law.id;
  isManualCreateMode.value = false;
  manualForm.value = {
    code: law.code || "",
    title: law.title || "",
    issuer: law.issuer || "",
    issueDate: law.issueDate || "",
    effectiveDate: law.effectiveDate || "",
    field: law.field || "",
    sourceUrl: law.sourceUrl || "",
    status: law.status || "Chưa xác định",
    summary: law.summary || "",
    researchSummary: law.researchSummary || "",
    researchContent: law.researchContent || "",
    researchSources: Array.isArray(law.researchSources) ? law.researchSources : [],
    contentStatus: law.contentStatus || "PREVIEW_ONLY",
    impactLevel: law.impactLevel || "unassessed",
    actionRequired: law.actionRequired || "",
    content: law.content || "",
  };
  showAddModal.value = true;
}

async function saveLawRecord(law) {
  const isEditing = Boolean(editingLawId.value);

  // Tạo mới thủ công sử dụng endpoint riêng.
  const isManualCreate = !isEditing && isManualCreateMode.value;

  const endpoint = isEditing
    ? `/api/laws/${encodeURIComponent(editingLawId.value)}`
    : isManualCreate
      ? "/api/laws/manual"
      : "/api/laws";

  const method = isEditing ? "PUT" : "POST";

  const requestData = normalizeLawRecord({
    ...law,
    content: typeof law.content === "string" ? law.content : "",
  });

  const response = await fetch(endpoint, {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(requestData),
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      payload?.message || `Không lưu được văn bản (HTTP ${response.status})`
    );
  }

  // Endpoint trả về bản ghi PostgreSQL đã lưu.
  const saved = normalizeLawRecord(payload);

  const index = laws.value.findIndex(
    (item) => item.id === saved.id
  );

  if (index >= 0) {
    laws.value.splice(index, 1, saved);
  } else {
    laws.value.unshift(saved);
  }

  await loadLaws();

  // Lấy lại bản ghi mới nhất sau khi tải từ database.
  return laws.value.find((item) => item.id === saved.id) || saved;
}

async function deleteLaw(lawId) {
  const target = laws.value.find((law) => law.id === lawId);
  if (!target) return;

  if (!confirm(`Xóa văn bản "${target.code} - ${target.title}" khỏi kho WF07?`)) {
    return;
  }

  try {
    const response = await fetch(`/api/laws/${encodeURIComponent(lawId)}`, { method: "DELETE" });
    if (!response.ok) {
      const payload = await response.json();
      throw new Error(payload.message || `HTTP ${response.status}`);
    }
    if (selectedLaw.value?.id === lawId) selectedLaw.value = null;
    await loadLaws();
    showToast(`Đã xóa văn bản ${target.code} khỏi database.`);
  } catch (error) {
    showToast(`Không thể xóa văn bản: ${error.message}`);
  }
}

function getResearchWordCount(law) {
  return String(law?.researchContent || "").trim().split(/\s+/).filter(Boolean).length;
}

function formatLawDate(value) {
  const date = String(value || "").slice(0, 10);
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!date || Number.isNaN(parsed.getTime())) return value || "Chưa xác định";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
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

// WF07: Nạp thủ công hoặc cập nhật metadata.
async function handleManualAdd() {
  if (!manualForm.value.code || !manualForm.value.title) {
    showToast("Vui lòng điền đủ số hiệu và tên văn bản!");
    return;
  }

  const existingLaw = laws.value.find((law) => law.id === editingLawId.value);
  const normalized = normalizeLawRecord({
    ...existingLaw,
    id: editingLawId.value || undefined,
    code: manualForm.value.code.trim(),
    title: manualForm.value.title.trim(),
    issuer: manualForm.value.issuer || "Chính phủ",
    issueDate: manualForm.value.issueDate || "",
    effectiveDate: manualForm.value.effectiveDate,
    field: manualForm.value.field,
    sourceUrl: manualForm.value.sourceUrl,
    status: manualForm.value.status,
    summary: manualForm.value.summary,
    impactLevel: manualForm.value.impactLevel,
    actionRequired: manualForm.value.actionRequired,
    content: typeof manualForm.value.content === "string"
      ? manualForm.value.content
      : "",
  });

  try {
    const saved = await saveLawRecord(normalized);
    showAddModal.value = false;
    const message = editingLawId.value
      ? `Đã cập nhật văn bản ${saved.code}!`
      : `Đã thêm văn bản ${saved.code} vào database!`;
    showToast(message);
    resetManualForm();
  } catch (error) {
    showToast(`Không lưu được văn bản: ${error.message}`);
  }
}


// WF08: Sao chép tóm tắt cho Ban Giám đốc
function copyExecutiveSummary(law) {
  const text = `[BÁO CÁO PHÁP CHẾ CHO BAN GIÁM ĐỐC / ĐIỀU HÀNH]\n\nVăn bản: ${law.title} (Số: ${law.code})\nCơ quan ban hành: ${law.issuer} · Hiệu lực từ: ${law.effectiveDate}\nLĩnh vực: ${law.field} · Mức độ tác động: ${getImpactBadge(law.impactLevel).label}\n\nTÓM TẮT TRỌNG TÂM (WF08):\n${law.summary}\n\nĐIỂM ĐÁNG CHÚ Ý & CĂN CỨ NGUỒN:\n${law.keyChanges.map((k, i) => `${i + 1}. ${k.clause}: ${k.change} (Lưu ý: ${k.note})${k.citation ? `\\n   Căn cứ: “${k.citation}”` : ""}`).join("\n")}\n\nĐÁNH GIÁ TÁC ĐỘNG HỆ THỐNG HỢP ĐỒNG (WF09):\n${law.impactAssessment}\n\nKHUYẾN NGHỊ HÀNH ĐỘNG:\n${law.actionRequired}`;

  navigator.clipboard.writeText(text).then(() => {
    isCopied.value = true;
    showToast("Đã sao chép báo cáo tóm tắt vào bộ nhớ tạm!");
    setTimeout(() => {
      isCopied.value = false;
    }, 2500);
  });
}

// WF09: Chạy quét tác động toàn bộ hợp đồng qua n8n.
async function runFullImpactScan() {
 if (isScanning.value) return;
 isScanning.value = true;
 scanResults.value = null;

 try {
   if (!laws.value.length) throw new Error("Kho chưa có văn bản pháp luật để quét.");
   const reports = [];
   for (const law of laws.value) {
     const response = await fetch("/n8n-webhook/wf09-impact-analysis", {
       method: "POST",
       headers: {
         Accept: "application/json",
         "Content-Type": "application/json",
       },
       body: JSON.stringify({ lawId: law.id, triggerMode: "MANUAL_SCAN_ALL" }),
     });
     const payload = await response.json().catch(() => null);
     const result = Array.isArray(payload) ? payload[0] : payload;
     if (!response.ok || result?.status !== "SUCCESS") {
       throw new Error(result?.message || `WF09 trả HTTP ${response.status} khi quét ${law.code}.`);
     }
     reports.push(result);
   }

   await loadLaws();
   const highRiskContracts = new Set();
   const mediumRiskContracts = new Set();
   for (const report of reports) {
     for (const impact of report.impactDetails || []) {
       if (impact.riskLevel === "HIGH") highRiskContracts.add(impact.contractId);
       else if (impact.riskLevel === "MEDIUM") mediumRiskContracts.add(impact.contractId);
     }
   }
   for (const id of highRiskContracts) mediumRiskContracts.delete(id);
   scanResults.value = {
     timestamp: new Date().toLocaleString("vi-VN"),
     totalContracts: Math.max(0, ...reports.map((report) => report.totalContracts || 0)),
     highRiskCount: highRiskContracts.size,
     mediumRiskCount: mediumRiskContracts.size,
     wf12Dispatched: reports.some((report) => report.wf12Dispatched),
     details: reports.map((report) => ({
       lawCode: report.lawCode,
       lawTitle: laws.value.find((law) => law.code === report.lawCode)?.title || report.lawCode,
       impactLevel: report.overallImpactLevel?.toLowerCase() || "low",
       affectedContracts: (report.impactDetails || [])
         .filter((impact) => impact.riskLevel !== "LOW")
         .map((impact) => props.contracts?.find((contract) => contract.id === impact.contractId) || impact),
     })),
   };
   showToast(
     `WF09 hoàn tất: đã lưu kết quả quét ${reports.length} văn bản trong PostgreSQL.`,
   );
 } catch (error) {
   showToast(`WF09 chưa hoàn tất: ${error.message}`);
 } finally {
   isScanning.value = false;
 }
}

</script>

<template>
  <div class="legal-page">
    <section class="panel legal-actions-panel">
      <div class="scope-header">
        <div class="scope-avatar"><BookOpen :size="19" /></div>
        <div class="scope-info">
          <div class="scope-title-line">
            <h3>Văn bản & tác động</h3>
          </div>
          <p>
            <span>WF07 Thu thập</span>
            <span class="workflow-divider">·</span>
            <span>WF08 Tóm tắt</span>
            <span class="workflow-divider">·</span>
            <span>WF09 Tác động</span>
          </p>
        </div>
      </div>
      <div class="scope-actions">
        <button class="button secondary" :disabled="isScanning" @click="runFullImpactScan">
          <RefreshCw :size="15" :class="{ 'spin-icon': isScanning }" />
          {{ isScanning ? "Đang quét…" : "Quét tác động" }}
        </button>
        <button
          class="button primary"
          @click="
            resetManualForm();
            isManualCreateMode = true;
            showAddModal = true;
          "
        >
          <PlusCircle :size="16" />
          Tạo văn bản
        </button>
        <button
          class="button secondary"
          @click="
            resetManualForm();
            isManualCreateMode = false;
            apiError = '';
            apiSearchResults = [];
            apiSelectedIndex = -1;
            showAddModal = true;
          "
        >
          <Search :size="16" />
          Thu thập văn bản
        </button>
      </div>
    </section>

    <transition name="fade">
      <div v-if="scanResults" class="panel scan-results-panel">
        <div class="section-head">
          <div class="scan-heading">
            <span class="scan-mark"><Sparkles :size="16" /></span>
            <div>
              <h2>Kết quả quét</h2>
              <p>{{ scanResults.timestamp }} · {{ scanResults.totalContracts }} hợp đồng</p>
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
            <span>RỦI RO CAO</span>
            <strong>{{ scanResults.highRiskCount }}</strong>
            <small>Ưu tiên pháp chế rà soát</small>
          </div>
          <div class="scan-stat-card warning">
            <span>CẦN ĐỐI CHIẾU</span>
            <strong>{{ scanResults.mediumRiskCount }}</strong>
            <small>Kiểm tra điều khoản liên quan</small>
          </div>
          <div class="scan-stat-card success">
            <span>LƯU TRỮ</span>
            <strong>Đã lưu</strong>
            <small>{{ scanResults.wf12Dispatched ? "Đã gửi cảnh báo WF12" : "WF12 chưa kết nối" }}</small>
          </div>
        </div>
      </div>
    </transition>

    <div class="stats legal-stats">
      <article>
        <div>
          <span>VĂN BẢN</span>
          <strong>{{ stats.total }}</strong>
        </div>
        <BookOpen :size="20" />
      </article>

      <article>
        <div>
          <span>RỦI RO CAO</span>
          <strong style="color: #bd7270">{{ stats.highImpact }}</strong>
        </div>
        <ShieldAlert :size="20" />
      </article>

      <article>
        <div>
          <span>HỢP ĐỒNG ẢNH HƯỞNG</span>
          <strong style="color: #b08630">{{
            stats.affectedContractCount
          }}</strong>
        </div>
        <FileText :size="20" />
      </article>

      <article>
        <div>
          <span>NGUỒN</span>
          <strong class="source-value">dulieuphapluat.vn</strong>
        </div>
        <Building :size="20" />
      </article>
    </div>

    <section class="panel">
      <div class="section-head">
        <div>
          <h2>Văn bản pháp luật</h2>
          <p class="muted">Tra cứu và theo dõi tác động</p>
        </div>
        <div style="display: flex; gap: 8px; align-items: center">
          <span class="badge neutral">{{ filteredLaws.length }} văn bản</span>
          <button
            class="button secondary"
            :disabled="isLoadingLaws"
            @click="loadLaws"
            title="Tải lại danh sách từ PostgreSQL"
          >
            <RefreshCw :size="14" :class="{ 'spin-icon': isLoadingLaws }" />
            Tải lại
          </button>
        </div>
      </div>

      <div v-if="lawsError" class="api-error" role="alert">
        {{ lawsError }}
        <button class="text-button" @click="loadLaws">Thử lại</button>
      </div>

      <div class="toolbar">
        <label class="search">
          <Search :size="18" />
          <input
            v-model="query"
            placeholder="Tìm số hiệu hoặc tên văn bản"
            aria-label="Tìm văn bản luật"
          />
        </label>

        <select v-model="impactFilter" aria-label="Lọc mức độ tác động">
          <option value="all">Mọi mức tác động</option>
          <option value="high">Cao</option>
          <option value="medium">Vừa</option>
          <option value="low">Thấp</option>
        </select>

        <select v-model="fieldFilter" aria-label="Lọc lĩnh vực">
          <option value="all">Mọi lĩnh vực</option>
          <option value="Công nghệ & Dữ liệu">Công nghệ & Dữ liệu</option>
          <option value="Bất động sản & Đất đai">Bất động sản & Đất đai</option>
          <option value="Lao động & Tiền lương">Lao động & Tiền lương</option>
          <option value="Thương mại & Dịch vụ">Thương mại & Dịch vụ</option>
        </select>
      </div>

      <div class="table-wrap">
        <table class="legal-table">
          <thead>
            <tr>
              <th>VĂN BẢN</th>
              <th>CƠ QUAN · HIỆU LỰC</th>
              <th>LĨNH VỰC</th>
              <th>TÁC ĐỘNG</th>
              <th>HỢP ĐỒNG</th>
              <th><span class="sr-only">Thao tác</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="law in filteredLaws" :key="law.id">
              <td data-label="Văn bản">
                <div class="table-title">
                  <span
                    class="file-icon"
                    style="background: #eaf6f3; color: #16836e"
                  >
                    <BookOpen :size="18" />
                  </span>
                  <div>
                    <b>{{ law.title }}</b>
                    <small>{{ law.code }} · {{ law.source }}</small>
                  </div>
                </div>
              </td>
              <td data-label="Cơ quan · hiệu lực">
                <div>
                  <b>{{ law.issuer }}</b>
                </div>
                <small>Hiệu lực {{ formatLawDate(law.effectiveDate) }}</small>
              </td>
              <td data-label="Lĩnh vực">
                <span class="badge neutral">{{ law.field }}</span>
              </td>
              <td data-label="Tác động">
                <span :class="['badge', getImpactBadge(law.impactLevel).tone]">
                  {{ getImpactBadge(law.impactLevel).label }}
                </span>
              </td>
              <td data-label="Hợp đồng">
                <div v-if="getAffectedContracts(law).length">
                  <span class="badge warning">
                    {{ getAffectedContracts(law).length }} hợp đồng
                  </span>
                </div>
                <span v-else class="muted" style="font-size: 10px"
                  >—</span
                >
              </td>
              <td data-label="Thao tác">
                <div class="row-actions" style="display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end;">
                  <button
                    class="button secondary"
                    style="min-height: 32px; padding: 4px 10px; font-size: 10px"
                    @click="
                      selectedLaw = law;
                      activeDetailTab = 'research';
                    "
                  >
                    Chi tiết <ArrowUpRight :size="14" />
                  </button>
                  <button
                    class="button secondary"
                    style="min-height: 32px; padding: 4px 8px; font-size: 10px"
                    @click="openEditLaw(law)"
                  >
                    Sửa
                  </button>
                  <button
                    class="button secondary"
                    style="min-height: 32px; padding: 4px 8px; font-size: 10px; color: #b42318"
                    @click="deleteLaw(law.id)"
                  >
                    <Trash2 :size="12" /> Xóa
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        <p v-if="isLoadingLaws" class="empty" role="status">
          Đang tải danh sách văn bản từ PostgreSQL…
        </p>
        <p v-else-if="!lawsError && !filteredLaws.length" class="empty">
          {{ query ? "Không tìm thấy văn bản phù hợp." : "Chưa có văn bản nào. Hãy tìm kiếm và thu thập từ API." }}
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
            <span class="eyebrow" style="color: #16836e">HỒ SƠ VĂN BẢN</span>
            <h2>{{ selectedLaw.title }}</h2>
            <p class="muted">
              <b>{{ selectedLaw.code }}</b><span v-if="selectedLaw.issuer"> · {{ selectedLaw.issuer }}</span>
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

        <div class="meta-pills">
          <span class="badge neutral"
            >Hiệu lực: {{ formatLawDate(selectedLaw.effectiveDate) }}</span
          >
          <span class="badge neutral">Lĩnh vực: {{ selectedLaw.field }}</span>
          <span
            :class="['badge', getImpactBadge(selectedLaw.impactLevel).tone]"
          >
            {{ getImpactBadge(selectedLaw.impactLevel).label }}
          </span>
          <span class="badge success">{{ selectedLaw.status }}</span>
        </div>

        <div class="tabs modal-tabs">
          <button
            :class="{ selected: activeDetailTab === 'research' }"
            @click="activeDetailTab = 'research'"
          >
            Nguồn
          </button>
          <button
            :class="{ selected: activeDetailTab === 'summary' }"
            @click="activeDetailTab = 'summary'"
          >
            Tóm tắt
          </button>
          <button
            :class="{ selected: activeDetailTab === 'diff' }"
            @click="activeDetailTab = 'diff'"
          >
            Điểm chính
          </button>
          <button
            :class="{ selected: activeDetailTab === 'impact' }"
            @click="activeDetailTab = 'impact'"
          >
            Tác động
          </button>
        </div>

        <div v-if="activeDetailTab === 'research'" class="legal-section">
          <section class="wf07-research-panel">
            <div class="section-title">
              <Search :size="16" />
              <b>Nội dung nguồn</b>
            </div>
            <span class="badge" :class="selectedLaw.researchContent ? 'success' : 'neutral'">
              {{
                selectedLaw.researchContent
                  ? `${getResearchWordCount(selectedLaw).toLocaleString("vi-VN")} từ`
                  : "Chưa có nội dung"
              }}
            </span>
            <button
              class="button secondary research-refresh-button"
              :disabled="isWf07ResearchRunning"
              @click="refreshWf07Research(selectedLaw)"
            >
              <RefreshCw :size="14" :class="{ 'spin-icon': isWf07ResearchRunning }" />
              {{ isWf07ResearchRunning ? "Đang trích xuất…" : "Lấy nội dung nguồn" }}
            </button>
            <p v-if="wf07ResearchError" class="wf07-error" role="alert">{{ wf07ResearchError }}</p>
            <p class="research-disclaimer">
              Nội dung trích xuất, không đảm bảo là toàn văn.
            </p>
            <ul v-if="selectedLaw.researchSources.length" class="research-source-list">
              <li v-for="source in selectedLaw.researchSources" :key="source.url">
                <a :href="source.url" target="_blank" rel="noopener noreferrer">
                  {{ source.title || source.url }}
                  <ExternalLink :size="12" />
                </a>
              </li>
            </ul>
            <details
              v-if="selectedLaw.researchContent || selectedLaw.content"
              class="research-excerpts"
              open
            >
              <summary>
                {{
                  selectedLaw.researchContent
                    ? "Nội dung đã trích xuất"
                    : "Nội dung đã nhập thủ công"
                }}
              </summary>

              <pre>{{ selectedLaw.researchContent || selectedLaw.content }}</pre>
            </details>
          </section>

          <!-- Nội dung luật được nhập và lưu thủ công -->
          <section
            v-if="
              selectedLaw.content &&
              String(selectedLaw.content).trim() &&
              String(selectedLaw.content).trim() !==
                String(selectedLaw.researchContent || '').trim()
            "
            class="legal-section"
          >
            <div class="section-title">
              <FileText :size="17" />
              <b>Nội dung luật nhập thủ công</b>
            </div>

            <div class="research-content-panel">
              <span class="badge success">
                Đã lưu trong PostgreSQL
              </span>

              <span class="badge neutral">
                {{
                  selectedLaw.content.trim().split(/\s+/).filter(Boolean).length
                    .toLocaleString("vi-VN")
                }} từ
              </span>

              <p class="research-disclaimer">
                Đây là nội dung do người dùng nhập thủ công,
                được lưu riêng trong trường content.
              </p>

              <details class="research-excerpts">
                <summary>Xem toàn văn nội dung luật</summary>
                <pre>{{ selectedLaw.content }}</pre>
              </details>
            </div>
          </section>
        </div>

        <div v-else-if="activeDetailTab === 'summary'" class="legal-section">
          <div class="section-title">
            <FileText :size="17" />
            <b>Tóm tắt điều hành</b>
          </div>
          <div class="summary-actions" style="justify-content: space-between; gap: 10px; flex-wrap: wrap;">
            <span class="badge" :class="selectedLaw.summaryStatus === 'SUMMARIZED' ? 'success' : 'neutral'">
              {{
                selectedLaw.summaryStatus === "SUMMARIZED"
                  ? `Đã phân tích${selectedLaw.summaryUpdatedAt ? ` · ${new Date(selectedLaw.summaryUpdatedAt).toLocaleString("vi-VN")}` : ""}`
                  : "Chưa có tóm tắt"
              }}
            </span>
            <button
              class="button primary"
              :disabled="isWf08Running"
              @click="runWf08Summary(selectedLaw)"
            >
              <RefreshCw :size="14" :class="{ 'spin-icon': isWf08Running }" />
              {{ isWf08Running ? "Đang tạo tóm tắt…" : "Tạo / cập nhật" }}
            </button>
          </div>
          <p v-if="wf08Error" class="wf08-error" role="alert">{{ wf08Error }}</p>
          <p v-if="selectedLaw.summary" class="summary-text">{{ selectedLaw.summary }}</p>
          <p v-else class="muted" style="margin: 10px 0; font-size: 12px;">
            Chưa có tóm tắt. Tạo từ nội dung nguồn đã lưu.
          </p>

          <div class="summary-actions">
            <button
              class="button secondary"
              style="font-size: 10px; padding: 6px 12px"
              @click="copyExecutiveSummary(selectedLaw)"
            >
              <component :is="isCopied ? Check : Copy" :size="14" />
              {{
                isCopied ? "Đã sao chép" : "Sao chép tóm tắt"
              }}
            </button>
          </div>

        </div>

        <div v-else-if="activeDetailTab === 'diff'" class="legal-section">
          <div class="section-title">
            <RefreshCw :size="17" />
            <b>Điểm chính & căn cứ</b>
          </div>
          <p class="muted" style="font-size: 11px; margin-bottom: 12px">
            Trích dẫn được đối chiếu với nội dung nguồn.
          </p>

          <div class="diff-table-container">
            <div
              v-for="(change, idx) in selectedLaw.keyChanges"
              :key="idx"
              class="diff-row-card"
            >
              <div class="diff-header">
                <b>{{ change.clause }}</b>
                <span class="badge neutral">Điểm chính</span>
              </div>
              <div class="diff-grid">
                <div class="diff-col old">
                  <span class="diff-label">CĂN CỨ</span>
                  <p>{{ change.citation || "Chưa có trích dẫn." }}</p>
                </div>
                <div class="diff-col new">
                  <span class="diff-label">NỘI DUNG</span>
                  <p>{{ change.change }}</p>
                </div>
              </div>
              <div class="diff-footer">
                <small><b>Lưu ý:</b> {{ change.note }}</small>
              </div>
            </div>
          </div>
        </div>

        <div v-else class="legal-section impact-box">
          <div class="section-title" style="color: #bd7270">
            <AlertTriangle :size="17" />
            <b>Kết quả sàng lọc</b>
          </div>
          <p style="margin: 8px 0; font-size: 11px; color: #49586d">
            {{ selectedLaw.impactAssessment }}
          </p>

          <div class="action-recommendation">
            <b>Hướng xử lý</b>
            <span>{{ selectedLaw.actionRequired }}</span>
          </div>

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
                Hợp đồng liên quan
              </h4>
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
                      {{ getImpactBadge(selectedLaw.impactLevel).label }}
                    </span>
                  </div>
                  <small
                    >{{ c.partner }} · {{ c.type }} ·
                    {{ c.stage === "signed" ? "Đã ký" : "Bản nháp" }}</small
                  >
                </div>
                <button
                  class="button secondary"
                  style="min-height: 28px; padding: 2px 8px; font-size: 9px"
                  @click="handleOpenContract(c)"
                >
                  Mở <ExternalLink :size="12" />
                </button>
              </div>
            </div>

            <p v-else class="muted" style="font-size: 11px; margin: 5px 0">
              Chưa có hợp đồng cần rà soát.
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
      @click.self="showAddModal = false; resetManualForm()"
    >
      <div class="modal law-editor-modal">
        <div class="section-head">
          <div>
            <span class="eyebrow" style="color: #16836e">
              {{
                isManualCreateMode
                  ? "TẠO VĂN BẢN THỦ CÔNG"
                  : editingLawId
                    ? "CHỈNH SỬA VĂN BẢN"
                    : "THU THẬP VĂN BẢN (WF07)"
              }}
            </span>
            <h2>
              {{
                isManualCreateMode
                  ? "Tạo văn bản pháp luật mới"
                  : editingLawId
                    ? "Chỉnh sửa văn bản"
                    : "Tìm kiếm & Thu thập từ API pháp luật"
              }}
            </h2>
          </div>
          <button
            class="icon-button"
            @click="showAddModal = false; resetManualForm()"
            aria-label="Đóng"
          >
            <X :size="19" />
          </button>
        </div>

        <div v-if="!editingLawId && !isManualCreateMode" class="tabs modal-tabs">
          <button class="selected">
            <Search :size="13" /> Tìm từ Web API
          </button>
        </div>

        <!-- Chế độ 1: Tìm kiếm trực tiếp từ API dulieuphapluat.vn -->
        <div v-if="!editingLawId && !isManualCreateMode">
          <p class="muted" style="font-size: 11px; margin-bottom: 14px">
            Nhập từ khóa tìm kiếm để truy vấn trực tiếp cơ sở dữ liệu văn bản
            quy phạm pháp luật Việt Nam qua
            <b>api.dulieuphapluat.vn</b>. Chọn từng kết quả muốn lưu vào
            PostgreSQL; không có dữ liệu mẫu tự động.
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
                    v-if="doc.isStored"
                    style="
                      margin-left: 6px;
                      padding: 2px 6px;
                      border-radius: 999px;
                      background: #e8f5e9;
                      color: #15803d;
                      font-size: 9px;
                    "
                    >Đã có trong kho</span
                  >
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
                    {{ doc.issuer }} · Ban hành {{ formatLawDate(doc.issueDate) }} ·
                    Hiệu lực {{ formatLawDate(doc.effectiveDate) }} ·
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
            <button class="button secondary" @click="showAddModal = false; resetManualForm()">
              Hủy
            </button>
            <button
              class="button primary"
              :disabled="
                isApiIngesting ||
                apiSelectedIndex < 0 ||
                apiSearchResults[apiSelectedIndex]?.isStored
              "
              @click="handleApiIngest"
            >
              <RefreshCw v-if="isApiIngesting" :size="15" class="spin-icon" />
              <Download v-else :size="15" />
              {{
                isApiIngesting
                  ? "Đang thu thập..."
                  : apiSearchResults[apiSelectedIndex]?.isStored
                  ? "Văn bản đã có trong kho"
                  : "Thu thập & Nạp vào kho (WF07)"
              }}
            </button>
          </div>
        </div>

        <!-- Chỉnh sửa metadata và nội dung của một văn bản đã thu thập -->
        <div v-else>
          <div class="edit-form-intro">
            <div class="edit-form-icon"><FileText :size="19" /></div>
            <div>
              <b>{{ isManualCreateMode ? "Thông tin văn bản mới" : "Thông tin văn bản đã thu thập" }}</b>
              <p>
                {{
                  isManualCreateMode
                    ? "Nhập thông tin văn bản pháp luật để lưu trực tiếp vào PostgreSQL."
                    : "Chỉnh sửa metadata hoặc nội dung đã lưu. Tóm tắt và đánh giá tác động thuộc WF08/WF09."
                }}
              </p>
            </div>
          </div>

          <div class="edit-form-section">
            <h3>Thông tin cơ bản</h3>
            <div class="form-grid">
            <label>
              <span>Số hiệu văn bản *</span>
              <input
                v-model="manualForm.code"
                placeholder="Số hiệu theo nguồn API"
                required
              />
            </label>
            <label>
              <span>Cơ quan ban hành</span>
              <input
                v-model="manualForm.issuer"
                placeholder="Cơ quan ban hành"
              />
            </label>

              <label>
                <span>Tên văn bản *</span>
                <input v-model="manualForm.title" placeholder="Tên văn bản" required />
              </label>
              <label>
                <span>Lĩnh vực</span>
                <input v-model="manualForm.field" placeholder="Lĩnh vực theo API" />
              </label>

            <label>
              <span>Ngày ban hành</span>
              <input v-model="manualForm.issueDate" type="date" />
            </label>
            <label>
              <span>Ngày có hiệu lực</span>
              <input v-model="manualForm.effectiveDate" type="date" />
            </label>
            <label>
              <span>Trạng thái hiệu lực</span>
              <select v-model="manualForm.status">
                <option value="Chưa xác định">Chưa xác định</option>
                <option value="Còn hiệu lực">Còn hiệu lực</option>
                <option value="Hết hiệu lực">Hết hiệu lực</option>
                <option value="Đã sửa đổi">Đã sửa đổi</option>
              </select>
            </label>
          </div>
          <label>
            <span>Liên kết nguồn</span>
            <input v-model="manualForm.sourceUrl" type="url" placeholder="https://…" />
          </label>
          </div>

          <div class="edit-form-section">
            <h3>Nội dung văn bản</h3>
            <label>
              <span>Tóm tắt (WF08)</span>
              <textarea v-model="manualForm.summary" rows="3" placeholder="Sẽ được WF08 bổ sung sau khi phân tích" />
            </label>
            <label>
              <span>Nội dung chi tiết</span>
              <textarea v-model="manualForm.content" rows="9" placeholder="Nội dung toàn văn hoặc trích yếu được API cung cấp" />
            </label>
          </div>

          <div class="form-actions">
            <button class="button secondary" @click="showAddModal = false; resetManualForm()">
              Hủy
            </button>
            <button class="button primary" @click="handleManualAdd">
              {{ isManualCreateMode ? "Lưu văn bản" : "Lưu thay đổi" }}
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
.law-editor-modal {
  width: min(760px, calc(100vw - 32px));
  max-height: min(90vh, 900px);
  overflow-y: auto;
  padding: 24px;
}
.api-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 12px 0;
  padding: 12px 14px;
  border: 1px solid #f1c7c4;
  border-radius: 8px;
  background: #fff7f6;
  color: #9c302a;
  font-size: 12px;
}
.edit-form-intro {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin: 8px 0 18px;
  padding: 14px;
  border: 1px solid #dcece8;
  border-radius: 10px;
  background: linear-gradient(135deg, #f1faf7, #fff);
  color: #253852;
}
.edit-form-icon {
  display: grid;
  width: 38px;
  height: 38px;
  flex: 0 0 38px;
  place-items: center;
  border-radius: 9px;
  background: #dff3ed;
  color: #16836e;
}
.edit-form-intro b {
  font-size: 13px;
}
.edit-form-intro p {
  margin: 4px 0 0;
  color: #69798f;
  font-size: 11px;
  line-height: 1.6;
}
.edit-form-section {
  margin: 12px 0;
  padding: 16px;
  border: 1px solid #e6ebf2;
  border-radius: 10px;
  background: #fbfcfe;
}
.edit-form-section h3 {
  margin: 0 0 14px;
  color: #263a55;
  font-size: 12px;
}
.edit-form-section label {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
  color: #40516a;
  font-size: 11px;
  font-weight: 600;
}
.edit-form-section label:last-child {
  margin-bottom: 0;
}
.edit-form-section input,
.edit-form-section select,
.edit-form-section textarea {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #d9e1eb;
  border-radius: 7px;
  padding: 9px 10px;
  background: white;
  color: #26364d;
  font: inherit;
  font-weight: 400;
}
.edit-form-section textarea {
  min-height: 76px;
  resize: vertical;
  line-height: 1.6;
}
.edit-form-section input:focus,
.edit-form-section select:focus,
.edit-form-section textarea:focus {
  outline: 2px solid #b7ddd3;
  border-color: #16836e;
}
.edit-form-section .form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 14px;
}
.edit-form-section .form-grid label {
  min-width: 0;
}
.law-editor-modal .form-actions {
  position: sticky;
  bottom: -24px;
  margin: 16px -24px -24px;
  padding: 14px 24px;
  border-top: 1px solid #e8edf3;
  background: rgba(255, 255, 255, 0.96);
}
@media (max-width: 600px) {
  .law-editor-modal {
    padding: 16px;
  }
  .edit-form-section .form-grid {
    grid-template-columns: 1fr;
  }
  .law-editor-modal .form-actions {
    bottom: -16px;
    margin: 16px -16px -16px;
    padding: 12px 16px;
  }
}
.legal-page {
  --legal-ink: #203d38;
  --legal-green: #28715f;
  min-width: 0;
  max-width: 100%;
}
.legal-actions-panel {
  background: linear-gradient(115deg, #f0f6f1 0%, #ffffff 76%);
  border: 1px solid #dfe9e2;
  box-shadow: 0 10px 24px rgba(32, 61, 56, 0.045);
  margin-bottom: 18px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 18px;
  flex-wrap: wrap;
}
.scope-header {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.scope-avatar {
  background: var(--legal-ink);
  color: white;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  box-shadow: 0 5px 12px rgba(32, 61, 56, 0.16);
}
.scope-title-line {
  display: flex;
  align-items: center;
  gap: 8px;
}
.scope-title-line h3 {
  margin: 0;
  color: var(--legal-ink);
  font-size: 14px;
  letter-spacing: -0.25px;
}
.scope-info p {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  margin: 4px 0 0;
  color: #78877f;
  font-size: 10px;
}
.workflow-divider {
  color: #b7c2ba;
}
.scope-actions {
  display: flex;
  gap: 8px;
  align-items: center;
}
.legal-actions-panel .button {
  min-height: 38px;
  padding: 8px 13px;
  border-radius: 8px;
  font-size: 10px;
}
.legal-actions-panel .button.secondary {
  border-color: #d7e2da;
  color: #416458;
}
.legal-actions-panel .button.primary {
  background: var(--legal-ink);
  box-shadow: 0 4px 9px rgba(32, 61, 56, 0.14);
}
.legal-actions-panel .button.primary:hover {
  background: #2b574b;
}
.legal-stats article {
  min-width: 0;
  border-top: 2px solid #4d8372;
  box-shadow: 0 5px 16px rgba(35, 54, 48, 0.035);
}
.legal-stats article > div {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.legal-stats .source-value {
  overflow-wrap: anywhere;
  font-size: clamp(11px, 1.1vw, 15px);
  letter-spacing: -0.35px;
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
.wf07-research-panel {
  margin-bottom: 16px;
  padding: 14px;
  border: 1px solid #d9e8e4;
  border-radius: 9px;
  background: linear-gradient(145deg, #f2faf7, #ffffff 68%);
}
.research-disclaimer,
.research-source-list,
.research-excerpts {
  font-size: 10px;
  line-height: 1.65;
  color: #62736f;
}
.research-disclaimer {
  margin: 8px 0;
}
.research-source-list {
  display: grid;
  gap: 5px;
  margin: 10px 0;
  padding-left: 18px;
}
.research-source-list a {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #16725e;
  overflow-wrap: anywhere;
}
.research-excerpts summary {
  cursor: pointer;
  color: #16725e;
}
.research-excerpts pre {
  max-height: 320px;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: #33455e;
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
.legal-table {
  white-space: normal;
}
.legal-table td {
  vertical-align: middle;
}
.legal-table td small,
.legal-table td b {
  overflow-wrap: anywhere;
}
.legal-table .table-title > div {
  min-width: 0;
}
.legal-table .row-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.legal-table .row-actions .button {
  min-height: 32px;
  padding: 4px 9px;
  font-size: 10px;
}
.scan-results-panel {
  background: linear-gradient(115deg, #f4f8f4 0%, #ffffff 75%);
  border: 1px solid #dce8df;
  margin-bottom: 18px;
}
.scan-heading {
  display: flex;
  align-items: center;
  gap: 10px;
}
.scan-heading h2 {
  color: var(--legal-ink);
}
.scan-heading p {
  margin: 3px 0 0;
  font-size: 10px;
}
.scan-mark {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border-radius: 10px;
  background: #e7f1e9;
  color: var(--legal-green);
}
.scan-summary-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-top: 12px;
}
.scan-stat-card {
  padding: 13px 14px;
  border-radius: 9px;
  background: white;
  border: 1px solid #e6ebe7;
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
  font-size: 8px;
  letter-spacing: 0.75px;
  color: #798a9f;
  font-weight: 600;
}
.scan-stat-card strong {
  font-size: 17px;
  color: var(--legal-ink);
}
.scan-stat-card small {
  font-size: 9px;
  color: #8393a7;
}
.spin-icon {
  animation: spin 1s linear infinite;
}
.wf08-error,
.wf07-error {
  margin: 10px 0;
  padding: 10px 12px;
  border: 1px solid #f1c2bd;
  border-radius: 8px;
  background: #fff5f3;
  color: #9c2f24;
  font-size: 12px;
}
.change-citation {
  margin-top: 6px;
  padding-left: 9px;
  border-left: 2px solid #8eaa9b;
  color: #526457;
  font-size: 11px;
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
  .legal-actions-panel {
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
@media (max-width: 1100px) {
  .legal-stats {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
  }
  .toolbar {
    flex-wrap: wrap;
  }
  .toolbar .search {
    flex-basis: 100%;
  }
  .legal-table,
  .legal-table tbody,
  .legal-table tr {
    display: block;
    width: 100%;
  }
  .legal-table thead {
    display: none;
  }
  .legal-table tbody {
    display: grid;
    gap: 10px;
  }
  .legal-table tr {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 16px;
    padding: 6px 14px;
    border: 1px solid #e5eae5;
    border-radius: 10px;
    background: #fff;
    transition: border-color 160ms ease, box-shadow 160ms ease;
  }
  .legal-table tr:hover {
    border-color: #c9d9cf;
    box-shadow: 0 5px 14px rgba(32, 61, 56, 0.055);
  }
  .legal-table td {
    display: flex;
    min-width: 0;
    flex-direction: column;
    align-items: flex-start;
    gap: 5px;
    padding: 9px 0;
    border: 0;
    white-space: normal;
  }
  .legal-table td::before {
    content: attr(data-label);
    color: #929e96;
    font-size: 8px;
    font-weight: 600;
    letter-spacing: 0.55px;
    text-transform: uppercase;
  }
  .legal-table td:first-child,
  .legal-table td:last-child {
    grid-column: 1 / -1;
  }
  .legal-table td:first-child::before,
  .legal-table td:last-child::before {
    display: none;
  }
  .legal-table .row-actions {
    width: 100%;
    justify-content: flex-start;
  }
}
</style>
