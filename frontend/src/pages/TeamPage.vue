<script setup>
import { members, workflows } from '../data/workflows.js';
import { GitBranch, ShieldCheck, Users, CheckCircle2, ArrowRight } from 'lucide-vue-next';

defineEmits(['navigate']);
</script>

<template>
  <div class="view-animate">
    <!-- Team Intro Section -->
    <section class="panel" style="margin-bottom: 24px;">
      <div class="section-head">
        <div>
          <span class="eyebrow">ĐỒ ÁN PHÁP CHẾ CÔNG NGHỆ 4.0</span>
          <h2 style="font-size: 20px; margin: 4px 0;">Đội ngũ phát triển & Phân công nhiệm vụ</h2>
          <p class="muted" style="margin: 0; font-size: 13px;">
            Hệ thống {{ workflows.length }} quy trình n8n (WF01–WF12 & WF14; WF13 chưa gán) được phân bổ theo 4 mảng chuyên trách, phối hợp thống nhất trên PostgreSQL.
          </p>
        </div>
        <span class="badge neutral" style="font-weight: 700; padding: 6px 14px;">
          <Users :size="15" /> {{ members.length }} Thành viên · {{ workflows.length }} Workflow
        </span>
      </div>

      <!-- Team Members Grid -->
      <div class="team-grid" style="margin-top: 20px;">
        <article
          v-for="m in members"
          :key="m.id"
          class="team-card"
          style="display: flex; flex-direction: column; justify-content: space-between;"
        >
          <div>
            <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px;">
              <div
                class="avatar"
                :style="{ background: m.color, width: '44px', height: '44px', fontSize: '16px', boxShadow: `0 0 15px ${m.color}66` }"
              >
                {{ m.id === 1 ? 'Đ' : (m.id === 2 ? 'T' : (m.id === 3 ? 'S' : 'H')) }}
              </div>
              <div>
                <h3 style="margin: 0; font-size: 15px;">{{ m.name }}</h3>
                <p style="margin: 2px 0 0; font-size: 12px; color: var(--color-primary-hover); font-weight: 600;">
                  {{ m.role }}
                </p>
              </div>
            </div>

            <!-- Workflow Items Assigned -->
            <div style="display: flex; flex-direction: column; gap: 6px; margin: 16px 0;">
              <button
                v-for="w in workflows.filter(w => w.member === m.id)"
                :key="w.id"
                type="button"
                class="team-workflow"
                style="text-align: left; width: 100%; padding: 8px 10px; border-radius: var(--radius-sm); background: var(--color-surface-elevated); border: 1px solid var(--color-border); cursor: pointer;"
                @click="$emit('navigate', w.page)"
              >
                <div style="display: flex; justify-content: space-between; align-items: center;">
                  <b :style="{ color: m.color, fontSize: '11px' }">{{ w.id }}</b>
                  <span class="wf-tag-pill" style="font-size: 9px;">{{ w.status }}</span>
                </div>
                <span style="font-size: 11.5px; color: var(--color-text-main); margin-top: 3px; display: block;">
                  {{ w.name }}
                </span>
              </button>
            </div>
          </div>

          <div style="padding-top: 10px; border-top: 1px solid var(--color-border-subtle); display: flex; align-items: center; justify-content: space-between;">
            <small style="color: var(--color-text-subtle);">Trách nhiệm: {{ workflows.filter(w => w.member === m.id).length }} workflows</small>
            <button type="button" class="text-button" style="font-size: 11px;" @click="$emit('navigate', 'workflows')">
              <ArrowRight :size="12" /> Xem trong Hub
            </button>
          </div>
        </article>
      </div>
    </section>

    <!-- Collaboration Rules & Workflow Standards -->
    <section class="panel collaboration">
      <span class="eyebrow">QUY CHUẨN PHỐI HỢP & TRIỂN KHAI</span>
      <h2>Đóng góp nhỏ, kiểm tra rõ ràng, vận hành đồng bộ.</h2>
      <ol style="margin: 16px 0; padding-left: 20px; line-height: 1.8; color: var(--color-text-main);">
        <li><b>Phân nhánh Git:</b> Mỗi thành viên tạo nhánh riêng (feature/wfXX) từ nhánh <code>main</code> mới nhất.</li>
        <li><b>Kiểm thử độc lập:</b> Mỗi quy trình n8n đều được trang bị song song <code>Bước 01a - Webhook Trigger</code> và <code>Bước 01b - Manual Trigger</code> để test nhanh độc lập.</li>
        <li><b>Đồng bộ dữ liệu:</b> Toàn bộ kết quả rà soát hợp đồng, trần phạt và thời hạn đều được đồng bộ về cơ sở dữ liệu PostgreSQL (cổng 5432).</li>
        <li><b>Tối ưu giao diện:</b> Bố cục trực quan, hỗ trợ đầy đủ Obsidian Dark & Light Mode, đảm bảo tính thẩm mỹ và chuyên nghiệp.</li>
      </ol>
      <p class="muted" style="margin-top: 10px; font-size: 12px;">
        Toàn bộ mã nguồn backend, n8n workflows và giao diện Vue 3 được cấu hình tự động triển khai qua Docker Compose.
      </p>
    </section>
  </div>
</template>
