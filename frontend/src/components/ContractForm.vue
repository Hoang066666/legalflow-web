<script setup>
import { reactive, ref, onMounted, onUnmounted } from 'vue';
import { X } from 'lucide-vue-next';

const props = defineProps({
  contract: { type: Object, required: true },
});

const emit = defineEmits(['close', 'save']);

const titleInput = ref(null);
const dialog = ref(null);
const error = ref('');

const form = reactive({
  id: props.contract?.id || '',
  title: props.contract?.title || '',
  partner: props.contract?.partner || '',
  type: props.contract?.type || 'Dịch vụ',
  stage: props.contract?.stage || 'draft',
  start: props.contract?.start || '',
  end: props.contract?.end || '',
  contractValue: props.contract?.contractValue ?? '',
  currency: props.contract?.currency || 'VND',
  content: props.contract?.content || '',
});

let previousFocus;

function keydown(e) {
  if (e.key === 'Escape') emit('close');
  if (e.key === 'Tab' && dialog.value) {
    const list = [...dialog.value.querySelectorAll('button,input,textarea,select')].filter((el) => !el.disabled);
    const first = list[0];
    const last = list.at(-1);
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus();
    }
  }
}

onMounted(() => {
  previousFocus = document.activeElement;
  titleInput.value?.focus();
  document.addEventListener('keydown', keydown);
});

onUnmounted(() => {
  document.removeEventListener('keydown', keydown);
  previousFocus?.focus?.();
});

function save() {
  if (!form.title.trim() || !form.partner.trim()) {
    error.value = 'Vui lòng nhập đầy đủ Tên hợp đồng và Đối tác.';
    return;
  }
  if (!form.content.trim()) {
    error.value = 'Vui lòng nhập nội dung văn bản hợp đồng.';
    return;
  }
  if (form.start && form.end && form.end < form.start) {
    error.value = 'Ngày kết thúc phải từ ngày bắt đầu trở đi.';
    return;
  }
  if (form.contractValue !== '' && form.contractValue !== null && Number(form.contractValue) < 0) {
    error.value = 'Giá trị hợp đồng không được nhỏ hơn 0.';
    return;
  }
  emit('save', {
    ...form,
    title: form.title.trim(),
    partner: form.partner.trim(),
  });
}
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <section ref="dialog" class="modal" role="dialog" aria-modal="true" aria-labelledby="form-title">
      <div class="section-head">
        <div>
          <span class="eyebrow">HỒ SƠ HỢP ĐỒNG</span>
          <h2 id="form-title" style="margin: 2px 0;">
            {{ form.id ? 'Cập nhật thông tin hợp đồng' : 'Tạo hợp đồng mới' }}
          </h2>
        </div>
        <button class="icon-button" aria-label="Đóng" @click="emit('close')">
          <X :size="20" />
        </button>
      </div>

      <p class="muted" style="margin-bottom: 14px;">
        Thông tin hợp đồng được lưu đồng bộ và tự động ghi nhận lịch sử phiên bản khi chỉnh sửa nội dung.
      </p>

      <form @submit.prevent="save">
        <label>
          <span>Tên hợp đồng *</span>
          <input ref="titleInput" v-model="form.title" required maxlength="255" placeholder="Ví dụ: Hợp đồng dịch vụ phát triển phần mềm" />
        </label>

        <div class="form-grid">
          <label>
            <span>Đối tác *</span>
            <input v-model="form.partner" required maxlength="255" placeholder="Tên công ty / cá nhân đối tác" />
          </label>
          <label>
            <span>Loại hợp đồng</span>
            <select v-model="form.type">
              <option>Dịch vụ</option>
              <option>Thương mại</option>
              <option>Lao động</option>
              <option>Dân sự</option>
              <option>Khác</option>
            </select>
          </label>
          <label>
            <span>Ngày bắt đầu</span>
            <input v-model="form.start" type="date" />
          </label>
          <label>
            <span>Ngày kết thúc</span>
            <input v-model="form.end" type="date" :min="form.start || undefined" />
          </label>
          <label>
            <span>Giai đoạn</span>
            <select v-model="form.stage">
              <option value="draft">Bản nháp (Draft)</option>
              <option value="in_progress">Đang xử lý / Đàm phán</option>
              <option value="signed">Đã ký hiệu lực</option>
              <option value="archived">Đã lưu trữ / Thanh lý</option>
            </select>
          </label>
          <label>
            <span>Giá trị hợp đồng (VNĐ)</span>
            <input v-model="form.contractValue" type="number" min="0" placeholder="Ví dụ: 150000000" />
          </label>
        </div>

        <label>
          <span>Nội dung văn bản hợp đồng *</span>
          <textarea v-model="form.content" rows="8" required placeholder="Nhập hoặc dán nội dung điều khoản hợp đồng..." />
        </label>

        <p v-if="error" role="alert" class="form-error">{{ error }}</p>

        <div class="form-actions">
          <button type="button" class="button secondary" @click="emit('close')">Hủy</button>
          <button type="submit" class="button primary">Lưu hợp đồng</button>
        </div>
      </form>
    </section>
  </div>
</template>
