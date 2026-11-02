export const todayVN = ()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function statusOf(c,today=todayVN()) {
 if(c.stage==='draft')return {label:'Bản nháp',tone:'neutral'};
 if(!c.end)return {label:'Chưa có ngày kết thúc',tone:'neutral'};
 const days=Math.round((Date.parse(c.end)-Date.parse(today))/86400000);
 if(days<0)return {label:'Đã hết hạn',tone:'danger'};
 if(c.start && c.start>today)return {label:'Chưa đến ngày hiệu lực',tone:'neutral'};
 return days<=30?{label:`Còn ${days} ngày`,tone:'warning'}:{label:'Còn thời hạn',tone:'success'};
}
export const dateLabel = d=>d?d.split('-').reverse().join('/'):'Chưa xác nhận';
