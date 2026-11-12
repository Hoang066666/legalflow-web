<script setup>
import { ref, computed } from 'vue';
import { ArrowUpRight, GitBranch } from 'lucide-vue-next';
import { members, workflows } from '../data/workflows.js';

defineEmits(['navigate']);

const member = ref(0);
const selected = ref(null);

const filtered = computed(() =>
  workflows.filter(w => !member.value || w.member === member.value)
);

function displayName(person) {
  return person.id === 1 ? 'Nhóm trưởng' : person.name;
}

function workflowStatus(w) {
  if (['WF10', 'WF11', 'WF12'].includes(w.id)) {
    return 'Đã hoàn thiện (Giao diện + n8n)';
  }

  if (w.member === 3) {
    return 'Đang phát triển';
  }

  return w.status || 'Chưa triển khai';
}
</script>

<template>
  <section class="workflow-intro">
    <div>
      <span class="eyebrow">4 THÀNH VIÊN · 12 CHỨC NĂNG</span>
      <h2>Mỗi người một phần.<br>Cả nhóm một hệ thống.</h2>
      <p>
        Danh mục phân công và phạm vi chức năng.
        Trạng thái giao diện, tài liệu và kết nối n8n cần được kiểm tra riêng.
      </p>
    </div>
  </section>

  <div class="tabs" role="group" aria-label="Lọc theo thành viên">
    <button :class="{ selected: member === 0 }" @click="member = 0">
      Tất cả · 12
    </button>

    <button
      v-for="m in members"
      :key="m.id"
      :class="{ selected: member === m.id }"
      @click="member = m.id"
    >
      {{ displayName(m) }} · 3
    </button>
  </div>

  <div class="workflow-grid">
    <article
      v-for="w in filtered"
      :key="w.id"
      class="panel workflow-card"
    >
      <div class="section-head">
        <span
          class="workflow-id"
          :style="{ color: members[w.member - 1].color }"
        >
          {{ w.id }}
        </span>
        <GitBranch :size="19" />
      </div>

      <h3>{{ w.name }}</h3>
      <p>{{ w.description }}</p>

      <div class="card-bottom">
        <span>{{ members[w.member - 1].name }}</span>
        <span
          :class="w.member === 3 ? 'planned active-dev' : 'planned'"
          :style="['WF10', 'WF11', 'WF12'].includes(w.id)
            ? { color: '#16a34a', fontWeight: 600 }
            : {}"
        >
          {{ workflowStatus(w) }}
        </span>
      </div>

      <button
        class="text-button"
        :aria-expanded="selected === w.id"
        @click="selected = selected === w.id ? null : w.id"
      >
        {{ selected === w.id ? 'Thu gọn' : 'Xem phạm vi' }}
        <ArrowUpRight :size="16" />
      </button>

      <div v-if="selected === w.id" class="scope">
        <b>{{ members[w.member - 1].role }}</b>

        <div v-if="w.id === 'WF10'">
          <p>
            Đã hoàn thiện giao diện kiểm tra checklist, đối chiếu điều khoản
            và đặc tả 12 node n8n chuẩn hóa. Đã đồng bộ với CSDL PostgreSQL.
          </p>
          <button class="button small secondary" style="margin-top: 8px; font-size: 0.82rem;" @click="$emit('navigate', 'compliance')">
            Mở Kiểm tra tuân thủ →
          </button>
        </div>

        <div v-else-if="w.id === 'WF11'">
          <p>
            Đã hoàn thiện giao diện theo dõi thời hạn và nghĩa vụ hợp đồng,
            mốc thanh toán, bàn giao và 12 node n8n tự động nhắc hạn.
          </p>
          <button class="button small secondary" style="margin-top: 8px; font-size: 0.82rem;" @click="$emit('navigate', 'deadlines')">
            Mở Thời hạn &amp; Nghĩa vụ →
          </button>
        </div>

        <div v-else-if="w.id === 'WF12'">
          <p>
            Đã hoàn thiện giao diện tổng hợp cảnh báo rủi ro từ WF10 và WF11,
            báo cáo điều hành pháp chế Executive Dossier và 12 node n8n.
          </p>
          <button class="button small secondary" style="margin-top: 8px; font-size: 0.82rem;" @click="$emit('navigate', 'reports')">
            Mở Cảnh báo &amp; Báo cáo →
          </button>
        </div>

        <p v-else-if="w.member === 3">
          Đã bổ sung đặc tả 12 bước quy trình n8n tại tài liệu
          <code>docs/{{ w.id }}_*_SPEC.md</code>,
          gồm mục tiêu, Input/Output, sơ đồ Mermaid,
          bảng 12 node n8n và kế hoạch kiểm thử.
          Chức năng đang được phát triển; đặc tả chưa đồng nghĩa
          workflow đã chạy hoàn chỉnh.
        </p>

        <p v-else>
          Sẽ đặc tả 12 bước xử lý riêng cho {{ w.id }}:
          đầu vào, đầu ra, dữ liệu và cách kiểm thử.
          Chưa có 12 bước triển khai trong bản giao diện này.
        </p>
      </div>
    </article>
  </div>

  <section class="main-note">
    <GitBranch :size="23" />
    <div>
      <b>MAIN · Điều phối chung</b>
      <p>
        Nhận yêu cầu → kiểm tra → chọn workflow → trả kết quả.
        MAIN được tích hợp sau, không tính trong 12 workflow chức năng.
      </p>
    </div>
  </section>
</template>
