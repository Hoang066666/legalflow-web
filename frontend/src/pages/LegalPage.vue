<script setup>
import { ref, computed, onMounted, onUnmounted } from "vue";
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
  FilePlus,
  UploadCloud,
  FileUp,
} from "lucide-vue-next";
import { parseDocument } from "../utils/documentParser.js";
import ConfirmModal from "../components/ConfirmModal.vue";
import { apiRequest, executeWorkflow, canEditLegal } from "../utils/apiClient.js";

const confirmDeleteState = ref({ open: false, law: null, loading: false });

const props = defineProps({
  contracts: {
    type: Array,
    default: () => [],
  },
});

const emit = defineEmits(["open-contract"]);

const editingLawId = ref(null);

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
    id: record.id || `law-${crypto.randomUUID()}`,
    code: record.code || "",
    title: record.title || "",
    issuer: record.issuer || "",
    issueDate: record.issueDate || "",
    effectiveDate: record.effectiveDate || "",
    field: record.field === "Thương mại" ? "Thương mại & Dịch vụ" : (record.field || ""),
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
    impactLevel: ["high", "medium", "low", "unassessed"].includes(
      String(record.impactLevel || "").toLowerCase(),
    )
      ? String(record.impactLevel).toLowerCase()
      : "unassessed",
    affectedContractTypes: Array.isArray(record.affectedContractTypes)
      ? record.affectedContractTypes
      : [],
    affectedDemoContractIds: Array.isArray(record.affectedDemoContractIds)
      ? record.affectedDemoContractIds
      : [],
    affectedContractCount: Number(record.affectedContractCount) || 0,
    highRiskContractCount: Number(record.highRiskContractCount) || 0,
    impactScannedAt: record.impactScannedAt || null,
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
const lawImpactResults = ref([]);
const lawImpactScan = ref(null);
const isLoadingLawImpacts = ref(false);
const lawImpactsError = ref("");
const impactResultFilter = ref("affected");
const impactSummary = ref(null);
const isLoadingImpactSummary = ref(false);
const impactSummaryError = ref("");
const toastMessage = ref("");
const isCopied = ref(false);
const isScanning = ref(false);
const scanResults = ref(null);
const showAddModal = ref(false);
const modalTab = ref("create"); // 'create' | 'search'
const isSavingLaw = ref(false);
const isReadingDocFile = ref(false);
const docFileError = ref("");
const docFileSuccess = ref("");
const apiSearchQuery = ref("hợp đồng lao động");
const apiSearchResults = ref([]);
const apiSelectedIndex = ref(-1);
const isApiSearching = ref(false);
const isApiIngesting = ref(false);
const apiError = ref("");
const apiNotice = ref("");
const isWf08Running = ref(false);
const wf08Error = ref("");
const isWf07ResearchRunning = ref(false);
const wf07ResearchError = ref("");
let impactRequestId = 0;
let isPollLoading = false;

async function loadImpactSummary(silent = false) {
  if (!silent) isLoadingImpactSummary.value = true;
  impactSummaryError.value = "";
  try {
    const payload = await apiRequest("/api/wf09/impact-summary");
    if (!payload?.success || !payload?.data) {
      throw new Error(payload?.message || "Dữ liệu thống kê tác động không hợp lệ.");
    }
    impactSummary.value = payload.data;
  } catch (error) {
    impactSummaryError.value = `Không tải được thống kê tác động: ${error.message}`;
  } finally {
    if (!silent) isLoadingImpactSummary.value = false;
  }
}

async function loadLawImpactResults(lawId) {
  const requestId = ++impactRequestId;
  isLoadingLawImpacts.value = true;
  lawImpactsError.value = "";
  lawImpactScan.value = null;
  lawImpactResults.value = [];
  try {
    const payload = await apiRequest(`/api/laws/${encodeURIComponent(lawId)}/wf09-impacts`);
    if (!payload?.success || !Array.isArray(payload?.data)) {
      throw new Error(payload?.message || "Kết quả đánh giá tác động không hợp lệ.");
    }
    if (requestId === impactRequestId && selectedLaw.value?.id === lawId) {
      lawImpactResults.value = payload.data;
      lawImpactScan.value = payload.scan || null;
    }
  } catch (error) {
    if (requestId === impactRequestId && selectedLaw.value?.id === lawId) {
      lawImpactsError.value = `Không tải được kết quả đánh giá tác động: ${error.message}`;
    }
  } finally {
    if (requestId === impactRequestId) isLoadingLawImpacts.value = false;
  }
}

async function loadLaws() {
  isLoadingLaws.value = true;
  lawsError.value = "";
  try {
    const payload = await apiRequest("/api/laws");
    if (!Array.isArray(payload)) throw new Error("Backend trả dữ liệu không hợp lệ.");
    laws.value = payload.map((law) => normalizeLawRecord(law));
    await loadImpactSummary();
  } catch (error) {
    lawsError.value = `Không tải được dữ liệu từ database: ${error.message}`;
  } finally {
    isLoadingLaws.value = false;
  }
}

async function loadLawsSilent() {
  try {
    const payload = await apiRequest("/api/laws");
    if (Array.isArray(payload)) {
      laws.value = payload.map((law) => normalizeLawRecord(law));
      await loadImpactSummary(true);
    }
  } catch {}
}

let lawsPollTimer = null;
onMounted(() => {
  loadLaws();

  lawsPollTimer = setInterval(async () => {
    const isBusy =
      selectedLaw.value !== null ||
      showAddModal.value ||
      isReadingDocFile.value ||
      isSavingLaw.value ||
      isApiSearching.value ||
      isApiIngesting.value ||
      isWf07ResearchRunning.value ||
      isWf08Running.value ||
      isScanning.value ||
      isLoadingLaws.value ||
      isPollLoading;

    if (isBusy || document.hidden) return;
    isPollLoading = true;
    try {
      await loadLawsSilent();
    } finally {
      isPollLoading = false;
    }
  }, 8000);
});

onUnmounted(() => {
  if (lawsPollTimer) clearInterval(lawsPollTimer);
});

async function runWf08Summary(law) {
  if (isWf08Running.value) return;
  isWf08Running.value = true;
  wf08Error.value = "";

  try {
    const payload = await executeWorkflow("WF08", { lawId: law.id }, 210000);
    if (payload?.status !== "SUCCESS") {
      throw new Error(payload?.message || "Không hoàn tất tạo tóm tắt.");
    }

    await loadLaws();
    const refreshedLaw = laws.value.find((item) => item.id === law.id);
    if (!refreshedLaw || refreshedLaw.summaryStatus !== "SUMMARIZED") {
      throw new Error("Đã xử lý xong nhưng chưa tải lại được bản tóm tắt vừa lưu.");
    }
    selectedLaw.value = refreshedLaw;
    activeDetailTab.value = "summary";
    showToast(`Đã tạo tóm tắt có dẫn chứng cho ${law.code}.`);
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
    const researchPayload = await apiRequest("/api/legal-research", {
      method: "POST",
      timeoutMs: 90000,
      body: { code: law.code, title: law.title, issuer: law.issuer, sourceUrl: law.sourceUrl },
    });
    if (!researchPayload?.success || !researchPayload?.data?.researchContent) {
      throw new Error(researchPayload?.message || "Không trích xuất được nội dung nguồn.");
    }

    const research = researchPayload.data;
    const savePayload = await apiRequest(`/api/laws/${encodeURIComponent(law.id)}`, {
      method: "PUT",
      body: {
        ...law,
        researchSummary: "",
        researchContent: research.researchContent,
        researchSources: research.sources,
        contentStatus: research.contentStatus,
        content: research.researchContent,
      },
    });

    await loadLaws();
    selectedLaw.value = laws.value.find((item) => item.id === law.id) || normalizeLawRecord(savePayload);
    activeDetailTab.value = "research";
    showToast(`Đã lưu ${research.wordCount} từ vào nội dung nguồn cho ${law.code}.`);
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
  apiNotice.value = "";
  apiSearchResults.value = [];
  apiSelectedIndex.value = -1;

  try {
    const q = encodeURIComponent(apiSearchQuery.value.trim());
    const payload = await apiRequest(`/api/legal-documents?q=${q}&per_page=3`, { timeoutMs: 65000 });
    apiNotice.value = String(payload.warning || "").trim();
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
    const payload = await executeWorkflow("WF07", { apiDocId: selected.apiId }, 150000);
    const result = Array.isArray(payload)
      ? payload[0]?.json || payload[0]
      : payload?.data || payload;
    if (result?.status === "ALREADY_STORED") {
      await loadLaws();
      showToast(`Văn bản ${result.lawCode || selected.code} đã có trong kho.`);
      return;
    }
    if (result?.status !== "SUCCESS" || !result?.lawId) {
      throw new Error(result?.message || "Không lưu được văn bản đã thu thập.");
    }

    await loadLaws();
    const saved = laws.value.find((law) => law.id === result.lawId);
    showAddModal.value = false;
    showToast(`Đã lưu "${selected.code} — ${selected.title}" vào kho văn bản.`);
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
  docFileError.value = "";
  docFileSuccess.value = "";
}

function openCreateLawModal() {
  editingLawId.value = null;
  modalTab.value = "create";
  resetManualForm();
  showAddModal.value = true;
}

function openSearchLawModal() {
  editingLawId.value = null;
  modalTab.value = "search";
  apiError.value = "";
  apiNotice.value = "";
  apiSearchResults.value = [];
  apiSelectedIndex.value = -1;
  showAddModal.value = true;
}

async function handleDocFileUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  isReadingDocFile.value = true;
  docFileError.value = "";
  docFileSuccess.value = "";

  try {
    const text = await parseDocument(file);
    if (!text || !text.trim()) {
      throw new Error("File không chứa văn bản hoặc không thể trích xuất.");
    }
    manualForm.value.content = text;
    if (!manualForm.value.title) {
      const nameWithoutExt = file.name.slice(0, file.name.lastIndexOf(".")) || file.name;
      manualForm.value.title = nameWithoutExt.replace(/[-_]/g, " ").slice(0, 255);
    }
    const words = text.trim().split(/\s+/).length;
    docFileSuccess.value = `Đã nạp thành công ${words.toLocaleString()} từ từ file "${file.name}"`;
  } catch (err) {
    docFileError.value = err.message || "Không thể đọc file tài liệu.";
  } finally {
    isReadingDocFile.value = false;
    event.target.value = "";
  }
}

function openEditLaw(law) {
  editingLawId.value = law.id;
  modalTab.value = "create";
  docFileError.value = "";
  docFileSuccess.value = "";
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
  const payload = await apiRequest(
    isEditing ? `/api/laws/${encodeURIComponent(editingLawId.value)}` : "/api/laws",
    {
      method: isEditing ? "PUT" : "POST",
      body: normalizeLawRecord(law),
    },
  );
  const saved = normalizeLawRecord(payload);
  const index = laws.value.findIndex((item) => item.id === saved.id);
  if (index >= 0) laws.value.splice(index, 1, saved);
  else laws.value.unshift(saved);
  await loadLaws();
  return saved;
}

function deleteLaw(lawId) {
  const target = laws.value.find((law) => law.id === lawId);
  if (!target) return;
  confirmDeleteState.value = { open: true, law: target, loading: false };
}

async function confirmDeleteLaw() {
  const target = confirmDeleteState.value.law;
  if (!target) return;
  confirmDeleteState.value.loading = true;
  try {
    await apiRequest(`/api/laws/${encodeURIComponent(target.id)}`, { method: "DELETE" });
    if (selectedLaw.value?.id === target.id) selectedLaw.value = null;
    await loadLaws();
    showToast(`Đã xóa văn bản ${target.code} khỏi database.`);
  } catch (error) {
    showToast(`Không thể xóa văn bản: ${error.message}`);
  } finally {
    confirmDeleteState.value = { open: false, law: null, loading: false };
  }
}

function getLawSourceContent(law) {
  return String(law?.researchContent || law?.content || "").trim();
}

function getResearchWordCount(law) {
  const sourceText = getLawSourceContent(law);
  return sourceText ? sourceText.split(/\s+/).filter(Boolean).length : 0;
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

const CANONICAL_LAW_FIELDS = [
  "Công nghệ & Dữ liệu",
  "Bất động sản & Đất đai",
  "Lao động & Tiền lương",
  "Thương mại & Dịch vụ",
  "Thuế & Hóa đơn",
  "Doanh nghiệp & Đầu tư",
  "Dân sự",
  "Pháp luật Việt Nam",
];

const fieldOptions = computed(() => {
  const seen = new Set();
  const options = [];
  for (const field of CANONICAL_LAW_FIELDS) {
    if (!seen.has(field)) {
      seen.add(field);
      options.push(field);
    }
  }
  const extraFields = [
    ...new Set(
      laws.value
        .map((law) => String(law.field || "").trim())
        .filter((field) => field && !seen.has(field)),
    ),
  ].sort((a, b) => a.localeCompare(b, "vi"));
  return [...options, ...extraFields];
});

const hasActiveFilters = computed(
  () =>
    Boolean(query.value.trim()) ||
    impactFilter.value !== "all" ||
    fieldFilter.value !== "all",
);

function resetFilters() {
  query.value = "";
  impactFilter.value = "all";
  fieldFilter.value = "all";
}

const filteredLaws = computed(() => {
  return laws.value.filter((law) => {
    const matchImpact =
      impactFilter.value === "all" || getLawImpactLevel(law) === impactFilter.value;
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
  return {
    total,
    highRiskContractCount: Number(impactSummary.value?.highRiskContractCount) || 0,
    affectedContractCount: Number(impactSummary.value?.affectedContractCount) || 0,
  };
});

const legalPipeline = computed(() => {
  const sourceReady = (law) => {
    const contentLen = String(law.researchContent || law.content || '').trim().length;
    return String(law.researchContent || '').trim().length >= 300
      || (['TAVILY_EXTRACTED', 'EXTRACTED_EXCERPTS'].includes(law.contentStatus) && contentLen >= 100)
      || (law.source === 'Nhập thủ công' && contentLen >= 100);
  };
  return {
    collected: laws.value.filter(sourceReady).length,
    summarized: laws.value.filter((law) => law.summaryStatus === 'SUMMARIZED').length,
    scanned: laws.value.filter((law) => Boolean(law.impactScannedAt)).length,
    nextSummary: laws.value.find((law) => sourceReady(law) && law.summaryStatus !== 'SUMMARIZED') || null,
  };
});

function runNextLegalStep(step) {
  if (step === 'collect') {
    openSearchLawModal();
    return;
  }
  if (step === 'summarize') {
    if (legalPipeline.value.nextSummary) runWf08Summary(legalPipeline.value.nextSummary);
    else showToast('Chưa có văn bản đủ nội dung nguồn để chạy WF08. Hãy thu thập nội dung bằng WF07 trước.');
    return;
  }
  runFullImpactScan();
}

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

function getLawImpactLevel(law) {
  if (law?.impactScannedAt) {
    if (law.highRiskContractCount > 0) return "high";
    if (law.affectedContractCount > 0) return "medium";
    return "low";
  }
  const stored = String(law?.impactLevel || "").toLowerCase();
  if (["high", "medium", "low"].includes(stored)) return stored;
  return "unassessed";
}

const visibleLawImpactResults = computed(() => {
  if (impactResultFilter.value === "all") return lawImpactResults.value;
  return lawImpactResults.value.filter((item) =>
    item.riskLevel === "HIGH" || item.riskLevel === "MEDIUM",
  );
});

function getImpactResultTone(riskLevel) {
  return getImpactBadge(String(riskLevel || "").toLowerCase()).tone;
}

function getImpactResultLabel(riskLevel) {
  return getImpactBadge(String(riskLevel || "").toLowerCase()).label;
}

function getContractForImpact(impact) {
  return props.contracts.find((contract) => contract.id === impact.contractId);
}

function getContractStageLabel(stage) {
  const labels = {
    draft: "Bản nháp",
    signed: "Đã ký",
    in_progress: "Đang thực hiện",
  };
  return labels[stage] || stage || "Chưa xác định";
}

function getImpactReviewStatus(status) {
  const labels = {
    PENDING_REVIEW: "Chờ pháp chế rà soát",
    ADDENDUM_DRAFTED: "Đã có dự thảo phụ lục",
    RESOLVED: "Đã xử lý",
  };
  return labels[status] || status || "Chưa xác định trạng thái";
}

function formatScanDateTime(value) {
  if (!value) return "Chưa có thời điểm";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Chưa có thời điểm"
    : date.toLocaleString("vi-VN");
}

function openLawDetails(law, tab = "research") {
  wf08Error.value = "";
  wf07ResearchError.value = "";
  lawImpactsError.value = "";
  lawImpactResults.value = [];
  lawImpactScan.value = null;
  selectedLaw.value = law;
  activeDetailTab.value = tab;
  if (tab === "impact") loadLawImpactResults(law.id);
}

async function runSingleLawImpactScan(law) {
  if (isScanning.value) return;
  isScanning.value = true;
  lawImpactsError.value = "";
  try {
    const payload = await executeWorkflow("WF09", { lawId: law.id, triggerMode: "MANUAL_SCAN" }, 120000);
    const result = Array.isArray(payload)
      ? payload[0]?.json || payload[0]
      : payload?.data || payload;
    if (result?.status !== "SUCCESS") {
      throw new Error(result?.message || "Không hoàn tất quét tác động.");
    }
    await Promise.all([loadLawImpactResults(law.id), loadLaws()]);
    const refreshedLaw = laws.value.find((item) => item.id === law.id);
    if (refreshedLaw) selectedLaw.value = refreshedLaw;
    showToast(`Đã lưu kết quả đánh giá tác động cho ${law.code}.`);
  } catch (error) {
    lawImpactsError.value = `Không quét được tác động: ${error.message}`;
  } finally {
    isScanning.value = false;
  }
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

  isSavingLaw.value = true;
  const isEditing = Boolean(editingLawId.value);
  const existingLaw = laws.value.find((law) => law.id === editingLawId.value);
  const contentValue = manualForm.value.content || "";
  const existingResearch = existingLaw?.researchContent || "";
  const existingRawContent = existingLaw?.content || "";
  const preserveResearch =
    isEditing && existingResearch && existingResearch !== existingRawContent;
  const normalized = normalizeLawRecord({
    ...existingLaw,
    id: editingLawId.value || undefined,
    code: manualForm.value.code.trim(),
    title: manualForm.value.title.trim(),
    issuer: manualForm.value.issuer || "Chính phủ",
    issueDate: manualForm.value.issueDate || null,
    effectiveDate: manualForm.value.effectiveDate || null,
    field: manualForm.value.field || "Thương mại & Dịch vụ",
    sourceUrl: manualForm.value.sourceUrl || null,
    status: manualForm.value.status || "Còn hiệu lực",
    summary: manualForm.value.summary || "",
    impactLevel: manualForm.value.impactLevel || "unassessed",
    actionRequired: manualForm.value.actionRequired || "",
    content: contentValue,
    researchContent: preserveResearch ? existingResearch : contentValue,
    researchSources: isEditing && Array.isArray(existingLaw?.researchSources)
      ? existingLaw.researchSources
      : [],
    source: isEditing ? (existingLaw?.source || "Nhập thủ công") : "Nhập thủ công / Tải file",
  });

  try {
    const saved = await saveLawRecord(normalized);
    showAddModal.value = false;
    const message = editingLawId.value
      ? `Đã cập nhật văn bản ${saved.code}!`
      : `Đã tạo và lưu văn bản ${saved.code} vào hệ thống!`;
    showToast(message);
    resetManualForm();
  } catch (error) {
    showToast(`Không lưu được văn bản: ${error.message}`);
  } finally {
    isSavingLaw.value = false;
  }
}


// WF08: Sao chép tóm tắt cho Ban Giám đốc
function copyExecutiveSummary(law) {
  const text = `[BÁO CÁO PHÁP CHẾ]\n\nVăn bản: ${law.title} (Số: ${law.code})\nCơ quan ban hành: ${law.issuer} · Hiệu lực từ: ${law.effectiveDate}\nLĩnh vực: ${law.field} · Mức độ tác động: ${getImpactBadge(getLawImpactLevel(law)).label}\n\nTÓM TẮT TRỌNG TÂM:\n${law.summary}\n\nĐIỂM ĐÁNG CHÚ Ý & CĂN CỨ NGUỒN:\n${law.keyChanges.map((k, i) => `${i + 1}. ${k.clause}: ${k.change} (Lưu ý: ${k.note})${k.citation ? `\n   Căn cứ: “${k.citation}”` : ""}`).join("\n")}\n\nĐÁNH GIÁ TÁC ĐỘNG HỆ THỐNG HỢP ĐỒNG:\n${law.impactAssessment}\n\nKHUYẾN NGHỊ HÀNH ĐỘNG:\n${law.actionRequired}`;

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
     const payload = await executeWorkflow("WF09", { lawId: law.id, triggerMode: "MANUAL_SCAN_ALL" }, 120000);
     const result = Array.isArray(payload) ? (payload[0]?.json || payload[0]) : (payload?.data || payload);
     if (result?.status !== "SUCCESS") {
       throw new Error(result?.message || `Không thể quét tác động cho ${law.code}.`);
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
     `Đã hoàn tất rà soát và lưu kết quả tác động cho ${reports.length} văn bản.`,
   );
 } catch (error) {
   showToast(`Chưa hoàn tất rà soát tác động: ${error.message}`);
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
            <span>Thu thập văn bản</span>
            <span class="workflow-divider">·</span>
            <span>Tóm tắt AI</span>
            <span class="workflow-divider">·</span>
            <span>Đánh giá tác động</span>
          </p>
        </div>
      </div>
      <div v-if="canEditLegal" class="scope-actions">
        <button class="button secondary" :disabled="isScanning" @click="runFullImpactScan">
          <RefreshCw :size="15" :class="{ 'spin-icon': isScanning }" />
          {{ isScanning ? "Đang quét…" : "Quét tác động" }}
        </button>
        <button class="button secondary" @click="openSearchLawModal">
          <Search :size="15" />
          Thu thập từ API
        </button>
        <button class="button primary" @click="openCreateLawModal">
          <PlusCircle :size="16" />
          Tạo văn bản mới
        </button>
      </div>
    </section>

    <section class="legal-flow-panel panel" aria-label="Tiến độ Radar Pháp luật WF07 đến WF09">
      <div class="legal-flow-heading">
        <div>
          <span class="eyebrow">LUỒNG 3 · RADAR PHÁP LUẬT</span>
          <h3>Thu thập → Tóm tắt → Quét tác động</h3>
          <p class="muted">Theo dõi tiến độ từng văn bản; nội dung nguồn được trích xuất qua WF07 trước khi WF08 phân tích.</p>
        </div>
      </div>
      <div class="legal-flow-steps">
        <article class="legal-flow-step">
          <div class="legal-flow-step-top"><span class="legal-flow-code">WF07</span><span class="legal-flow-count">{{ legalPipeline.collected }}/{{ stats.total }} có nội dung nguồn</span></div>
          <b>Thu thập văn bản</b>
          <button class="button secondary" :disabled="!canEditLegal || isApiSearching || isApiIngesting" @click="runNextLegalStep('collect')">{{ isApiSearching || isApiIngesting ? 'Đang thu thập…' : 'Tìm văn bản mới' }}</button>
        </article>
        <article class="legal-flow-step">
          <div class="legal-flow-step-top"><span class="legal-flow-code">WF08</span><span class="legal-flow-count">{{ legalPipeline.summarized }}/{{ stats.total }} đã tóm tắt</span></div>
          <b>Tóm tắt có dẫn chứng</b>
          <button class="button secondary" :disabled="!canEditLegal || isWf08Running || !legalPipeline.nextSummary" @click="runNextLegalStep('summarize')">{{ isWf08Running ? 'Đang tóm tắt…' : legalPipeline.nextSummary ? 'Tóm tắt ' + legalPipeline.nextSummary.code : 'Chưa có văn bản chờ' }}</button>
        </article>
        <article class="legal-flow-step">
          <div class="legal-flow-step-top"><span class="legal-flow-code">WF09</span><span class="legal-flow-count">{{ legalPipeline.scanned }}/{{ stats.total }} đã quét</span></div>
          <b>Quét tác động hợp đồng</b>
          <button class="button secondary" :disabled="!canEditLegal || isScanning || !stats.total" @click="runNextLegalStep('impact')">{{ isScanning ? 'Đang quét…' : 'Quét các văn bản' }}</button>
        </article>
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
            <small>{{ scanResults.wf12Dispatched ? "Đã tạo cảnh báo tự động" : "Đã cập nhật dữ liệu" }}</small>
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
          <span>HỢP ĐỒNG RỦI RO CAO</span>
          <strong style="color: #bd7270">{{ isLoadingImpactSummary ? "…" : stats.highRiskContractCount }}</strong>
        </div>
        <ShieldAlert :size="20" />
      </article>

      <article>
        <div>
          <span>HỢP ĐỒNG ẢNH HƯỞNG</span>
          <strong style="color: #b08630">{{ isLoadingImpactSummary ? "…" : stats.affectedContractCount }}</strong>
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
    <div v-if="impactSummaryError" class="api-error" role="alert">
      {{ impactSummaryError }}
      <button class="text-button" @click="loadImpactSummary">Thử tải lại</button>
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
            title="Làm mới danh sách văn bản"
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
          <option value="unassessed">Chưa đánh giá</option>
        </select>

        <select v-model="fieldFilter" aria-label="Lọc lĩnh vực">
          <option value="all">Mọi lĩnh vực</option>
          <option v-for="field in fieldOptions" :key="field" :value="field">
            {{ field }}
          </option>
        </select>

        <button
          v-if="hasActiveFilters"
          class="button secondary"
          type="button"
          @click="resetFilters"
        >
          <X :size="14" />
          Xóa bộ lọc
        </button>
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
                <small v-if="law.effectiveDate">Hiệu lực {{ formatLawDate(law.effectiveDate) }}</small>
                <small v-else>{{ law.status || 'Ngày hiệu lực: Chưa cập nhật' }}</small>
              </td>
              <td data-label="Lĩnh vực">
                <span class="badge neutral">{{ law.field }}</span>
              </td>
              <td data-label="Tác động">
                <span :class="['badge', getImpactBadge(getLawImpactLevel(law)).tone]">
                  {{ getImpactBadge(getLawImpactLevel(law)).label }}
                </span>
                <div class="legal-row-progress" aria-label="Tiến độ WF07 đến WF09">
                  <span :class="{ done: String(law.researchContent || '').trim().length >= 300 || (['TAVILY_EXTRACTED', 'EXTRACTED_EXCERPTS'].includes(law.contentStatus) && String(law.researchContent || '').trim().length >= 100) || (law.source === 'Nhập thủ công' && String(law.researchContent || law.content || '').trim().length >= 100) }">WF07</span>
                  <span :class="{ done: law.summaryStatus === 'SUMMARIZED' }">WF08</span>
                  <span :class="{ done: Boolean(law.impactScannedAt) }">WF09</span>
                </div>
              </td>
              <td data-label="Hợp đồng">
                <div v-if="law.impactScannedAt && law.affectedContractCount">
                  <span class="badge warning">
                    {{ law.affectedContractCount }} hợp đồng
                  </span>
                </div>
                <span v-else-if="law.impactScannedAt" class="muted" style="font-size: 10px">
                  Không phát hiện
                </span>
                <span v-else class="muted" style="font-size: 10px">Chưa quét</span>
              </td>
              <td data-label="Thao tác">
                <div class="row-actions" style="display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end;">
                  <button
                    class="button secondary"
                    style="min-height: 32px; padding: 4px 10px; font-size: 10px"
                    @click="
                      openLawDetails(law);
                    "
                  >
                    Chi tiết <ArrowUpRight :size="14" />
                  </button>
                  <button
                    v-if="canEditLegal"
                    class="button secondary"
                    style="min-height: 32px; padding: 4px 8px; font-size: 10px"
                    @click="openEditLaw(law)"
                  >
                    Sửa
                  </button>
                  <button
                    v-if="canEditLegal"
                    class="button secondary"
                    style="min-height: 32px; padding: 4px 8px; font-size: 10px; color: #b42318"
                    @click.stop="deleteLaw(law.id)"
                  >
                    <Trash2 :size="12" /> Xóa
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        <p v-if="isLoadingLaws" class="empty" role="status">
          Đang tải danh sách văn bản pháp luật…
        </p>
        <div v-else-if="!lawsError && !filteredLaws.length" class="empty-laws-state">
          <BookOpen :size="32" style="margin: 0 auto 8px; opacity: 0.5; display: block;" />
          <p v-if="!laws.length">
            Chưa có văn bản quy phạm pháp luật nào trong cơ sở dữ liệu.
          </p>
          <p v-else>
            Không tìm thấy văn bản phù hợp với bộ lọc hiện tại.
          </p>
          <div v-if="laws.length && hasActiveFilters" style="display: flex; gap: 10px; margin-top: 14px; justify-content: center;">
            <button class="button secondary small" type="button" @click="resetFilters">
              <X :size="14" />
              Xóa bộ lọc
            </button>
          </div>
          <div v-else-if="!laws.length && canEditLegal" style="display: flex; gap: 10px; margin-top: 14px; justify-content: center;">
            <button class="button primary small" @click="openCreateLawModal">
              <PlusCircle :size="14" />
              Tạo văn bản mới
            </button>
            <button class="button secondary small" @click="openSearchLawModal">
              <Search :size="14" />
              Thu thập từ API
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- Modal Chi tiết văn bản, Tóm tắt (WF08) & Tác động (WF09) -->
    <Teleport to="body">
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
            >{{ selectedLaw.effectiveDate ? `Ngày hiệu lực: ${formatLawDate(selectedLaw.effectiveDate)}` : 'Ngày hiệu lực: Chưa cập nhật' }}</span
          >
          <span class="badge neutral">Lĩnh vực: {{ selectedLaw.field }}</span>
          <span
            :class="['badge', getImpactBadge(getLawImpactLevel(selectedLaw)).tone]"
          >
            {{ getImpactBadge(getLawImpactLevel(selectedLaw)).label }}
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
            @click="activeDetailTab = 'impact'; loadLawImpactResults(selectedLaw.id)"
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
            <span class="badge" :class="getLawSourceContent(selectedLaw) ? 'success' : 'neutral'">
              {{
                getLawSourceContent(selectedLaw)
                  ? `${getResearchWordCount(selectedLaw).toLocaleString("vi-VN")} từ`
                  : "Chưa có nội dung"
              }}
            </span>
            <button
              v-if="canEditLegal"
              class="button secondary research-refresh-button"
              :disabled="isWf07ResearchRunning"
              @click="refreshWf07Research(selectedLaw)"
            >
              <RefreshCw :size="14" :class="{ 'spin-icon': isWf07ResearchRunning }" />
              {{ isWf07ResearchRunning ? "Đang trích xuất…" : "Lấy nội dung nguồn" }}
            </button>
            <p v-if="wf07ResearchError" class="wf07-error" role="alert">{{ wf07ResearchError }}</p>
            <p class="research-disclaimer">
              {{
                !selectedLaw.researchContent && selectedLaw.content
                  ? "Đang hiển thị nội dung văn bản đã lưu trong hệ thống. Có thể bấm \"Lấy nội dung nguồn\" để đối chiếu thêm từ cổng pháp luật chính thức."
                  : "Nội dung trích xuất, không đảm bảo là toàn văn."
              }}
            </p>
            <ul v-if="selectedLaw.researchSources.length" class="research-source-list">
              <li v-for="source in selectedLaw.researchSources" :key="source.url">
                <a :href="source.url" target="_blank" rel="noopener noreferrer">
                  {{ source.title || source.url }}
                  <ExternalLink :size="12" />
                </a>
              </li>
            </ul>
            <details v-if="getLawSourceContent(selectedLaw)" class="research-excerpts">
              <summary>Xem nội dung đã lưu</summary>
              <pre>{{ getLawSourceContent(selectedLaw) }}</pre>
            </details>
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
              v-if="canEditLegal"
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
          <div class="impact-results-heading">
            <div class="section-title" style="color: #bd7270">
              <AlertTriangle :size="17" />
              <b>Kết quả đánh giá tác động</b>
            </div>
            <div class="impact-result-actions">
              <button
                class="button secondary"
                :disabled="isLoadingLawImpacts || isScanning"
                @click="loadLawImpactResults(selectedLaw.id)"
              >
                <RefreshCw :size="14" :class="{ 'spin-icon': isLoadingLawImpacts }" />
                Tải kết quả
              </button>
              <button
                v-if="canEditLegal"
                class="button primary"
                :disabled="isScanning"
                @click="runSingleLawImpactScan(selectedLaw)"
              >
                <RefreshCw :size="14" :class="{ 'spin-icon': isScanning }" />
                {{ isScanning ? "Đang quét…" : "Quét lại văn bản này" }}
              </button>
            </div>
          </div>
          <p class="muted impact-screening-note">
            Kết quả sàng lọc tự động chỉ mang tính tham khảo, cần chuyên viên pháp chế xác minh trước khi xử lý.
          </p>
          <p v-if="lawImpactsError" class="wf08-error" role="alert">
            {{ lawImpactsError }}
            <button class="text-button" @click="loadLawImpactResults(selectedLaw.id)">Thử lại</button>
          </p>
          <div v-else-if="isLoadingLawImpacts" class="empty" role="status">
            Đang tải kết quả đánh giá tác động…
          </div>
          <div v-else-if="!lawImpactScan" class="empty impact-empty">
            Chưa có kết quả đánh giá tác động cho văn bản này. Bấm "Quét lại văn bản này" để đối chiếu với các hợp đồng của bạn.
          </div>
          <div v-else>
            <div class="impact-scan-meta">
              <span>Quét gần nhất: <b>{{ formatScanDateTime(lawImpactScan.scannedAt) }}</b></span>
              <span>{{ lawImpactScan.totalContractsScanned }} hợp đồng được quét</span>
              <span>{{ lawImpactScan.affectedContractsCount }} hợp đồng rủi ro vừa/cao</span>
            </div>
            <div class="impact-result-filters">
              <button
                :class="{ selected: impactResultFilter === 'affected' }"
                @click="impactResultFilter = 'affected'"
              >
                Bị ảnh hưởng ({{ lawImpactScan.affectedContractsCount }})
              </button>
              <button
                :class="{ selected: impactResultFilter === 'all' }"
                @click="impactResultFilter = 'all'"
              >
                Tất cả kết quả ({{ lawImpactResults.length }})
              </button>
              <span class="impact-risk-counts">
                Cao {{ lawImpactScan.highRiskCount }} · Vừa {{ lawImpactScan.mediumRiskCount }}
              </span>
            </div>
            <div v-if="visibleLawImpactResults.length" class="contract-chips">
              <div
                v-for="impact in visibleLawImpactResults"
                :key="impact.contractId"
                class="affected-card impact-result-card"
              >
                <div class="impact-result-content">
                  <div class="impact-result-title">
                    <b>{{ impact.contractTitle || impact.contractId }}</b>
                    <span :class="['badge', getImpactResultTone(impact.riskLevel)]">
                      {{ getImpactResultLabel(impact.riskLevel) }}
                    </span>
                    <span class="badge neutral">{{ getImpactReviewStatus(impact.status) }}</span>
                  </div>
                  <small>{{ [impact.partner, impact.contractType, getContractStageLabel(impact.stage)].filter(Boolean).join(" · ") }}</small>
                  <div v-if="impact.matchedClause" class="impact-result-detail">
                    <b>Điều khoản liên quan:</b> {{ impact.matchedClause }}
                  </div>
                  <div class="impact-result-detail">
                    <b>Đánh giá:</b> {{ impact.impactAssessment || "Chưa có nhận định." }}
                  </div>
                  <div v-if="impact.actionRequired" class="impact-result-detail">
                    <b>Đề xuất xử lý:</b> {{ impact.actionRequired }}
                  </div>
                  <details v-if="impact.addendumSample" class="impact-addendum">
                    <summary>Xem gợi ý nội dung phụ lục</summary>
                    <p>{{ impact.addendumSample }}</p>
                  </details>
                  <small class="impact-scanned-at">Quét lúc {{ formatScanDateTime(impact.scannedAt) }}</small>
                </div>
                <button
                  v-if="getContractForImpact(impact)"
                  class="button secondary"
                  style="min-height: 28px; padding: 2px 8px; font-size: 9px; flex-shrink: 0"
                  @click="handleOpenContract(getContractForImpact(impact))"
                >
                  Mở <ExternalLink :size="12" />
                </button>
              </div>
            </div>
            <p v-else class="empty impact-empty">
              {{ impactResultFilter === "all"
                ? "Lần quét này chưa lưu kết quả hợp đồng nào."
                : "Đã quét nhưng chưa phát hiện hợp đồng có rủi ro vừa hoặc cao. Xem tất cả kết quả để kiểm tra các hợp đồng rủi ro thấp." }}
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
    </Teleport>

    <!-- Modal Thu thập văn bản mới (WF07) — Tìm kiếm từ API dulieuphapluat.vn HOẶC Tạo văn bản mới -->
    <Teleport to="body">
      <div
        v-if="showAddModal"
        class="modal-backdrop"
        @click.self="showAddModal = false; resetManualForm()"
      >
      <div class="modal law-editor-modal">
        <div class="section-head">
          <div>
            <span class="eyebrow" style="color: #10b981">
              {{ editingLawId ? "CHỈNH SỬA VĂN BẢN" : "QUẢN LÝ VĂN BẢN PHÁP LUẬT" }}
            </span>
            <h2>
              {{ editingLawId ? "Chỉnh sửa văn bản pháp luật" : (modalTab === 'create' ? "Tạo & Nhập văn bản pháp luật mới" : "Tìm kiếm & Thu thập từ API pháp luật") }}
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

        <div v-if="!editingLawId" class="tabs modal-tabs">
          <button
            :class="{ selected: modalTab === 'create' }"
            @click="modalTab = 'create'"
          >
            <PlusCircle :size="13" /> Tạo văn bản mới
          </button>
          <button
            :class="{ selected: modalTab === 'search' }"
            @click="modalTab = 'search'"
          >
            <Search :size="13" /> Thu thập từ Web API (dulieuphapluat.vn)
          </button>
        </div>

        <!-- Chế độ Tạo mới hoặc Chỉnh sửa văn bản thủ công / file -->
        <div v-if="editingLawId || modalTab === 'create'">
          <div class="edit-form-intro">
            <div class="edit-form-icon">
              <FilePlus v-if="!editingLawId" :size="20" />
              <FileText v-else :size="20" />
            </div>
            <div>
              <b>{{ editingLawId ? "Thông tin văn bản đã thu thập" : "Nhập thông tin văn bản pháp luật mới" }}</b>
              <p>
                {{ editingLawId
                  ? "Chỉnh sửa thông tin hoặc nội dung văn bản để làm mới phần tóm tắt AI và đánh giá tác động."
                  : "Nhập thông tin văn bản quy phạm pháp luật, nghị định, thông tư hoặc quy định nội bộ. Bạn có thể tự soạn thảo hoặc nạp nhanh file TXT, DOCX, PDF." }}
              </p>
            </div>
          </div>

          <!-- Nạp nhanh từ file tài liệu (PDF, DOCX, TXT) -->
          <div class="file-upload-card">
            <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;">
              <div>
                <b style="font-size: 12.5px; color: var(--color-text-main); display: flex; align-items: center; gap: 6px;">
                  <UploadCloud :size="16" style="color: #10b981;" />
                  Tải nội dung từ tệp tin (Tùy chọn)
                </b>
                <p style="font-size: 11px; color: var(--color-text-muted); margin: 3px 0 0;">
                  Hỗ trợ định dạng <b>PDF, DOCX, TXT</b> (tối đa 10 MiB). Văn bản sẽ được trích xuất thẳng vào ô nội dung chi tiết.
                </p>
              </div>
              <label class="button secondary" style="cursor: pointer; margin: 0; display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; padding: 6px 12px;">
                <FileUp :size="14" />
                <span>{{ isReadingDocFile ? 'Đang trích xuất văn bản…' : 'Chọn file tài liệu' }}</span>
                <input
                  type="file"
                  accept=".txt,.docx,.pdf"
                  style="display: none"
                  :disabled="isReadingDocFile"
                  @change="handleDocFileUpload"
                />
              </label>
            </div>
            <div v-if="docFileSuccess" style="margin-top: 8px; font-size: 11.5px; color: #10b981; display: flex; align-items: center; gap: 6px;">
              <CheckCircle2 :size="14" />
              <span>{{ docFileSuccess }}</span>
            </div>
            <div v-if="docFileError" style="margin-top: 8px; font-size: 11.5px; color: #ef4444; display: flex; align-items: center; gap: 6px;">
              <AlertTriangle :size="14" />
              <span>{{ docFileError }}</span>
            </div>
          </div>

          <div class="edit-form-section">
            <h3>Thông tin cơ bản</h3>
            <div class="form-grid">
              <label>
                <span>Số hiệu văn bản *</span>
                <input
                  v-model="manualForm.code"
                  placeholder="Ví dụ: 105/2026/NĐ-CP, 45/2019/QH14..."
                  required
                />
              </label>
              <label>
                <span>Cơ quan ban hành</span>
                <input
                  v-model="manualForm.issuer"
                  placeholder="Ví dụ: Chính phủ, Quốc hội, Bộ Tư pháp..."
                />
              </label>

              <label style="grid-column: 1 / -1;">
                <span>Tên / Trích yếu văn bản *</span>
                <input
                  v-model="manualForm.title"
                  placeholder="Ví dụ: Nghị định quy định chi tiết thi hành một số điều của Bộ luật Lao động..."
                  required
                />
              </label>

              <label>
                <span>Lĩnh vực pháp lý</span>
                <input
                  v-model="manualForm.field"
                  placeholder="Ví dụ: Lao động, Thương mại, Dân sự, Thuế..."
                />
              </label>

              <label>
                <span>Trạng thái hiệu lực</span>
                <select v-model="manualForm.status">
                  <option value="Còn hiệu lực">Còn hiệu lực</option>
                  <option value="Hết hiệu lực">Hết hiệu lực</option>
                  <option value="Đã sửa đổi">Đã sửa đổi</option>
                  <option value="Chưa xác định">Chưa xác định</option>
                </select>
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
                <span>Mức độ tác động sơ bộ</span>
                <select v-model="manualForm.impactLevel">
                  <option value="unassessed">Chưa đánh giá</option>
                  <option value="low">Thấp</option>
                  <option value="medium">Trung bình</option>
                  <option value="high">Cao</option>
                </select>
              </label>

              <label>
                <span>Liên kết nguồn văn bản</span>
                <input v-model="manualForm.sourceUrl" type="url" placeholder="https://vanban.chinhphu.vn/..." />
              </label>
            </div>
          </div>

          <div class="edit-form-section">
            <h3>Nội dung văn bản</h3>
            <label style="margin-bottom: 12px;">
              <span>Tóm tắt sơ bộ (có thể để trống để AI tự tóm tắt sau)</span>
              <textarea
                v-model="manualForm.summary"
                rows="3"
                placeholder="Tóm tắt ngắn gọn các điểm chính của văn bản hoặc để trống để AI tạo..."
              />
            </label>
            <label>
              <span>Nội dung chi tiết / Toàn văn các điều khoản *</span>
              <textarea
                v-model="manualForm.content"
                rows="10"
                placeholder="Dán toàn văn các điều khoản pháp luật vào đây, hoặc dùng nút 'Tải nội dung từ tệp tin' ở trên để nạp tự động từ file PDF/DOCX/TXT..."
              />
            </label>
          </div>

          <div class="form-actions">
            <button class="button secondary" @click="showAddModal = false; resetManualForm()">
              Hủy
            </button>
            <button class="button primary" :disabled="isSavingLaw" @click="handleManualAdd">
              <RefreshCw v-if="isSavingLaw" :size="15" class="spin-icon" />
              <CheckCircle2 v-else :size="15" />
              {{ isSavingLaw ? "Đang lưu…" : (editingLawId ? "Lưu thay đổi" : "Lưu văn bản vào kho") }}
            </button>
          </div>
        </div>

        <!-- Chế độ 2: Tìm kiếm trực tiếp từ API dulieuphapluat.vn -->
        <div v-else-if="modalTab === 'search'">
          <p class="muted" style="font-size: 11px; margin-bottom: 14px">
            Nhập từ khóa để tìm kiếm văn bản quy phạm pháp luật trực tuyến và chọn văn bản cần lưu vào kho theo dõi của bạn.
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

          <p
            v-if="apiNotice"
            style="
              color: #b45309;
              background: rgba(245, 158, 11, 0.12);
              border: 1px solid rgba(245, 158, 11, 0.3);
              border-radius: 8px;
              padding: 8px 10px;
              font-size: 11px;
              margin: 8px 0 0;
              line-height: 1.45;
            "
          >
            {{ apiNotice }}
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
                  apiSelectedIndex === idx ? 'rgba(59, 130, 246, 0.14)' : 'var(--color-surface)',
                border:
                  apiSelectedIndex === idx
                    ? '2px solid #3b82f6'
                    : '1px solid var(--color-border)',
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
                  <b style="font-size: 11px; color: var(--color-text-main)">{{
                    doc.code
                  }}</b>
                  <span
                    v-if="doc.isStored"
                    style="
                      margin-left: 6px;
                      padding: 2px 6px;
                      border-radius: 999px;
                      background: rgba(16, 185, 129, 0.15);
                      color: #10b981;
                      font-size: 9px;
                    "
                    >Đã có trong kho</span
                  >
                  <span
                    style="
                      font-size: 10px;
                      color: var(--color-text-muted);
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
                  : "Thu thập & Lưu vào kho"
              }}
            </button>
          </div>
        </div>
      </div>
    </div>
    </Teleport>

    <ConfirmModal
      :open="confirmDeleteState.open"
      title="Xóa văn bản pháp luật?"
      :message="confirmDeleteState.law ? `Bạn có chắc muốn xóa văn bản ${confirmDeleteState.law.code} — ${confirmDeleteState.law.title}?` : ''"
      confirm-text="Xóa văn bản"
      :loading="confirmDeleteState.loading"
      @cancel="confirmDeleteState.open = false"
      @confirm="confirmDeleteLaw"
    />

    <!-- Toast thông báo cục bộ -->
    <transition name="fade">
      <div v-if="toastMessage" class="toast" role="status">
        {{ toastMessage }}
      </div>
    </transition>
  </div>
</template>

<style scoped>
.empty-laws-state {
  text-align: center;
  padding: 36px 20px;
  color: var(--color-text-muted);
  font-size: 12px;
}
.empty-laws-state p {
  margin: 6px 0 0;
  max-width: 420px;
  margin-left: auto;
  margin-right: auto;
}
.file-upload-card {
  margin: 10px 0 16px;
  padding: 14px 16px;
  border-radius: 10px;
  border: 1px dashed rgba(16, 185, 129, 0.4);
  background: rgba(16, 185, 129, 0.05);
}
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
  border: 1px solid rgba(239, 68, 68, 0.3);
  border-radius: 8px;
  background: rgba(239, 68, 68, 0.12);
  color: #f87171;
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
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  color: var(--color-text-main);
}
.edit-form-icon {
  display: grid;
  width: 38px;
  height: 38px;
  flex: 0 0 38px;
  place-items: center;
  border-radius: 9px;
  background: rgba(16, 185, 129, 0.15);
  color: #34d399;
}
.edit-form-intro b {
  font-size: 13px;
}
.edit-form-intro p {
  margin: 4px 0 0;
  color: var(--color-text-muted);
  font-size: 11px;
  line-height: 1.6;
}
.edit-form-section {
  margin: 12px 0;
  padding: 16px;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--color-surface);
}
.edit-form-section h3 {
  margin: 0 0 14px;
  color: var(--color-text-main);
  font-size: 12px;
}
.edit-form-section label {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
  color: var(--color-text-muted);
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
  background: var(--color-input-bg);
  color: var(--color-text-main);
  border: 1px solid var(--color-border);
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
  border-color: #34d399;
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
  border-top: 1px solid var(--color-border);
  background: var(--color-surface-solid);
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
  background: var(--color-surface);
  border: 1px solid var(--color-border);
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
  border-bottom: 1px solid var(--color-border);
}
.modal-tabs {
  margin: 0 0 16px 0;
}
.legal-section {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 9px;
  padding: 16px;
  margin-bottom: 16px;
}
.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #34d399;
  margin-bottom: 8px;
}
.summary-text {
  font-size: 11px;
  line-height: 1.8;
  color: var(--color-text-muted);
}
.wf07-research-panel {
  margin-bottom: 16px;
  padding: 14px;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
}
.research-disclaimer,
.research-source-list,
.research-excerpts {
  font-size: 10px;
  line-height: 1.65;
  color: var(--color-text-muted);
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
  color: #34d399;
  overflow-wrap: anywhere;
}
.research-excerpts summary {
  cursor: pointer;
  color: #34d399;
}
.research-excerpts pre {
  max-height: 320px;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--color-text-main);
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
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  padding: 10px 12px;
  border-radius: 6px;
  font-size: 11px;
}
.change-clause {
  background: rgba(59, 130, 246, 0.15);
  color: #93c5fd;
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
  color: var(--color-text-main);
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
  background: var(--color-surface);
  border: 1px solid var(--color-border);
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
  background: rgba(239, 68, 68, 0.1);
  border: 1px solid rgba(239, 68, 68, 0.3);
  color: #f87171;
}
.diff-col.new {
  background: rgba(16, 185, 129, 0.1);
  border: 1px solid rgba(16, 185, 129, 0.3);
  color: #34d399;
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
  color: var(--color-text-muted);
}
.impact-box {
  background: var(--color-surface);
  border-color: var(--color-border);
}
.impact-results-heading,
.impact-result-actions,
.impact-result-filters,
.impact-result-title,
.impact-scan-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.impact-results-heading {
  justify-content: space-between;
}
.impact-result-actions .button {
  min-height: 32px;
  padding: 5px 10px;
  font-size: 10px;
}
.impact-screening-note {
  margin: 8px 0 12px;
  font-size: 10px;
}
.impact-scan-meta {
  margin: 10px 0;
  color: #68778a;
  font-size: 10px;
}
.impact-scan-meta span {
  padding: 5px 8px;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  background: var(--color-surface);
}
.impact-result-filters {
  margin: 12px 0 8px;
}
.impact-result-filters button {
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: 7px;
  background: var(--color-surface);
  color: var(--color-text-main);
  cursor: pointer;
  font-size: 10px;
}
.impact-result-filters button.selected {
  border-color: #16836e;
  background: #eaf6f3;
  color: #126d5c;
}
.impact-risk-counts {
  margin-left: auto;
  color: #68778a;
  font-size: 10px;
}
.impact-result-card {
  align-items: flex-start;
}
.impact-result-content {
  display: grid;
  min-width: 0;
  gap: 6px;
}
.impact-result-title {
  color: var(--color-text-main);
  font-size: 11px;
}
.impact-result-detail {
  color: #49586d;
  font-size: 10px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.impact-addendum {
  color: #49586d;
  font-size: 10px;
}
.impact-addendum summary {
  cursor: pointer;
  color: #16836e;
  font-weight: 600;
}
.impact-addendum p {
  margin: 6px 0 0;
  white-space: pre-wrap;
}
.impact-scanned-at {
  color: #8393a7;
  font-size: 9px;
}
.impact-empty {
  margin: 10px 0;
  padding: 14px;
}
.action-recommendation {
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.3);
  border-left: 3px solid #d98a2c;
  padding: 9px 12px;
  font-size: 11px;
  color: #fbbf24;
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
  background: var(--color-surface);
  border: 1px solid var(--color-border);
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
  background: var(--color-surface);
  border: 1px solid var(--color-border);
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
  background: var(--color-surface);
  border: 1px solid var(--color-border);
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
  border: 1px solid rgba(239, 68, 68, 0.3);
  border-radius: 8px;
  background: rgba(239, 68, 68, 0.12);
  color: #f87171;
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
    border: 1px solid var(--color-border);
    border-radius: 10px;
    background: var(--color-surface);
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
.legal-flow-panel { margin: 14px 0; }
.legal-flow-heading h3 { margin: 3px 0; }
.legal-flow-heading p { margin: 0; font-size: 12px; }
.legal-flow-steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 14px; }
.legal-flow-step { display: flex; min-width: 0; flex-direction: column; gap: 8px; padding: 13px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface-elevated); }
.legal-flow-step-top { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; align-items: center; }
.legal-flow-code { padding: 2px 7px; border-radius: 999px; color: var(--color-primary-hover); background: var(--color-primary-soft); font-size: 10px; font-weight: 800; }
.legal-flow-count { color: var(--color-text-muted); font-size: 11px; }
.legal-flow-step > b { font-size: 13px; }
.legal-flow-step .button { align-self: flex-start; min-height: 32px; padding: 5px 10px; font-size: 11px; }
.legal-row-progress { display: flex; gap: 4px; margin-top: 6px; }
.legal-row-progress span { padding: 2px 5px; border: 1px solid var(--color-border); border-radius: 5px; color: var(--color-text-subtle); font-size: 9px; font-weight: 700; }
.legal-row-progress span.done { color: var(--color-accent-emerald); border-color: rgba(52, 211, 153, .45); background: rgba(52, 211, 153, .08); }
@media (max-width: 720px) { .legal-flow-steps { grid-template-columns: 1fr; } }
</style>
