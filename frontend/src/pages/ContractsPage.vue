<script setup>
import { ref, computed } from 'vue';
import { Search, Plus, ArrowUpRight, Files, RefreshCw, Trash2 } from 'lucide-vue-next';
import StatusBadge from '../components/StatusBadge.vue';
import { statusOf, dateLabel } from '../utils/contracts.js';

const props = defineProps({
  contracts: {
    type: Array,
    default: () => []
  },
  today: {
    type: String,
    default: ''
  }
});

const emit = defineEmits(['new', 'open', 'delete', 'refresh']);
const query = ref('');
const stage = ref('all');

const filtered = computed(() =>
  props.contracts.filter(c =>
    (stage.value === 'all' || stage.value === c.stage) &&
    [c.title, c.partner, c.type].join(' ').toLocaleLowerCase('vi').includes(query.value.toLocaleLowerCase('vi'))
  )
);
</script>

<template>
  <section class="panel">
    <div class="section-head">
      <div>
        <h2>Danh sách hợp đồng</h2>
        <p class="muted">{{ contracts.length }} hợp đồng · Đồng bộ PostgreSQL nhóm</p>
      </div>
      <div style="display: flex; gap: 8px;">
        <button class="button secondary" @click="emit('refresh')" title="Tải lại từ PostgreSQL">
          <RefreshCw :size="16" /> Làm mới
        </button>
        <button class="button primary" @click="emit('new')">
          <Plus :size="17" /> Tạo hợp đồng
        </button>
      </div>
    </div>

    <div class="toolbar">
      <label class="search">
        <Search :size="18" />
        <input v-model="query" aria-label="Tìm hợp đồng" placeholder="Tìm theo tên, đối tác hoặc loại hợp đồng…" />
      </label>
      <select v-model="stage" aria-label="Lọc giai đoạn">
        <option value="all">Tất cả giai đoạn</option>
        <option value="draft">Bản nháp</option>
        <option value="signed">Đã ký</option>
      </select>
    </div>

    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>TÊN HỢP ĐỒNG</th>
            <th>ĐỐI TÁC</th>
            <th>NGÀY KẾT THÚC</th>
            <th>TRẠNG THÁI LỊCH</th>
            <th><span class="sr-only">Thao tác</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in filtered" :key="c.id">
            <td>
              <div class="table-title">
                <span class="file-icon"><Files :size="18" /></span>
                <span><b>{{ c.title }}</b><small>{{ c.type }}</small></span>
              </div>
            </td>
            <td>{{ c.partner }}</td>
            <td>{{ dateLabel(c.end) }}</td>
            <td><StatusBadge :tone="statusOf(c, today).tone">{{ statusOf(c, today).label }}</StatusBadge></td>
            <td>
              <div style="display: flex; gap: 6px; justify-content: flex-end;">
                <button class="icon-button" :aria-label="'Mở ' + c.title" title="Xem & Sửa hợp đồng" @click="emit('open', c)">
                  <ArrowUpRight :size="19" />
                </button>
                <button class="icon-button" style="color: #ef4444;" :aria-label="'Xóa ' + c.title" title="Xóa khỏi Database chung" @click="emit('delete', c.id)">
                  <Trash2 :size="18" />
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="!filtered.length" class="empty">Không tìm thấy hợp đồng phù hợp.</p>
    </div>
    <p class="footnote">Dữ liệu được lưu trữ tập trung trên PostgreSQL, tự động đồng bộ thời gian thực cho toàn nhóm.</p>
  </section>
</template>
