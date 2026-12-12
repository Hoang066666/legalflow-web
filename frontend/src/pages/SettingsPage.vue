<script setup>
import { ref, computed, onMounted } from 'vue';
import {
  Database, Server, Cpu, RefreshCw, ShieldCheck, KeyRound,
  Download, Upload, UserPlus, AlertTriangle, X
} from 'lucide-vue-next';
import StatusBadge from '../components/StatusBadge.vue';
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
const newUser = ref({ username: '', email: '', fullName: '', department: 'Cá nhân', role: 'user', password: '' });
const adminMsg = ref('');
const adminErr = ref('');

// Backup / Restore state
const backupBusy = ref(false);
const restoreBusy = ref(false);
const pendingRestorePayload = ref(null);
const pendingRestoreFileName = ref('');
const confirmRestoreOpen = ref(false);
const restoreInput = ref(null);

const RESTORE_TABLE_LABELS = {
  contracts: 'Hợp đồng',
  contract_documents: 'Tài liệu đính kèm hợp đồng',
  contract_clauses: 'Điều khoản trích xuất',
  contract_risk_reviews: 'Kết quả rà soát rủi ro AI',
  contract_versions: 'Lịch sử phiên bản hợp đồng',
  contract_templates: 'Mẫu hợp đồng chuẩn',
  contract_drafts: 'Bản nháp hợp đồng',
  contract_summaries: 'Tóm tắt hợp đồng AI',
  contract_comparisons: 'So sánh phiên bản',
  laws: 'Văn bản pháp luật',
  contract_law_impacts: 'Đánh giá tác động pháp luật',
  compliance_criteria: 'Bộ tiêu chí tuân thủ',
  contract_compliance_checks: 'Kết quả kiểm tra tuân thủ',
  contract_compliance_meta: 'Ghi chú tuân thủ hợp đồng',
  contract_obligations: 'Nghĩa vụ & thời hạn',
  contract_alerts: 'Cảnh báo rủi ro',
  mandatory_declarations: 'Tờ khai bắt buộc',
  declaration_attachments: 'Tài liệu đính kèm kê khai',
};

const restorePreview = computed(() => {
  const payload = pendingRestorePayload.value;
  if (!payload?.tables) return null;
  const rows = Object.entries(payload.tables).map(([key, list]) => ({
    table: key,
    label: RESTORE_TABLE_LABELS[key] || key,
    count: Array.isArray(list) ? list.length : 0,
  }));
  const totalRows = rows.reduce((sum, r) => sum + r.count, 0);
  return {
    fileName: pendingRestoreFileName.value,
    exportedAt: payload.exportedAt || payload.createdAt || 'Không rõ thời gian',
    exportedBy: payload.exportedBy || '—',
    totalTables: rows.length,
    totalRows,
    rows,
  };
});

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
    newUser.value = { username: '', email: '', fullName: '', department: 'Cá nhân', role: 'user', password: '' };
    showCreateUser.value = false;
    await loadUsers();
    adminMsg.value = 'Đã tạo tài khoản mới thành công.';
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
    adminMsg.value = `Đã xuất file sao lưu dữ liệu (${filename}).`;
  } catch (err) {
    adminErr.value = `Lỗi sao lưu dữ liệu: ${err.message}`;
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
    pendingRestoreFileName.value = file.name;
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
      timeoutMs: 120000,
    });
    confirmRestoreOpen.value = false;
    pendingRestorePayload.value = null;
    adminMsg.value = `Khôi phục dữ liệu thành công! (${JSON.stringify(res.restoredCounts)})`;
    emit('refresh');
  } catch (err) {
    adminErr.value = `Lỗi khôi phục dữ liệu: ${err.message}`;
    confirmRestoreOpen.value = false;
  } finally {
    restoreBusy.value = false;
  }
}
</script>

<template>
  <div class="view-animate" style="display: grid; gap: 20px;">
    <!-- 1. Personal Profile & Account Security -->
    <section class="panel">
      <div class="section-head">
        <div>
          <span class="eyebrow">TÀI KHOẢN CÁ NHÂN</span>
          <h2>Thông tin & Bảo mật tài khoản</h2>
          <p class="muted">
            Tài khoản: <b>{{ authState.user?.username }}</b> ·
            Vai trò: <b>{{ authState.user?.role === 'admin' ? 'Quản trị viên' : 'Người dùng' }}</b>
          </p>
        </div>
      </div>

      <form class="form-grid" style="align-items: end; margin-top: 12px;" @submit.prevent="changePassword">
        <label>
          <span>Mật khẩu hiện tại</span>
          <input v-model="currentPassword" type="password" required placeholder="Nhập mật khẩu hiện tại" />
        </label>
        <label>
          <span>Mật khẩu mới (tối thiểu 8 ký tự)</span>
          <input v-model="newPassword" type="password" minlength="8" required placeholder="Nhập mật khẩu mới" />
        </label>
        <div style="grid-column: 1 / -1;">
          <button type="submit" class="button primary" :disabled="pwdBusy">
            <KeyRound :size="15" /> {{ pwdBusy ? 'Đang cập nhật...' : 'Đổi mật khẩu' }}
          </button>
        </div>
      </form>
      <p v-if="pwdMsg" class="form-success" style="margin-top: 10px;">{{ pwdMsg }}</p>
      <p v-if="pwdErr" class="form-error" style="margin-top: 10px;">{{ pwdErr }}</p>
    </section>

    <!-- 2. Admin Only: System Health, Users (Admin/User) & Data Backup -->
    <template v-if="isAdmin">
      <section class="panel settings-panel">
        <div class="section-head">
          <div>
            <span class="eyebrow">HỆ THỐNG & VẬN HÀNH</span>
            <h2>Tình trạng dịch vụ máy chủ</h2>
            <p class="muted">Kiểm tra kết nối cơ sở dữ liệu, máy chủ ứng dụng và dịch vụ xử lý tự động.</p>
          </div>
          <button class="button secondary" @click="emit('refresh')">
            <RefreshCw :size="15" /> Kiểm tra kết nối
          </button>
        </div>

        <div style="display: grid; gap: 10px; margin-top: 16px;">
          <div class="setting-row">
            <span style="display: flex; align-items: center; gap: 10px;">
              <Database :size="17" /> Cơ sở dữ liệu hệ thống
            </span>
            <StatusBadge :tone="health.db ? 'success' : 'danger'">
              {{ health.db ? 'Đã kết nối' : 'Mất kết nối' }}
            </StatusBadge>
          </div>
          <div class="setting-row">
            <span style="display: flex; align-items: center; gap: 10px;">
              <Server :size="17" /> Máy chủ ứng dụng (API)
            </span>
            <StatusBadge :tone="health.api ? 'success' : 'danger'">
              {{ health.api ? 'Trực tuyến' : 'Mất kết nối' }}
            </StatusBadge>
          </div>
          <div class="setting-row">
            <span style="display: flex; align-items: center; gap: 10px;">
              <Cpu :size="17" /> Dịch vụ xử lý tự động & AI
            </span>
            <StatusBadge :tone="(health.automationReady || health.n8n || health.aiEngine) ? 'success' : 'danger'">
              {{ (health.automationReady || health.n8n || health.aiEngine) ? 'Sẵn sàng' : 'Chưa kết nối' }}
            </StatusBadge>
          </div>
          <div class="setting-row">
            <span style="display: flex; align-items: center; gap: 10px;">
              <ShieldCheck :size="17" /> Tổng số hợp đồng của bạn
            </span>
            <b>{{ contractCount }} hợp đồng</b>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="section-head">
          <div>
            <h3>Quản lý tài khoản & Phân quyền</h3>
            <p class="muted">Quản trị viên có thể tạo tài khoản mới, chuyển đổi quyền (Quản trị viên / Người dùng) hoặc khóa tài khoản.</p>
          </div>
          <button class="button primary" @click="showCreateUser = !showCreateUser">
            <UserPlus :size="15" /> Tạo tài khoản
          </button>
        </div>

        <form v-if="showCreateUser" class="sub-form" style="margin-top: 14px;" @submit.prevent="createUser">
          <div class="form-grid">
            <label>
              <span>Tên đăng nhập *</span>
              <input v-model="newUser.username" required placeholder="Ví dụ: nguyenvana" />
            </label>
            <label>
              <span>Họ và tên *</span>
              <input v-model="newUser.fullName" required placeholder="Nguyễn Văn A" />
            </label>
            <label>
              <span>Email *</span>
              <input v-model="newUser.email" type="email" required placeholder="ten@example.com" />
            </label>
            <label>
              <span>Đơn vị / Cá nhân</span>
              <input v-model="newUser.department" placeholder="Cá nhân hoặc tên công ty" />
            </label>
            <label>
              <span>Vai trò</span>
              <select v-model="newUser.role">
                <option value="user">Người dùng</option>
                <option value="admin">Quản trị viên</option>
              </select>
            </label>
            <label>
              <span>Mật khẩu *</span>
              <input v-model="newUser.password" type="password" minlength="8" required placeholder="Tối thiểu 8 ký tự" />
            </label>
          </div>
          <div style="display: flex; gap: 8px; margin-top: 8px;">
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
                <th>HỌ TÊN & ĐƠN VỊ</th>
                <th>VAI TRÒ</th>
                <th>TRẠNG THÁI</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="u in users" :key="u.id">
                <td><code>{{ u.username }}</code><small>{{ u.email }}</small></td>
                <td><b>{{ u.fullName }}</b><small>{{ u.department || 'Cá nhân' }}</small></td>
                <td>
                  <select
                    :value="u.role === 'admin' ? 'admin' : 'user'"
                    :disabled="u.id === authState.user?.id"
                    @change="updateUserField(u, { role: $event.target.value })"
                  >
                    <option value="user">Người dùng</option>
                    <option value="admin">Quản trị viên</option>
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
            <h3>Sao lưu & Khôi phục dữ liệu</h3>
            <p class="muted">Xuất toàn bộ dữ liệu ra file JSON để lưu trữ dự phòng hoặc khôi phục lại khi cần.</p>
          </div>
        </div>

        <div style="display: flex; gap: 12px; flex-wrap: wrap; margin-top: 16px;">
          <button class="button primary" :disabled="backupBusy" @click="exportDatabaseBackup">
            <Download :size="15" /> {{ backupBusy ? 'Đang xuất dữ liệu...' : 'Tải bản sao lưu (.json)' }}
          </button>

          <label class="button secondary" style="cursor: pointer;">
            <Upload :size="15" /> Khôi phục từ file Backup (.json)
            <input ref="restoreInput" type="file" accept=".json" style="display: none;" @change="handleSelectRestoreFile" />
          </label>

          <button class="button secondary" style="color: var(--color-accent-rose);" @click="emit('reset')">
            Nạp 3 hợp đồng mẫu
          </button>
        </div>
      </section>
    </template>

    <!-- Modal Xem trước & Xác nhận Khôi phục CSDL -->
    <Teleport to="body">
      <div v-if="confirmRestoreOpen && restorePreview" class="modal-backdrop" @click.self="!restoreBusy && (confirmRestoreOpen = false)">
        <section class="modal" role="alertdialog" aria-modal="true" style="max-width: 680px;">
          <div class="section-head">
            <div>
              <span class="eyebrow">KIỂM TRA DỮ LIỆU TRƯỚC KHI KHÔI PHỤC (TRANSACTION)</span>
              <h2 style="margin: 2px 0;">Xem trước bản sao lưu PostgreSQL</h2>
            </div>
            <button class="icon-button" :disabled="restoreBusy" @click="confirmRestoreOpen = false; pendingRestorePayload = null">
              <X :size="18" />
            </button>
          </div>

          <div class="warn-banner" style="margin: 12px 0;">
            <AlertTriangle :size="16" />
            <span>
              Dữ liệu các bảng trong danh sách dưới đây sẽ được khôi phục trong một giao dịch an toàn (Transaction) từ tệp <b>{{ restorePreview.fileName }}</b>.
            </span>
          </div>

          <div style="display:flex;gap:16px;flex-wrap:wrap;font-size:12px;margin-bottom:10px;" class="muted">
            <span>Thời điểm xuất: <b>{{ restorePreview.exportedAt }}</b></span>
            <span>Người xuất: <b>{{ restorePreview.exportedBy }}</b></span>
            <span>Tổng bản ghi: <b>{{ restorePreview.totalRows }}</b> ({{ restorePreview.totalTables }} bảng)</span>
          </div>

          <div class="table-wrap" style="max-height: 290px; overflow-y: auto;">
            <table>
              <thead>
                <tr>
                  <th>BẢNG DỮ LIỆU</th>
                  <th>MÃ BẢNG</th>
                  <th style="text-align: right;">SỐ BẢN GHI</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in restorePreview.rows" :key="r.table">
                  <td>{{ r.label }}</td>
                  <td><code>{{ r.table }}</code></td>
                  <td style="text-align: right;"><b>{{ r.count }}</b></td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="form-actions" style="margin-top: 16px;">
            <button type="button" class="button secondary" :disabled="restoreBusy" @click="confirmRestoreOpen = false; pendingRestorePayload = null">
              Hủy
            </button>
            <button type="button" class="button danger-btn" :disabled="restoreBusy" @click="confirmRestoreDatabase">
              {{ restoreBusy ? 'Đang khôi phục giao dịch...' : `Xác nhận khôi phục ${restorePreview.totalRows} bản ghi` }}
            </button>
          </div>
        </section>
      </div>
    </Teleport>
  </div>
</template>
