<script setup>

// Tạo UUID tương thích với cả HTTP và HTTPS.
function generateUUID() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  if (globalThis.crypto?.getRandomValues) {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);

    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;

    const hex = Array.from(bytes, b =>
      b.toString(16).padStart(2, "0")
    );

    return (
      hex.slice(0, 4).join("") + "-" +
      hex.slice(4, 6).join("") + "-" +
      hex.slice(6, 8).join("") + "-" +
      hex.slice(8, 10).join("") + "-" +
      hex.slice(10, 16).join("")
    );
  }

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(
    /[xy]/g,
    c => {
      const r = Math.random() * 16 | 0;
      const v = c === "x" ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    }
  );
}


import {ref,computed,onUnmounted} from 'vue';
import {Scale,LayoutDashboard,Files,BookOpen,ClipboardCheck,CalendarClock,ShieldAlert,GitBranch,Users,Settings,Plus,Menu,X,ArrowUpRight} from 'lucide-vue-next';
import DashboardPage from './pages/DashboardPage.vue';
import ContractsPage from './pages/ContractsPage.vue';
import ContractStudioPage from './pages/ContractStudioPage.vue';
import DocumentUploadPage from './pages/DocumentUploadPage.vue';
import LegalPage from './pages/LegalPage.vue';
import CompliancePage from './pages/CompliancePage.vue';
import DeadlinesPage from './pages/DeadlinesPage.vue';
import ReportsPage from './pages/ReportsPage.vue';
import WorkflowsPage from './pages/WorkflowsPage.vue';
import TeamPage from './pages/TeamPage.vue';
import SettingsPage from './pages/SettingsPage.vue';
import ContractForm from './components/ContractForm.vue';
import {demoContracts} from './data/demo.js';
import {todayVN} from './utils/contracts.js';

const storageKey='legalflow-team-demo-v1';
const warning=ref(''),toast=ref(''),view=ref('overview'),menu=ref(false),editing=ref(null),today=ref(todayVN());

function initialContracts(){try{const saved=localStorage.getItem(storageKey);if(!saved)return structuredClone(demoContracts);const rows=JSON.parse(saved);if(!Array.isArray(rows)||rows.some(c=>!c||!['id','title','partner','type','stage','start','end','content'].every(k=>typeof c[k]==='string')))throw new Error();return rows}catch{warning.value='Không đọc được dữ liệu đã lưu. Đang hiển thị bộ demo ban đầu; dữ liệu cũ chưa bị ghi đè.';return structuredClone(demoContracts)}}

const contracts=ref(initialContracts());

const nav=[
  {id:'overview',name:'Tổng quan',icon:LayoutDashboard,description:'Không gian làm việc của nhóm'},
  {id:'upload',name:'Tiếp nhận tài liệu',icon:Files,description:'WF01 · Bước 1: chọn file và xem thông tin'},
  {id:'contracts',name:'Hợp đồng',icon:Files,description:'Tổ chức và xem nội dung hợp đồng'},
  {id:'studio',name:'Soạn thảo & Phân tích',icon:Plus,description:'Soạn bản nháp, tóm tắt AI & so sánh phiên bản (WF04–06)'},
  {id:'laws',name:'Theo dõi luật',icon:BookOpen,description:'Văn bản quy phạm pháp luật & phân tích tác động (WF07–09)'},
  {id:'compliance',name:'Kiểm tra tuân thủ',icon:ClipboardCheck,description:'Checklist tuân thủ & đối chiếu tiêu chí pháp lý (WF10)'},
  {id:'deadlines',name:'Thời hạn & Nghĩa vụ',icon:CalendarClock,description:'Theo dõi hạn hợp đồng, tiến độ bàn giao & thanh toán (WF11)'},
  {id:'reports',name:'Cảnh báo & Báo cáo',icon:ShieldAlert,description:'Tổng hợp cảnh báo rủi ro, thời hạn & xuất báo cáo (WF12)'},
  {id:'workflows',name:'Chức năng & workflow',icon:GitBranch,description:'Phạm vi phát triển của 12 workflow'},
  {id:'team',name:'Thành viên',icon:Users,description:'Phân công và cách phối hợp'},
  {id:'settings',name:'Cài đặt',icon:Settings,description:'Thông tin môi trường bản nền'}
];

const current=computed(()=>nav.find(n=>n.id===view.value) || nav[0]);
let toastTimer;const calendarTimer=setInterval(()=>today.value=todayVN(),30000);onUnmounted(()=>{clearInterval(calendarTimer);clearTimeout(toastTimer)});
function notify(message){toast.value=message;clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.value='',4000)}
function navigate(id){view.value=id;menu.value=false}
function createContract(){editing.value={title:'',partner:'',type:'Dịch vụ',stage:'draft',start:'',end:'',content:''};menu.value=false}
function persist(next){try{localStorage.setItem(storageKey,JSON.stringify(next));contracts.value=next;warning.value='';return true}catch{notify('Không lưu được trên trình duyệt. Hãy kiểm tra dung lượng hoặc quyền lưu dữ liệu.');return false}}
function saveContract(c){const next=c.id?contracts.value.map(row=>row.id===c.id?c:row):[{...c,id:generateUUID()},...contracts.value];if(persist(next)){editing.value=null;notify('Đã lưu hợp đồng demo trên trình duyệt này.')}}
function resetDemo(){if(confirm('Khôi phục bộ demo ban đầu? Các hợp đồng demo bạn đã tạo trên trình duyệt này sẽ được thay thế.')){if(persist(structuredClone(demoContracts)))notify('Đã khôi phục dữ liệu demo.')}}
</script>

<template><div class="app-shell"><button v-if="menu" class="sidebar-overlay" aria-label="Đóng menu" @click="menu=false"></button><aside class="sidebar" :class="{open:menu}"><a class="brand" href="#" @click.prevent="navigate('overview')"><span><Scale :size="25" /></span>legalflow<span class="brand-dot">.</span></a><div class="workspace"><span class="workspace-symbol">LF</span><div><b>Không gian nhóm</b><small>LEGAL & COMPLIANCE</small></div><button class="icon-button mobile-close" aria-label="Đóng menu" @click="menu=false"><X :size="18" /></button></div><span class="nav-label">KHÔNG GIAN LÀM VIỆC</span><nav aria-label="Điều hướng chính"><button v-for="item in nav" :key="item.id" :class="{active:view===item.id}" :aria-current="view===item.id?'page':undefined" @click="navigate(item.id)"><component :is="item.icon" :size="19" /><span>{{item.name}}</span><span v-if="item.id==='contracts'" class="nav-count">{{contracts.length}}</span></button></nav><div class="sidebar-bottom"><div class="build-note"><GitBranch :size="21" /><b>Xây dựng từ nền tảng.</b><p>4 thành viên, 12 workflow.<br>Cùng hiểu từng bước xử lý.</p><button class="text-button" @click="navigate('team')">Xem phân công <ArrowUpRight :size="15" /></button></div><div class="profile"><span class="avatar">Đ</span><div><b>Đạt · Nhóm trưởng</b><small>Thông tin minh họa · chưa đăng nhập</small></div></div></div></aside><main><header class="topbar"><div class="breadcrumb"><button class="icon-button mobile-toggle" aria-label="Mở menu" @click="menu=true"><Menu :size="22" /></button><span>Không gian nhóm</span><span>/</span><b>{{current.name}}</b></div><span class="demo-pill"><span class="dot"></span>Giao diện demo</span></header><div class="main-content"><div class="page-heading"><div><span class="eyebrow">LEGALFLOW / TEAM WORKSPACE</span><h1>{{current.name}}</h1><p>{{current.description}}</p></div><button v-if="view==='overview'" class="button secondary" @click="navigate('workflows')"><GitBranch :size="17" />12 workflow</button></div><div class="demo-banner"><span class="demo-mark">i</span><span><b>Bản nền giao diện.</b> Dữ liệu demo chỉ lưu trên trình duyệt; chưa kết nối backend, n8n hoặc AI.</span></div><p v-if="warning" class="form-error" role="alert">{{warning}}</p><DocumentUploadPage v-show="view==='upload'" /><DashboardPage v-if="view==='overview'" :contracts="contracts" :today="today" @navigate="navigate" @new="createContract" @open="editing={...$event}" /><ContractsPage v-else-if="view==='contracts'" :contracts="contracts" :today="today" @new="createContract" @open="editing={...$event}" /><ContractStudioPage v-else-if="view==='studio'" /><LegalPage v-else-if="view==='laws'" :contracts="contracts" @open-contract="editing={...$event}" /><CompliancePage v-else-if="view==='compliance'" :contracts="contracts" @navigate="navigate" /><DeadlinesPage v-else-if="view==='deadlines'" :contracts="contracts" :today="today" @open-contract="editing={...$event}" /><ReportsPage v-else-if="view==='reports'" :contracts="contracts" :today="today" @navigate="navigate" /><WorkflowsPage v-else-if="view==='workflows'" @navigate="navigate" /><TeamPage v-else-if="view==='team'" /><SettingsPage v-else-if="view==='settings'" @reset="resetDemo" /><footer><span>LEGALFLOW · BẢN NỀN 0.1</span><span>Đồ án nhóm · Phát triển từng bước</span></footer></div></main><ContractForm v-if="editing" :contract="editing" @close="editing=null" @save="saveContract" /><div v-if="toast" role="status" class="toast">{{toast}}</div></div></template>
