<script setup>
import { ref, computed } from 'vue';
import {
  Search, Plus, Files, RefreshCw, Trash2, Edit3, FolderOpen, Upload
} from 'lucide-vue-next';
import StatusBadge from '../components/StatusBadge.vue';
import { canEditLegal } from '../utils/apiClient.js';
import {
  statusOf, dateLabel, stageLabel, riskLabel, riskTone, shortRefCode,
} from '../utils/contracts.js';

const props = defineProps({
  contracts: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  errorMsg: { type: String, default: '' },
  today: { type: String, default: '' },
});

const emit = defineEmits(['new', 'open', 'open-workspace', 'open-upload', 'delete', 'refresh']);

const query = ref('');
const stage = ref('all');
const typeFilter = ref('all');

const contractTypes = computed(() => [...new Set(props.contracts.map((c) => c.type).filter(Boolean))]);
const hasActiveFilters = computed(() => Boolean(query.value.trim() || stage.value !== 'all' || typeFilter.value !== 'all'));

function matchesStageOrExpiry(c) {
  if (stage.value === 'all') return true;
  if (stage.value === 'expiring') {
    if (c.stage === 'draft' || c.stage === 'archived' || !c.end) return false;
    return statusOf(c, props.today).tone === 'warning';
  }
  if (stage.value === 'expired') {
    if (c.stage === 'draft' || c.stage === 'archived' || !c.end) return false;
    return statusOf(c, props.today).tone === 'danger';
  }
  return stage.value === c.stage;
}

const filtered = computed(() =>
  props.contracts.filter((c) =>
    matchesStageOrExpiry(c) &&
    (typeFilter.value === 'all' || typeFilter.value === c.type) &&
    [c.id, c.title, c.partner, c.type].join(' ').toLocaleLowerCase('vi').includes(query.value.toLocaleLowerCase('vi')),
  ),
);

function resetFilters() {
  query.value = '';
  stage.value = 'all';
  typeFilter.value = 'all';
}

function rowStatus(c) {
  if (c.stage === 'draft' || !c.end) {
    return {
      label: stageLabel(c.stage),
      tone: c.stage === 'signed' ? 'success' : c.stage === 'in_progress' ? 'info' : 'neutral',
    };
  }
  return statusOf(c, props.today);
}
</script>

<template>
  <section class="panel">
    <div class="section-head">
      <div>
        <h2>Danh sách hợp đồng</h2>
        <p class="muted">
          {{ contracts.length }} hợp đồng · Nhấp trực tiếp vào bất kỳ dòng hợp đồng nào để mở chi tiết, tách điều khoản và rà soát rủi ro AI
        </p>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
        <button class="button secondary" :disabled="loading" @click="emit('refresh')" title="Làm mới danh sách">
          <RefreshCw :size="15" /> {{ loading ? 'Đang tải...' : 'Làm mới' }}
        </button>
        <button v-if="canEditLegal" class="button secondary" @click="emit('open-upload')">
          <Upload :size="15" /> Tải tài liệu
        </button>
        <button v-if="canEditLegal" class="button primary" @click="emit('new')">
          <Plus :size="16" /> Tạo hợp đồng
        </button>
      </div>
    </div>

    <div class="toolbar">
      <label class="search">
        <Search :size="17" />
        <input v-model="query" aria-label="Tìm hợp đồng" placeholder="Tìm theo tên hợp đồng, đối tác, loại..." />
      </label>
      <select v-model="typeFilter" aria-label="Lọc loại hợp đồng">
        <option value="all">Tất cả loại hợp đồng</option>
        <option v-for="t in contractTypes" :key="t" :value="t">{{ t }}</option>
      </select>
      <select v-model="stage" aria-label="Lọc giai đoạn và thời hạn">
        <option value="all">Tất cả trạng thái</option>
        <option value="draft">Bản nháp</option>
        <option value="in_progress">Đang xử lý</option>
        <option value="signed">Đã ký</option>
        <option value="archived">Lưu trữ</option>
        <option value="expiring">Sắp hết hạn (≤ 30 ngày)</option>
        <option value="expired">Đã hết hạn</option>
      </select>
    </div>

    <p v-if="errorMsg" class="form-error" role="alert">{{ errorMsg }}</p>

    <div v-if="loading && !contracts.length" class="empty">Đang tải danh sách hợp đồng...</div>

    <div v-else-if="!contracts.length" class="empty-contracts-card">
      <Files :size="28" class="muted" />
      <div>
        <b>Chưa có hợp đồng nào trong không gian làm việc</b>
        <p class="muted" style="margin: 4px 0 0;">Tải tệp DOCX/PDF/TXT lên hoặc tạo hợp đồng mới từ mẫu chuẩn để AI hỗ trợ rà soát.</p>
      </div>
      <div v-if="canEditLegal" style="display: flex; gap: 10px; flex-wrap: wrap;">
        <button class="button primary" @click="emit('open-upload')"><Upload :size="15" /> Tiếp nhận tài liệu</button>
        <button class="button secondary" @click="emit('new')"><Plus :size="15" /> Tạo hợp đồng mới</button>
      </div>
    </div>

    <div v-else class="table-wrap contracts-table-wrap">
      <table class="contracts-table">
        <colgroup>
          <col style="width: 30%;" />
          <col style="width: 14%;" />
          <col style="width: 12%;" />
          <col style="width: 11%;" />
          <col style="width: 17%;" />
          <col style="width: 16%;" />
        </colgroup>
        <thead>
          <tr>
            <th>TÊN HỢP ĐỒNG</th>
            <th>ĐỐI TÁC</th>
            <th>TRẠNG THÁI</th>
            <th>HẠN KẾT THÚC</th>
            <th>RỦI RO</th>
            <th style="text-align: right;">THAO TÁC</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="c in filtered"
            :key="c.id"
            class="contract-row-clickable"
            :title="`Nhấp để mở chi tiết ${c.title}`"
            @click="emit('open-workspace', c)"
          >
            <td>
              <div class="table-title">
                <span class="file-icon"><Files :size="17" /></span>
                <span class="contract-title-meta">
                  <b class="truncate-text" :title="c.title">{{ c.title }}</b>
                  <small class="truncate-text" :title="`Mã tham chiếu: ${c.id}`">{{ c.type }} · {{ shortRefCode(c.id) }}</small>
                </span>
              </div>
            </td>
            <td>
              <span class="truncate-text" :title="c.partner">{{ c.partner || 'Chưa xác định' }}</span>
            </td>
            <td>
              <StatusBadge :tone="rowStatus(c).tone">{{ rowStatus(c).label }}</StatusBadge>
            </td>
            <td>{{ dateLabel(c.end) }}</td>
            <td>
              <div class="risk-badges-cell">
                <StatusBadge :tone="riskTone(c.riskLevel)">
                  {{ riskLabel(c.riskLevel) }}
                </StatusBadge>
                <StatusBadge v-if="c.openAlertCount > 0" tone="danger">{{ c.openAlertCount }} cảnh báo</StatusBadge>
              </div>
            </td>
            <td>
              <div class="row-actions-compact" @click.stop>
                <button
                  class="button secondary compact-open-btn"
                  title="Mở chi tiết hợp đồng"
                  @click="emit('open-workspace', c)"
                >
                  <FolderOpen :size="14" /> Mở
                </button>
                <button
                  v-if="canEditLegal"
                  class="icon-button"
                  :aria-label="'Sửa ' + c.title"
                  title="Sửa thông tin hợp đồng"
                  @click="emit('open', c)"
                >
                  <Edit3 :size="15" />
                </button>
                <button
                  v-if="canEditLegal"
                  class="icon-button"
                  style="color: var(--color-accent-rose);"
                  :aria-label="'Xóa ' + c.title"
                  title="Xóa hợp đồng"
                  @click="emit('delete', c.id)"
                >
                  <Trash2 :size="15" />
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="hasActiveFilters && !filtered.length" class="empty">
        <p style="margin: 0 0 10px;">Không có hợp đồng nào phù hợp với bộ lọc hiện tại.</p>
        <button class="button secondary" @click="resetFilters">Xóa bộ lọc</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.contracts-table {
  width: 100%;
  min-width: 760px;
  table-layout: fixed;
}

.contracts-table th,
.contracts-table td {
  padding: 13px 10px;
  overflow: hidden;
}

.risk-badges-cell {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
  min-width: 0;
}

.contract-row-clickable {
  cursor: pointer;
  transition: background 0.15s ease;
}

.contract-row-clickable:hover td {
  background: rgba(59, 130, 246, 0.08);
}

.contract-title-meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.truncate-text {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-actions-compact {
  display: flex;
  gap: 4px;
  justify-content: flex-end;
  align-items: center;
  white-space: nowrap;
}

.compact-open-btn {
  padding: 4px 8px;
  font-size: 11.5px;
  min-height: 30px;
}

.contracts-table :deep(.icon-button) {
  padding: 6px;
}

.empty-contracts-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 12px;
  padding: 36px 20px;
  border: 1px dashed var(--color-border);
  border-radius: 12px;
  margin-top: 8px;
}
</style>
