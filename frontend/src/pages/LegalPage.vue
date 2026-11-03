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
} from "lucide-vue-next";
import { demoLaws } from "../data/laws.js";

const props = defineProps({
  contracts: {
    type: Array,
    default: () => [],
  },
});

const emit = defineEmits(["open-contract"]);

const lawsStorageKey = "legalflow-team-laws-demo-v1";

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

// Thống kê nhanh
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

  // Nếu không có id cụ thể, tìm theo loại hợp đồng (type)
  return props.contracts.filter((c) =>
    (law.affectedContractTypes || []).includes(c.type),
  );
}

function handleOpenContract(contract) {
  selectedLaw.value = null;
  emit("open-contract", contract);
}
</script>

<template>
  <div class="legal-page">
    <!-- Banner giải thích vai trò của Sang -->
    <section class="panel workflow-scope-box">
      <div class="scope-header">
        <div
          class="avatar"
          style="background: #16836e; color: white; font-weight: 700"
        >
          S
        </div>
        <div>
          <h3>Sang · Theo dõi pháp luật & Phân tích tác động</h3>
          <p class="muted">
            Quản trị luồng <b>WF07 (Thu thập luật)</b> ·
            <b>WF08 (Tóm tắt & đối chiếu)</b> ·
            <b>WF09 (Phân tích tác động hợp đồng)</b>
          </p>
        </div>
      </div>
    </section>

    <!-- Thống kê văn bản & tác động -->
    <div class="stats legal-stats">
      <article>
        <div>
          <span>VĂN BẢN PHÁP LUẬT ĐÃ THU THẬP (WF07)</span>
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
          <strong>3 cổng</strong>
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
            Cập nhật và đối chiếu tự động với các hợp đồng hiện hành
          </p>
        </div>
        <span class="badge neutral">{{ filteredLaws.length }} văn bản</span>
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
                  @click="selectedLaw = law"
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
              Số hiệu: <b>{{ selectedLaw.code }}</b> · Cơ quan:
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

        <!-- WF08: Tóm tắt & Đối chiếu -->
        <div class="legal-section">
          <div class="section-title">
            <FileText :size="17" />
            <b>WF08 · Tóm tắt & đối chiếu nội dung</b>
          </div>
          <p class="summary-text">{{ selectedLaw.summary }}</p>

          <h4 style="margin: 14px 0 8px; font-size: 12px; color: #2c4364">
            Điểm mới & Điều khoản quan trọng:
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

        <!-- WF09: Phân tích tác động hợp đồng -->
        <div class="legal-section impact-box">
          <div class="section-title" style="color: #bd7270">
            <AlertTriangle :size="17" />
            <b>WF09 · Phân tích tác động hợp đồng (Hệ thống LegalFlow)</b>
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
            <h4 style="font-size: 11px; margin: 0 0 8px; color: #233956">
              Các hợp đồng trong kho có thể bị ảnh hưởng:
            </h4>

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
                  <b>{{ c.title }}</b>
                  <small>{{ c.partner }} · Loại: {{ c.type }}</small>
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
  </div>
</template>

<style scoped>
.workflow-scope-box {
  background: linear-gradient(135deg, #f0fdf9 0%, #ffffff 100%);
  border-left: 4px solid #16836e;
  margin-bottom: 20px;
}
.scope-header {
  display: flex;
  align-items: center;
  gap: 14px;
}
.legal-stats article {
  border-top: 3px solid #16836e;
}
.meta-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 18px;
  padding-bottom: 14px;
  border-bottom: 1px solid #edf1f6;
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
  max-width: 720px;
}
</style>
