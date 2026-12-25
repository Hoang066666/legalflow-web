<script setup>
import { reactive, watch } from 'vue';
import { todayVN } from '../utils/contracts.js';
import { authState } from '../utils/apiClient.js';

const props = defineProps({
  code: { type: String, required: true },
  contracts: { type: Array, default: () => [] },
});

const emit = defineEmits(['update:payload']);

const form = reactive({
  contractType: 'SERVICE',
  partyA: 'Công ty Cổ phần Dịch vụ Mẫu',
  partyB: 'Công ty TNHH Đối tác Mẫu',
  contractValue: 150000000,
  startDate: todayVN(),
  endDate: '2027-06-30',
  scope: 'Thiết kế, triển khai và bàn giao hệ thống tự động hóa quản trị hợp đồng.',
  contractId: '',
  compareMode: 'contracts',
  contractIdV1: '',
  contractIdV2: '',
  customV1: 'HỢP ĐỒNG V1\nĐiều 1: Giá trị 100.000.000 VNĐ.\nĐiều 2: Phạt vi phạm 5%.',
  customV2: 'HỢP ĐỒNG V2\nĐiều 1: Giá trị 135.000.000 VNĐ.\nĐiều 2: Phạt vi phạm 12%.',
});

watch(
  () => props.contracts,
  (list) => {
    if (list?.length) {
      if (!form.contractId) form.contractId = list[0].id;
      if (!form.contractIdV1) form.contractIdV1 = list[0].id;
      if (!form.contractIdV2) form.contractIdV2 = (list[1] || list[0]).id;
    }
  },
  { immediate: true }
);

function buildPayload() {
  if (props.code === 'WF04') {
    return {
      contractType: form.contractType,
      templateId: `TPL-${form.contractType}-01`,
      partyA: { name: form.partyA, representative: 'Đại diện Bên A', address: 'Đà Nẵng' },
      partyB: { name: form.partyB, representative: 'Đại diện Bên B', address: 'Đà Nẵng' },
      startDate: form.startDate,
      endDate: form.endDate,
      scope: form.scope,
      contractValue: Number(form.contractValue) || 0,
      currency: 'VND',
      createdBy: authState.user?.username || undefined,
    };
  }
  if (props.code === 'WF05') {
    const c = props.contracts.find((x) => x.id === form.contractId);
    return c
      ? { contractId: c.id, contractType: c.type || 'SERVICE', content: c.content || '' }
      : { contractId: form.contractId || 'demo-1', contractType: 'SERVICE' };
  }
  if (props.code === 'WF06') {
    if (form.compareMode === 'contracts') {
      const c1 = props.contracts.find((x) => x.id === form.contractIdV1);
      const c2 = props.contracts.find((x) => x.id === form.contractIdV2);
      return {
        contractIdV1: c1?.id || 'V1',
        contractIdV2: c2?.id || 'V2',
        contentV1: c1?.content || form.customV1,
        contentV2: c2?.content || form.customV2,
      };
    }
    return {
      contractIdV1: 'DRAFT-V1',
      contractIdV2: 'DRAFT-V2',
      contentV1: form.customV1,
      contentV2: form.customV2,
    };
  }
  return {};
}

watch([() => props.code, form], () => emit('update:payload', buildPayload()), { immediate: true, deep: true });
</script>

<template>
  <div class="sub-form" style="margin-top: 10px;">
    <template v-if="code === 'WF04'">
      <div class="form-grid">
        <label>
          <span>Loại mẫu hợp đồng:</span>
          <select v-model="form.contractType">
            <option value="SERVICE">Hợp đồng Dịch vụ (SERVICE)</option>
            <option value="NDA">Thỏa thuận Bảo mật (NDA)</option>
            <option value="LABOR">Hợp đồng Lao động (LABOR)</option>
          </select>
        </label>
        <label>
          <span>Giá trị hợp đồng (VNĐ):</span>
          <input v-model.number="form.contractValue" type="number" min="0" />
        </label>
        <label>
          <span>Bên A (Bên sử dụng):</span>
          <input v-model="form.partyA" type="text" />
        </label>
        <label>
          <span>Bên B (Bên cung cấp):</span>
          <input v-model="form.partyB" type="text" />
        </label>
        <label>
          <span>Ngày bắt đầu:</span>
          <input v-model="form.startDate" type="date" />
        </label>
        <label>
          <span>Ngày kết thúc:</span>
          <input v-model="form.endDate" type="date" :min="form.startDate || undefined" />
        </label>
      </div>
      <label>
        <span>Phạm vi công việc & điều khoản chính:</span>
        <textarea v-model="form.scope" rows="2"></textarea>
      </label>
    </template>

    <template v-else-if="code === 'WF05'">
      <label>
        <span>Chọn hợp đồng có sẵn để AI tóm tắt & gắn nhãn:</span>
        <select v-model="form.contractId">
          <option v-if="!contracts.length" value="">Chưa có hợp đồng nào được lưu</option>
          <option v-for="c in contracts" :key="c.id" :value="c.id">
            {{ c.title }} — {{ c.partner }} ({{ c.type }})
          </option>
        </select>
      </label>
    </template>

    <template v-else-if="code === 'WF06'">
      <label>
        <span>Nguồn dữ liệu đối chiếu:</span>
        <select v-model="form.compareMode">
          <option value="contracts">Chọn 2 hợp đồng có sẵn</option>
          <option value="custom">Nhập nhanh 2 đoạn điều khoản V1 / V2</option>
        </select>
      </label>

      <div v-if="form.compareMode === 'contracts'" class="form-grid">
        <label>
          <span>Bản gốc (V1):</span>
          <select v-model="form.contractIdV1">
            <option v-for="c in contracts" :key="c.id" :value="c.id">{{ c.title }} ({{ c.partner }})</option>
          </select>
        </label>
        <label>
          <span>Bản sửa đổi (V2):</span>
          <select v-model="form.contractIdV2">
            <option v-for="c in contracts" :key="c.id" :value="c.id">{{ c.title }} ({{ c.partner }})</option>
          </select>
        </label>
      </div>

      <div v-else class="form-grid">
        <label>
          <span>Nội dung V1 (Gốc):</span>
          <textarea v-model="form.customV1" rows="4"></textarea>
        </label>
        <label>
          <span>Nội dung V2 (Mới):</span>
          <textarea v-model="form.customV2" rows="4"></textarea>
        </label>
      </div>
    </template>
  </div>
</template>
