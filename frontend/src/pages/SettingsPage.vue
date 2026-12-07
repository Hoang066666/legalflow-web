<script setup>
import { ref, onMounted } from 'vue';
import {
  Database, Server, Cpu, RefreshCw, ShieldCheck, KeyRound,
  Users, Download, Upload, UserPlus, CheckCircle2, AlertTriangle
} from 'lucide-vue-next';
import StatusBadge from '../components/StatusBadge.vue';
import ConfirmModal from '../components/ConfirmModal.vue';
import { authState, isAdmin, apiRequest } from '../utils/apiClient.js';
import { downloadTextFile } from '../utils/n8nClient.js';

const props = defineProps({
  health: { type: Object, default: () => ({ db: false, api: false, n8n: false }) },
  contractCount: { type: Number, default: 0 },
});

const emit = defineEmits(['reset', 'refresh', 'notify']);

// Change password state
const currentPassword = ref('');
const newPassword = ref('');
const pwdMsg = ref('');
const pwdErr = ref('');
const pwdBusy = ref(false);

// Admin User Management state
const users = ref([]);
const usersLoading = ref(false);
const showCreateUser = ref(false);
const newUser = ref({ username: '', email: '', fullName: '', department: 'Phòng Pháp chế', role: 'legal', password: '' });
const adminMsg = ref('');
const adminErr = ref('');

// Backup / Restore state
const backupBusy = ref(false);
const restoreBusy = ref(false);
const pendingRestorePayload = ref(null);
const confirmRestoreOpen = ref(false);
const restoreInput = ref(null);

async function loadUsers() {
  if (!isAdmin.value) return;
  usersLoading.value = true;
  adminErr.value = '';
  try {
    users.value = await apiRequest('/api/users');
  } catch (err) {
    adminErr.value = err.message;
  } finally {
    usersLoading.value = false;
  }
}

onMounted(() => {
  if (isAdmin.value) loadUsers();
});

async function changePassword() {
  pwdMsg.value = '';
  pwdErr.value = '';
  pwdBusy.value = true;
  try {
    await apiRequest('/api/auth/change-password', {
      method: 'POST',
      body: { currentPassword: currentPassword.value, newPassword: newPassword.value },
    });
    currentPassword.value = '';
    newPassword.value = '';
    pwdMsg.value = 'Đã đổi mật khẩu thành công.';
  } catch (err) {
    pwdErr.value = err.message;
  } finally {
    pwdBusy.value = false;
  }
}

async function createUser() {
  adminErr.value = '';
  adminMsg.value = '';
  try {
    await apiRequest('/api/users', { method: 'POST', body: newUser.value });
    newUser.value = { username: '', email: '', fullName: '', department: 'Phòng Pháp chế', role: 'legal', password: '' };
    showCreateUser.value = false;
    await loadUsers();
    adminMsg.value = 'Đã tạo tài khoản người dùng mới trên PostgreSQL.';
  } catch (err) {
    adminErr.value = err.message;
  }
}

async function updateUserField(user, patch) {
  adminErr.value = '';
  try {
    await apiRequest(`/api/users/${encodeURIComponent(user.id)}`, { method: 'PATCH', body: patch });
    await loadUsers();
    emit('notify', `Đã cập nhật tài khoản ${user.username}.`);
  } catch (err) {
    adminErr.value = err.message;
  }
}

async function exportDatabaseBackup() {
  backupBusy.value = true;
  adminErr.value = '';
  try {
    const snapshot = await apiRequest('/api/admin/backup', { timeoutMs: 60000 });
    const filename = `legalflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
    downloadTextFile(filename, JSON.stringify(snapshot, null, 2), 'application/json;charset=utf-8');
    adminMsg.value = `Đã xuất file sao lưu toàn bộ CSDL (${filename}).`;
  } catch (err) {
    adminErr.value = `Lỗi sao lưu CSDL: ${err.message}`;
  } finally {
    backupBusy.value = false;
  }
}

async function handleSelectRestoreFile(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  adminErr.value = '';
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!parsed?.tables || typeof parsed.tables !== 'object') {
      throw new Error('File không đúng cấu trúc bản sao lưu LegalFlow (thiếu trường tables).');
    }
    pendingRestorePayload.value = parsed;
    confirmRestoreOpen.value = true;
  } catch (err) {
    adminErr.value = err.message;
  } finally {
    if (restoreInput.value) restoreInput.value.value = '';
  }
}

async function confirmRestoreDatabase() {
  if (!pendingRestorePayload.value) return;
  restoreBusy.value = true;
  adminErr.value = '';
  adminMsg.value = '';
  try {
    const res = await apiRequest('/api/admin/restore', {
      method: 'POST',
      body: { tables: pendingRestorePayload.value.tables },
      timeoutMs: 60000,
    });
    confirmRestoreOpen.value = false;
    pendingRestorePayload.value = null;
    adminMsg.value = `Khôi phục dữ liệu thành công! (${JSON.stringify(res.restoredCounts)})`;
    emit('refresh');
  } catch (err) {
    adminErr.value = `Lỗi khôi phục CSDL: ${err.message}`;
    confirmRestoreOpen.value = false;
  } finally {
    restoreBusy.value = false;
  }
}
</script>

<template>
  <div class="view-animate" style="display: grid; gap: 20px;">
    <!-- 1. System Connections -->
    <section class="panel settings-panel">
      <div class="section-head">
        <div>
          <span class="eyebrow">HỆ THỐNG ĐỒNG BỘ DỮ LIỆU POSTGRESQL</span>
          <h2>Trạng thái hạ tầng & Kết nối dịch vụ</h2>
          <p class="muted">Dữ liệu đồng bộ tập trung trên PostgreSQL (đọc lại định kỳ mỗi 8 giây).</p>
        </div>
        <button class="button secondary" @click="emit('refresh')">
          <RefreshCw :size="15" /> Kiểm tra kết nối
        </button>
      </div>

      <div style="display: grid; gap: 10px; margin-top: 16px;">
        <div class="setting-row">
          <span style="display: flex; align-items: center; gap: 10px;">
            <Database :size="17" /> Cơ sở dữ liệu PostgreSQL 16
          </span>
          <StatusBadge :tone="health.db ? 'success' : 'danger'">
            {{ health.db ? 'Đã kết nối' : 'Mất kết nối' }}
          </StatusBadge>
        </div>
        <div class="setting-row">
          <span style="display: flex; align-items: center; gap: 10px;">
            <Server :size="17" /> Backend REST API (Express Gateway)
          </span>
          <StatusBadge :tone="health.api ? 'success' : 'danger'">
            {{ health.api ? 'Trực tuyến' : 'Mất kết nối' }}
          </StatusBadge>
        </div>
        <div class="setting-row">
          <span style="display: flex; align-items: center; gap: 10px;">
            <Cpu :size="17" /> n8n Automation Engine
          </span>
          <StatusBadge :tone="health.n8n ? 'success' : 'danger'">
            {{ health.n8n ? 'Trực tuyến (WF01–WF12, WF14)' : 'Chưa kết nối' }}
          </StatusBadge>
        </div>
        <div class="setting-row">
          <span style="display: flex; align-items: center; gap: 10px;">
            <ShieldCheck :size="17" /> Tổng số hợp đồng hiện lưu trên PostgreSQL
          </span>
          <b>{{ contractCount }} hợp đồng</b>
        </div>
      </div>
    </section>

    <!-- 2. Account Security (Change Password) -->
    <section class="panel">
      <div class="section-head">
        <div>
          <h3>Bảo mật tài khoản cá nhân</h3>
          <p class="muted">Tài khoản: <b>{{ authState.user?.username }}</b> ({{ authState.user?.role }})</p>
        </div>
      </div>

      <form class="form-grid" style="align-items: end; margin-top: 12px;" @submit.prevent="changePassword">
        <label>
          <span>Mật khẩu hiện tại</span>
          <input v-model="currentPassword" type="password" required />
        </label>
        <label>
          <span>Mật khẩu mới (tối thiểu 8 ký tự)</span>
          <input v-model="newPassword" type="password" minlength="8" required />
        </label>
        <div>
          <button type="submit" class="button primary" :disabled="pwdBusy">
            <KeyRound :size="15" /> {{ pwdBusy ? 'Đang cập nhật...' : 'Đổi mật khẩu' }}
          </button>
        </div>
      </form>
      <p v-if="pwdMsg" class="form-success" style="margin-top: 10px;">{{ pwdMsg }}</p>
      <p v-if="pwdErr" class="form-error" style="margin-top: 10px;">{{ pwdErr }}</p>
    </section>

    <!-- 3. Admin Only: RBAC Users + DB Backup & Restore -->
    <template v-if="isAdmin">
      <section class="panel">
        <div class="section-head">
          <div>
            <h3>Quản lý tài khoản & Phân quyền (Admin)</h3>
            <p class="muted">Quản trị viên có thể tạo mới, phân vai trò (Admin / Pháp chế / Kế toán / Chỉ xem) hoặc khóa tài khoản.</p>
          </div>
          <button class="button primary" @click="showCreateUser = !showCreateUser">
            <UserPlus :size="15" /> Tạo tài khoản
          </button>
        </div>

        <form v-if="showCreateUser" class="sub-form" style="margin-top: 14px;" @submit.prevent="createUser">
          <div class="form-grid">
            <input v-model="newUser.username" required placeholder="Tên đăng nhập (vd: phapche2)" />
            <input v-model="newUser.fullName" required placeholder="Họ và tên" />
            <input v-model="newUser.email" type="email" required placeholder="Email công việc" />
            <input v-model="newUser.department" placeholder="Phòng ban" />
            <select v-model="newUser.role">
              <option value="admin">Admin</option>
              <option value="legal">Pháp chế (legal)</option>
              <option value="finance">Kế toán & Kê khai (finance)</option>
              <option value="viewer">Chỉ xem (viewer)</option>
            </select>
            <input v-model="newUser.password" type="password" minlength="8" required placeholder="Mật khẩu (>= 8 ký tự)" />
          </div>
          <div style="display: flex; gap: 8px;">
            <button type="submit" class="button primary">Lưu tài khoản</button>
            <button type="button" class="button secondary" @click="showCreateUser = false">Đóng</button>
          </div>
        </form>

        <p v-if="adminMsg" class="form-success" style="margin-top: 10px;">{{ adminMsg }}</p>
        <p v-if="adminErr" class="form-error" style="margin-top: 10px;">{{ adminErr }}</p>

        <div class="table-wrap" style="margin-top: 14px;">
          <table>
            <thead>
              <tr>
                <th>TÀI KHOẢN</th>
                <th>HỌ TÊN & PHÒNG BAN</th>
                <th>VAI TRÒ</th>
                <th>TRẠNG THÁI</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="u in users" :key="u.id">
                <td><code>{{ u.username }}</code><small>{{ u.email }}</small></td>
                <td><b>{{ u.fullName }}</b><small>{{ u.department }}</small></td>
                <td>
                  <select
                    :value="u.role"
                    :disabled="u.id === authState.user?.id"
                    @change="updateUserField(u, { role: $event.target.value })"
                  >
                    <option value="admin">admin</option>
                    <option value="legal">legal</option>
                    <option value="finance">finance</option>
                    <option value="viewer">viewer</option>
                  </select>
                </td>
                <td>
                  <button
                    class="button secondary"
                    :disabled="u.id === authState.user?.id"
                    @click="updateUserField(u, { isActive: !u.isActive })"
                  >
                    <StatusBadge :tone="u.isActive ? 'success' : 'danger'">
                      {{ u.isActive ? 'Đang hoạt động' : 'Đã khóa' }}
                    </StatusBadge>
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="panel">
        <div class="section-head">
          <div>
            <h3>Sao lưu & Khôi phục Cơ sở dữ liệu (PostgreSQL Backup)</h3>
            <p class="muted">Xuất toàn bộ bảng nghiệp vụ thành file JSON có kiểm tra toàn vẹn hoặc khôi phục trong một giao dịch (Transaction).</p>
          </div>
        </div>

        <div style="display: flex; gap: 12px; flex-wrap: wrap; margin-top: 16px;">
          <button class="button primary" :disabled="backupBusy" @click="exportDatabaseBackup">
            <Download :size="15" /> {{ backupBusy ? 'Đang xuất dữ liệu...' : 'Tải bản sao lưu JSON (Backup DB)' }}
          </button>

          <label class="button secondary" style="cursor: pointer;">
            <Upload :size="15" /> Khôi phục từ file Backup (.json)
            <input ref="restoreInput" type="file" accept=".json" style="display: none;" @change="handleSelectRestoreFile" />
          </label>

          <button class="button secondary" style="color: var(--color-accent-rose);" @click="emit('reset')">
            Khôi phục 3 hợp đồng mẫu
          </button>
        </div>
      </section>
    </template>

    <ConfirmModal
      :open="confirmRestoreOpen"
      title="Khôi phục toàn bộ cơ sở dữ liệu?"
      message="Dữ liệu hiện tại trên PostgreSQL sẽ được thay thế bằng bản sao lưu bạn vừa chọn trong một transaction an toàn. Tiếp tục?"
      confirm-text="Khôi phục dữ liệu"
      :loading="restoreBusy"
      @cancel="confirmRestoreOpen = false; pendingRestorePayload = null"
      @confirm="confirmRestoreDatabase"
    />
  </div>
</template>
