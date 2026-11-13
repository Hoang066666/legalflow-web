<script setup>
import { ref, computed } from 'vue';
import { ArrowUpRight, GitBranch, ArrowRight, CheckCircle2, Zap } from 'lucide-vue-next';
import { members, workflows } from '../data/workflows.js';

const emit = defineEmits(['navigate']);

const member = ref(0);
const selected = ref(null);

const filtered = computed(() =>
  workflows.filter(w => !member.value || w.member === member.value)
);

function displayName(person) {
  return person.id === 1 ? 'Đạt · Nhóm trưởng' : person.name;
}

function openPage(page) {
  if (page) emit('navigate', page);
}
</script>

<template>
  <div class="view-animate">
    <section class="workflow-intro">
      <div>
        <span class="eyebrow">4 THÀNH VIÊN · 12 QUY TRÌNH N8N TỰ ĐỘNG HÓA</span>
        <h2>Mỗi người một phần.<br>Cả nhóm một hệ thống hoàn chỉnh.</h2>
        <p>
          Danh mục 12 quy trình nghiệp vụ đã được chuẩn hóa luồng ngang, trang bị song song Webhook và Manual Trigger.
          Sẵn sàng thực thi trên container n8n và tích hợp chặt chẽ với cơ sở dữ liệu PostgreSQL.
        </p>
      </div>
    </section>

    <!-- Filter Tabs by Member -->
    <div class="tabs" role="group" aria-label="Lọc theo thành viên">
      <button :class="{ selected: member === 0 }" @click="member = 0">
        Tất cả · 12 Workflow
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

    <!-- 12 Workflows Grid -->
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
          <span class="wf-tag-pill" style="font-size: 10px;">
            <Zap :size="11" /> n8n Live
          </span>
        </div>

        <h3 style="margin: 8px 0 6px;">{{ w.name }}</h3>
        <p style="font-size: 12.5px; color: var(--color-text-muted); line-height: 1.5; margin-bottom: 12px;">
          {{ w.description }}
        </p>

        <div class="card-bottom" style="margin-top: auto; padding-top: 10px; border-top: 1px solid var(--color-border-subtle);">
          <span style="font-weight: 600; font-size: 11.5px; color: var(--color-text-main);">
            {{ members[w.member - 1].name }}
          </span>
          <span
            style="color: #10b981; font-weight: 600; font-size: 11px; display: inline-flex; align-items: center; gap: 4px;"
          >
            <CheckCircle2 :size="13" /> {{ w.status }}
          </span>
        </div>

        <!-- Action Buttons -->
        <div style="display: flex; gap: 8px; margin-top: 12px; align-items: center; justify-content: space-between;">
          <button
            class="button secondary"
            style="font-size: 11px; padding: 5px 12px; min-height: 32px;"
            @click="openPage(w.page)"
          >
            Mở chức năng <ArrowRight :size="13" />
          </button>

          <button
            class="text-button"
            :aria-expanded="selected === w.id"
            @click="selected = selected === w.id ? null : w.id"
          >
            {{ selected === w.id ? 'Thu gọn' : 'Chi tiết' }}
            <ArrowUpRight :size="15" />
          </button>
        </div>

        <!-- Expandable Details -->
        <div v-if="selected === w.id" class="scope" style="margin-top: 12px;">
          <b style="color: #fff; font-size: 11.5px;">Phụ trách: {{ members[w.member - 1].role }}</b>
          <p style="font-size: 11.5px; color: var(--color-text-muted); margin: 6px 0;">
            Workflow n8n đã được chuẩn hóa vị trí node, kết nối trực tiếp đến PostgreSQL (cổng 5432) và Express API (cổng 3001).
          </p>
          <button
            class="button small secondary"
            style="font-size: 11px; margin-top: 6px;"
            @click="openPage(w.page)"
          >
            Trực tiếp trải nghiệm {{ w.id }} →
          </button>
        </div>
      </article>
    </div>

    <!-- Coordinator Main Engine Banner -->
    <section class="main-note">
      <GitBranch :size="24" />
      <div>
        <b style="color: #fff; font-size: 14px;">MAIN · Điều phối chung toàn hệ thống</b>
        <p style="margin: 4px 0 0; color: var(--color-text-muted); font-size: 12.5px;">
          Tiếp nhận yêu cầu từ Web UI / API Gateway → Tự động chọn workflow thích hợp trong 12 quy trình → Thực thi & cập nhật trạng thái hợp đồng vào cơ sở dữ liệu.
        </p>
      </div>
    </section>
  </div>
</template>
