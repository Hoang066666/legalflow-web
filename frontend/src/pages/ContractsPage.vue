<script setup>
import { ref, computed } from 'vue';
import {
  Search, Plus, ArrowUpRight, Files, RefreshCw, Trash2, Edit3, FolderOpen
} from 'lucide-vue-next';
import StatusBadge from '../components/StatusBadge.vue';
import { canEditLegal } from '../utils/apiClient.js';
import { statusOf, dateLabel } from '../utils/contracts.js';

const props = defineProps({
  contracts: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  errorMsg: { type: String, default: '' },
  today: { type: String, default: '' },
});

const emit = defineEmits(['new', 'open', 'open-workspace', 'delete', 'refresh']);

const query = ref('');
const stage = ref('all');
const typeFilter = ref('all');

const contractTypes = computed(() => [...new Set(props.contracts.map((c) => c.type).filter(Boolean))]);

const filtered = computed(() =>
  props.contracts.filter((c) =>
    (stage.value === 'all' || stage.value === c.stage) &&
    (typeFilter.value === 'all' || typeFilter.value === c.type) &&
    [c.id, c.title, c.partner, c.type].join(' ').toLocaleLowerCase('vi').includes(query.value.toLocaleLowerCase('vi')),
  ),
);

function stageLabel(s) {
  const map = {
    draft: 'Bản nháp',
    in_progress: 'Đang xử lý',
    signed: 'Đã ký',
    archived: 'Lưu trữ',
    terminated: 'Chấm dứt',
  };
  return map[s] || s;
}
</script>

<template>
  <section class="panel">
    <div class="section-head">
      <div>
        <h2>Danh sách hợp đồng</h2>
        <p class="muted">{{ contracts.length }} hợp đồng trong PostgreSQL · Bấm "Mở không gian" để quản lý toàn bộ 13 phân hệ của từng hợp đồng</p>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
        <button class="button secondary" :disabled="loading" @click="emit('refresh')" title="Tải lại từ PostgreSQL">
          <RefreshCw :size="15" /> {{ loading ? 'Đang tải...' : 'Làm mới' }}
        </button>
        <button v-if="canEditLegal" class="button primary" @click="emit('new')">
          <Plus :size="16" /> Tạo hợp đồng
        </button>
      </div>
    </div>

    <div class="toolbar">
      <label class="search">
        <Search :size="17" />
        <input v-model="query" aria-label="Tìm hợp đồng" placeholder="Tìm theo mã, tên hợp đồng, đối tác..." />
      </label>
      <select v-model="typeFilter" aria-label="Lọc loại hợp đồng">
        <option value="all">Tất cả loại hợp đồng</option>
        <option v-for="t in contractTypes" :key="t" :value="t">{{ t }}</option>
      </select>
      <select v-model="stage" aria-label="Lọc giai đoạn">
        <option value="all">Tất cả giai đoạn</option>
        <option value="draft">Bản nháp</option>
        <option value="in_progress">Đang xử lý</option>
        <option value="signed">Đã ký</option>
        <option value="archived">Lưu trữ</option>
      </select>
    </div>

    <p v-if="errorMsg" class="form-error" role="alert">{{ errorMsg }}</p>

    <div v-if="loading && !contracts.length" class="empty">Đang tải danh sách hợp đồng từ PostgreSQL...</div>

    <div v-else class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>TÊN HỢP ĐỒNG</th>
            <th>ĐỐI TÁC</th>
            <th>GIAI ĐOẠN</th>
            <th>NGÀY KẾT THÚC</th>
            <th>TRẠNG THÁI LỊCH</th>
            <th>CẢNH BÁO / RỦI RO</th>
            <th style="text-align: right;">THAO TÁC</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in filtered" :key="c.id">
            <td>
              <div class="table-title" style="cursor: pointer;" @click="emit('open-workspace', c)">
                <span class="file-icon"><Files :size="17" /></span>
                <span>
                  <b>{{ c.title }}</b>
                  <small>{{ c.type }} · <code>{{ c.id }}</code></small>
                </span>
              </div>
            </td>
            <td>{{ c.partner }}</td>
            <td>
              <StatusBadge tone="neutral">{{ stageLabel(c.stage) }}</StatusBadge>
            </td>
            <td>{{ dateLabel(c.end) }}</td>
            <td>
              <StatusBadge :tone="statusOf(c, today).tone">{{ statusOf(c, today).label }}</StatusBadge>
            </td>
            <td>
              <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                <StatusBadge :tone="c.riskLevel === 'HIGH' ? 'danger' : c.riskLevel === 'MEDIUM' ? 'warning' : 'success'">
                  {{ c.riskLevel || 'LOW' }}
                </StatusBadge>
                <StatusBadge v-if="c.openAlertCount > 0" tone="danger">{{ c.openAlertCount }} cảnh báo</StatusBadge>
              </div>
            </td>
            <td>
              <div style="display: flex; gap: 6px; justify-content: flex-end;">
                <button
                  class="button secondary"
                  style="padding: 6px 10px; font-size: 12px;"
                  title="Mở không gian quản lý 13 phân hệ"
                  @click="emit('open-workspace', c)"
                >
                  <FolderOpen :size="14" /> Mở không gian
                </button>
                <button
                  v-if="canEditLegal"
                  class="icon-button"
                  :aria-label="'Sửa ' + c.title"
                  title="Sửa thông tin hợp đồng"
                  @click="emit('open', c)"
                >
                  <Edit3 :size="16" />
                </button>
                <button
                  v-if="canEditLegal"
                  class="icon-button"
                  style="color: var(--color-accent-rose);"
                  :aria-label="'Xóa ' + c.title"
                  title="Xóa khỏi PostgreSQL"
                  @click="emit('delete', c.id)"
                >
                  <Trash2 :size="16" />
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="!filtered.length" class="empty">Không có hợp đồng nào phù hợp với bộ lọc hiện tại.</p>
    </div>
  </section>
</template>
