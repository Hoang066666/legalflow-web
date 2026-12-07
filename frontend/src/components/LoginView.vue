<script setup>
import { ref } from 'vue';
import { Scale, Lock, User, Mail, Building2, LogIn, UserPlus, ShieldCheck } from 'lucide-vue-next';
import { apiRequest, setSession } from '../utils/apiClient.js';

const emit = defineEmits(['authenticated']);

const mode = ref('login'); // 'login' | 'register'
const username = ref('');
const password = ref('');
const email = ref('');
const fullName = ref('');
const department = ref('Phòng Pháp chế');
const loading = ref(false);
const errorMsg = ref('');
const successMsg = ref('');

const quickAccounts = [
  { label: 'Admin', user: 'admin', pass: 'Admin@123456', roleDesc: 'Toàn quyền hệ thống' },
  { label: 'Pháp chế', user: 'phapche', pass: 'Legal@123456', roleDesc: 'Hợp đồng, Luật, Tuân thủ' },
  { label: 'Kế toán', user: 'ketoan', pass: 'Finance@123456', roleDesc: 'Thời hạn, Kê khai, Cảnh báo' },
  { label: 'Giám đốc', user: 'viewer', pass: 'Viewer@123456', roleDesc: 'Chỉ xem báo cáo' },
];

function fillDemo(acc) {
  mode.value = 'login';
  username.value = acc.user;
  password.value = acc.pass;
  errorMsg.value = '';
}

async function handleSubmit() {
  errorMsg.value = '';
  successMsg.value = '';
  loading.value = true;

  try {
    if (mode.value === 'login') {
      const res = await apiRequest('/api/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: { username: username.value.trim(), password: password.value },
      });
      setSession(res.token, res.user);
      emit('authenticated', res.user);
    } else {
      await apiRequest('/api/auth/register', {
        method: 'POST',
        skipAuth: true,
        body: {
          username: username.value.trim(),
          email: email.value.trim(),
          fullName: fullName.value.trim(),
          department: department.value.trim(),
          password: password.value,
        },
      });
      mode.value = 'login';
      successMsg.value = 'Đăng ký thành công (vai trò Chỉ xem). Vui lòng đăng nhập và liên hệ Admin nếu cần nâng quyền nghiệp vụ.';
    }
  } catch (err) {
    errorMsg.value = err.message || 'Không thể xác thực tài khoản.';
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="login-screen">
    <div class="login-card panel">
      <div class="login-brand">
        <div class="login-logo">
          <Scale :size="26" />
        </div>
        <div>
          <span class="eyebrow">ENTERPRISE LEGAL OPS PLATFORM</span>
          <h1 style="margin: 2px 0 0; font-size: 24px;">LegalFlow</h1>
        </div>
      </div>

      <p class="muted" style="margin: 10px 0 18px; font-size: 13.5px;">
        Đăng nhập để truy cập hệ thống quản trị hợp đồng, theo dõi văn bản pháp luật, tuân thủ và tự động hóa quy trình n8n trên PostgreSQL.
      </p>

      <div class="tabs" style="margin-bottom: 18px;">
        <button type="button" :class="{ selected: mode === 'login' }" @click="mode = 'login'; errorMsg = ''">
          <LogIn :size="15" /> Đăng nhập
        </button>
        <button type="button" :class="{ selected: mode === 'register' }" @click="mode = 'register'; errorMsg = ''">
          <UserPlus :size="15" /> Đăng ký tài khoản
        </button>
      </div>

      <form class="login-form" @submit.prevent="handleSubmit">
        <label>
          <span>Tên đăng nhập {{ mode === 'login' ? 'hoặc Email' : '' }}</span>
          <div class="input-with-icon">
            <User :size="16" />
            <input
              v-model="username"
              type="text"
              required
              autocomplete="username"
              placeholder="Ví dụ: admin, phapche, ketoan"
            />
          </div>
        </label>

        <template v-if="mode === 'register'">
          <label>
            <span>Họ và tên</span>
            <input v-model="fullName" type="text" required placeholder="Nguyễn Văn A" />
          </label>
          <label>
            <span>Email công việc</span>
            <div class="input-with-icon">
              <Mail :size="16" />
              <input v-model="email" type="email" required placeholder="ten@congty.vn" />
            </div>
          </label>
          <label>
            <span>Phòng ban</span>
            <div class="input-with-icon">
              <Building2 :size="16" />
              <input v-model="department" type="text" placeholder="Phòng Pháp chế" />
            </div>
          </label>
        </template>

        <label>
          <span>Mật khẩu</span>
          <div class="input-with-icon">
            <Lock :size="16" />
            <input
              v-model="password"
              type="password"
              required
              minlength="6"
              autocomplete="current-password"
              placeholder="Nhập mật khẩu..."
            />
          </div>
        </label>

        <p v-if="errorMsg" class="form-error" role="alert">{{ errorMsg }}</p>
        <p v-if="successMsg" class="form-success" role="status">{{ successMsg }}</p>

        <button type="submit" class="button primary" style="width: 100%; justify-content: center;" :disabled="loading">
          <ShieldCheck :size="17" />
          {{ loading ? 'Đang xác thực...' : (mode === 'login' ? 'Đăng nhập hệ thống' : 'Tạo tài khoản mới') }}
        </button>
      </form>

      <div v-if="mode === 'login'" class="quick-accounts">
        <small class="muted" style="display: block; margin-bottom: 8px; font-weight: 600;">
          Tài khoản phân quyền mẫu (xác thực thực tế trên PostgreSQL):
        </small>
        <div class="quick-accounts-grid">
          <button
            v-for="acc in quickAccounts"
            :key="acc.user"
            type="button"
            class="quick-acc-btn"
            @click="fillDemo(acc)"
          >
            <b>{{ acc.label }} (<code>{{ acc.user }}</code>)</b>
            <small>{{ acc.roleDesc }}</small>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
