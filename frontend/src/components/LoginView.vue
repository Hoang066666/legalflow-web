<script setup>
import { computed, onMounted, ref } from 'vue';
import { Scale, Lock, User, Mail, Building2, LogIn, UserPlus, ShieldCheck, Eye, EyeOff } from 'lucide-vue-next';
import { authState, apiRequest, resolveApiUrl, setSession } from '../utils/apiClient.js';

const emit = defineEmits(['authenticated']);

onMounted(() => {
  // Đánh thức nhẹ Backend khi chạy trên dịch vụ Free có cơ chế tự ngủ
  fetch(resolveApiUrl('/api/health'), { cache: 'no-store', signal: AbortSignal.timeout(65000) }).catch(() => null);
});

const mode = ref('login');
const username = ref('');
const password = ref('');
const confirmPassword = ref('');
const email = ref('');
const fullName = ref('');
const department = ref('');
const showPassword = ref(false);
const loading = ref(false);
const errorMsg = ref('');
const successMsg = ref('');
const isRegister = computed(() => mode.value === 'register');

function switchMode(nextMode) {
  mode.value = nextMode;
  errorMsg.value = '';
  successMsg.value = '';
  password.value = '';
  confirmPassword.value = '';
  showPassword.value = false;
}

async function handleSubmit() {
  errorMsg.value = '';
  successMsg.value = '';

  if (isRegister.value && password.value !== confirmPassword.value) {
    errorMsg.value = 'Mật khẩu xác nhận chưa khớp.';
    return;
  }

  loading.value = true;
  try {
    if (!isRegister.value) {
      const res = await apiRequest('/api/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: { username: username.value.trim(), password: password.value },
      });
      setSession(res.token, res.user);
      emit('authenticated', res.user);
      return;
    }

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
    password.value = '';
    confirmPassword.value = '';
    successMsg.value = 'Tạo tài khoản thành công. Bạn có thể đăng nhập ngay.';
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

      <p class="muted" style="margin: 10px 0 18px; font-size: 13.5px; line-height: 1.55;">
        Đăng nhập để quản lý hợp đồng, tuân thủ và quy trình tự động của doanh nghiệp.
      </p>

      <div class="tabs" role="tablist" aria-label="Phương thức truy cập" style="margin-bottom: 18px;">
        <button type="button" role="tab" :aria-selected="!isRegister" :class="{ selected: !isRegister }" @click="switchMode('login')">
          <LogIn :size="15" /> Đăng nhập
        </button>
        <button type="button" role="tab" :aria-selected="isRegister" :class="{ selected: isRegister }" @click="switchMode('register')">
          <UserPlus :size="15" /> Đăng ký
        </button>
      </div>

      <form class="login-form" @submit.prevent="handleSubmit">
        <label>
          <span>{{ isRegister ? 'Tên đăng nhập' : 'Tên đăng nhập hoặc email' }}</span>
          <div class="input-with-icon">
            <User :size="16" />
            <input
              v-model="username"
              type="text"
              required
              :minlength="isRegister ? 3 : 3"
              :maxlength="isRegister ? 50 : 255"
              :pattern="isRegister ? '[A-Za-z0-9._-]{3,50}' : undefined"
              autocomplete="username"
              :placeholder="isRegister ? 'Ví dụ: nguyenvana' : 'Nhập tên đăng nhập hoặc email'"
              :title="isRegister ? 'Dùng 3–50 ký tự chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.' : ''"
            />
          </div>
        </label>

        <template v-if="isRegister">
          <label>
            <span>Họ và tên</span>
            <input v-model="fullName" type="text" required minlength="2" maxlength="120" autocomplete="name" placeholder="Nguyễn Văn A" />
          </label>
          <label>
            <span>Email</span>
            <div class="input-with-icon">
              <Mail :size="16" />
              <input v-model="email" type="email" required maxlength="255" autocomplete="email" placeholder="ten@congty.vn" />
            </div>
          </label>
          <label>
            <span>Phòng ban <small class="muted">(không bắt buộc)</small></span>
            <div class="input-with-icon">
              <Building2 :size="16" />
              <input v-model="department" type="text" maxlength="150" autocomplete="organization-title" placeholder="Phòng ban của bạn" />
            </div>
          </label>
        </template>

        <label>
          <span>Mật khẩu</span>
          <div class="input-with-icon">
            <Lock :size="16" />
            <input
              v-model="password"
              :type="showPassword ? 'text' : 'password'"
              required
              minlength="8"
              maxlength="128"
              :autocomplete="isRegister ? 'new-password' : 'current-password'"
              placeholder="Ít nhất 8 ký tự"
            />
            <button class="icon-button" type="button" :aria-label="showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'" @click="showPassword = !showPassword">
              <EyeOff v-if="showPassword" :size="16" />
              <Eye v-else :size="16" />
            </button>
          </div>
        </label>

        <label v-if="isRegister">
          <span>Xác nhận mật khẩu</span>
          <div class="input-with-icon">
            <Lock :size="16" />
            <input v-model="confirmPassword" type="password" required minlength="8" maxlength="128" autocomplete="new-password" placeholder="Nhập lại mật khẩu" />
          </div>
        </label>

        <p v-if="isRegister" class="muted" style="margin: -2px 0 0; font-size: 12px;">
          Tài khoản đăng ký mới có quyền <b>Người dùng</b>. Chỉ Admin được cấp quyền quản trị.
        </p>
        <p v-if="loading && authState.wakingUp" class="muted" role="status" style="font-size: 12.5px; margin: 0;">
          Máy chủ đang khởi động lại sau thời gian nghỉ (có thể mất 30–60 giây ở lượt đầu), vui lòng giữ nguyên trang...
        </p>
        <p v-if="errorMsg" class="form-error" role="alert">{{ errorMsg }}</p>
        <p v-if="successMsg" class="form-success" role="status">{{ successMsg }}</p>

        <button type="submit" class="button primary" style="width: 100%; justify-content: center;" :disabled="loading">
          <ShieldCheck :size="17" />
          {{ loading ? (authState.wakingUp ? 'Đang khởi động máy chủ...' : 'Đang xử lý...') : (isRegister ? 'Tạo tài khoản Người dùng' : 'Đăng nhập') }}
        </button>
      </form>
    </div>
  </div>
</template>
