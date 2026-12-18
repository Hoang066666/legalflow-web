<script setup>
import { AlertTriangle, X } from 'lucide-vue-next';

defineProps({
  open: Boolean,
  title: { type: String, default: 'Xác nhận thao tác' },
  message: { type: String, default: '' },
  confirmText: { type: String, default: 'Xác nhận' },
  cancelText: { type: String, default: 'Hủy' },
  danger: { type: Boolean, default: true },
  loading: { type: Boolean, default: false },
});

const emit = defineEmits(['confirm', 'cancel']);
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="modal-backdrop" @click.self="!loading && emit('cancel')">
      <section class="modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
      <div class="section-head" style="margin-bottom: 12px;">
        <div style="display: flex; align-items: center; gap: 10px;">
          <span class="confirm-icon" :class="{ danger }">
            <AlertTriangle :size="20" />
          </span>
          <h2 id="confirm-title" style="margin: 0; font-size: 17px;">{{ title }}</h2>
        </div>
        <button class="icon-button" aria-label="Đóng" :disabled="loading" @click="emit('cancel')">
          <X :size="18" />
        </button>
      </div>

      <p class="confirm-message">{{ message }}</p>

      <div class="form-actions" style="margin-top: 20px;">
        <button type="button" class="button secondary" :disabled="loading" @click="emit('cancel')">
          {{ cancelText }}
        </button>
        <button
          type="button"
          class="button"
          :class="danger ? 'danger-btn' : 'primary'"
          :disabled="loading"
          @click="emit('confirm')"
        >
          {{ loading ? 'Đang xử lý...' : confirmText }}
        </button>
      </div>
    </section>
    </div>
  </Teleport>
</template>
