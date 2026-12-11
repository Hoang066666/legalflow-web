<script setup>
import { ref, onMounted } from 'vue';
import { Scale, Lock, User, Mail, Building2, LogIn, UserPlus, ShieldCheck } from 'lucide-vue-next';
import { authState, apiRequest, resolveApiUrl, setSession } from '../utils/apiClient.js';

const emit = defineEmits(['authenticated']);

onMounted(() => {
  // Đánh thức nhẹ Backend khi chạy trên dịch vụ Free có cơ chế tự ngủ
  fetch(resolveApiUrl('/api/health'), { cache: 'no-store', signal: AbortSignal.timeout(65000) }).catch(() => null);
});

const mode = ref('login'); // 'login' | 'register'
const username = ref('');
const password = ref('');
const email = ref('');
const fullName = ref('');
const department = ref('Cá nhân');
const loading = ref(false);
const errorMsg = ref('');
const successMsg = ref('');
const quickAccounts = import.meta.env.DEV ? [
  { label: 'Quản trị viên', user: 'admin', pass: 'Admin@123456', roleDesc: 'Toàn quyền hệ thống & quản lý tài khoản' },
  { label: 'Người dùng', user: 'user', pass: 'User@123456', roleDesc: 'Quản lý hợp đồng, luật & tuân thủ cá nhân' },
] : [];

function fillDemo(acc) {
  mode.value = 'login';
  username.value = acc.user;
  password.value = acc.pass;
  errorMsg.value = '';
  successMsg.value = '';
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
      const res = await apiRequest('/api/auth/register', {
        method: 'POST',
        skipAuth: true,
        body: {
          username: username.value.trim(),
          email: email.value.trim(),
          fullName: fullName.value.trim(),
          department: department.value.trim() || 'Cá nhân',
          password: password.value,
        },
      });
      if (res?.token && res?.user) {
        setSession(res.token, res.user);
        emit('authenticated', res.user);
      } else {
        mode.value = 'login';
        successMsg.value = 'Đăng ký thành công! Vui lòng đăng nhập để bắt đầu sử dụng.';
      }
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
          <span class="eyebrow">TRỢ LÝ PHÁP LÝ & HỢP ĐỒNG</span>
          <h1 style="margin: 2px 0 0; font-size: 24px;">LegalFlow</h1>
        </div>
      </div>

      <p class="muted" style="margin: 10px 0 18px; font-size: 13.5px; line-height: 1.55;">
        Đăng nhập hoặc tạo tài khoản mới để soạn thảo hợp đồng, rà soát rủi ro và theo dõi tuân thủ trên không gian làm việc riêng của bạn.
      </p>

      <div class="tabs" role="tablist" aria-label="Phương thức truy cập" style="margin-bottom: 18px;">
        <button
          type="button"
          role="tab"
          :aria-selected="mode === 'login'"
          :class="{ selected: mode === 'login' }"
          @click="mode = 'login'; errorMsg = ''; successMsg = ''"
        >
          <LogIn :size="15" /> Đăng nhập
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="mode === 'register'"
          :class="{ selected: mode === 'register' }"
          @click="mode = 'register'; errorMsg = ''; successMsg = ''"
        >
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
              maxlength="50"
              autocomplete="username"
              placeholder="Nhập tên đăng nhập..."
            />
          </div>
        </label>

        <template v-if="mode === 'register'">
          <label>
            <span>Họ và tên</span>
            <input v-model="fullName" type="text" required minlength="2" maxlength="255" placeholder="Nguyễn Văn A" />
          </label>
          <label>
            <span>Email</span>
            <div class="input-with-icon">
              <Mail :size="16" />
              <input v-model="email" type="email" required maxlength="255" autocomplete="email" placeholder="ten@example.com" />
            </div>
          </label>
          <label>
            <span>Tổ chức / Cá nhân (tùy chọn)</span>
            <div class="input-with-icon">
              <Building2 :size="16" />
              <input v-model="department" type="text" maxlength="150" placeholder="Cá nhân hoặc tên tổ chức" />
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
              :minlength="mode === 'register' ? 8 : undefined"
              maxlength="128"
              :autocomplete="mode === 'register' ? 'new-password' : 'current-password'"
              :placeholder="mode === 'register' ? 'Tối thiểu 8 ký tự' : 'Nhập mật khẩu...'"
            />
          </div>
        </label>

        <p v-if="loading && authState.wakingUp" class="muted" role="status" style="font-size: 12.5px; margin: 0;">
          Máy chủ đang khởi động lại sau thời gian nghỉ (có thể mất 30–60 giây ở lượt đầu), vui lòng giữ nguyên trang...
        </p>
        <p v-if="errorMsg" class="form-error" role="alert">{{ errorMsg }}</p>
        <p v-if="successMsg" class="form-success" role="status">{{ successMsg }}</p>

        <button type="submit" class="button primary" style="width: 100%; justify-content: center;" :disabled="loading">
          <ShieldCheck :size="17" />
          {{ loading ? (authState.wakingUp ? 'Đang khởi động máy chủ...' : 'Đang xác thực...') : (mode === 'login' ? 'Đăng nhập hệ thống' : 'Tạo tài khoản mới') }}
        </button>
      </form>

      <details v-if="mode === 'login' && quickAccounts.length" class="quick-accounts">
        <summary class="quick-demo-summary">
          Tài khoản trải nghiệm nhanh (Admin / Người dùng)
        </summary>
        <div class="quick-accounts-grid" style="margin-top: 10px;">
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
      </details>
    </div>
  </div>
</template>
