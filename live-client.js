(()=>{
const base='https://watan-race-live.onrender.com';
const panel=document.createElement('details');panel.open=true;
panel.innerHTML='<summary>🔴 ربط بث تيك توك</summary><section><input id="ttUser" placeholder="اسم حساب تيك توك"><button id="ttConnect">اتصال</button><button id="ttStop" disabled>فصل</button><p id="ttStatus">غير متصل — الربط التجريبي غير رسمي</p><p>أدخل معرّف كل هدية من تيك توك ضمن إعدادات الهدايا. الهدايا غير المربوطة لا تُحتسب.</p></section>';
document.querySelector('details').before(panel);
let source=null,session=null;
const status=m=>document.getElementById('ttStatus').textContent=m;
function ids(){try{return JSON.parse(localStorage.getItem('wrGiftIds')||'{}')}catch{return {}}}
function addIds(){document.querySelectorAll('#giftSettings > .team').forEach((group,j)=>{group.querySelectorAll('.giftrow').forEach((row,i)=>{if(row.querySelector('.ttGiftId'))return;const field=document.createElement('input');field.className='ttGiftId';field.placeholder='Gift ID';field.value=ids()[i]||'';field.onchange=()=>{const all=ids();all[i]=field.value.trim();localStorage.setItem('wrGiftIds',JSON.stringify(all));addIds()};row.append(field)})})}
new MutationObserver(addIds).observe(document.getElementById('giftSettings'),{childList:true});
addIds();
document.getElementById('ttConnect').onclick=async()=>{
 const button=document.getElementById('ttConnect');button.disabled=true;status('جاري الاتصال...');
 try{const response=await fetch(base+'/connect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:document.getElementById('ttUser').value})});const data=await response.json();if(!response.ok)throw Error(data.error||'فشل الاتصال');session=data;source=new EventSource(base+'/events?username='+encodeURIComponent(data.username)+'&token='+encodeURIComponent(data.token));source.addEventListener('status',e=>status(JSON.parse(e.data).message));source.addEventListener('gift',e=>{const d=JSON.parse(e.data);const index=Object.entries(ids()).find(([,id])=>id===d.giftId)?.[0];if(index===undefined)return;const team=config.giftGroups.findIndex(g=>g.includes(Number(index)));if(team<0||team>=teams.length)return;const fan=document.getElementById('fanName');const previous=fan.value;fan.value=d.fan;gift(team,config.values[Number(index)]*Math.max(1,d.count));fan.value=previous;status(d.fan+' دعم '+teams[team].name)});source.onerror=()=>{status('انقطع الاتصال');source.close();button.disabled=false;document.getElementById('ttStop').disabled=true};document.getElementById('ttStop').disabled=false}catch(e){status(e.message);button.disabled=false}
};
document.getElementById('ttStop').onclick=()=>{source?.close();source=null;session=null;document.getElementById('ttConnect').disabled=false;document.getElementById('ttStop').disabled=true;status('تم فصل الاتصال')};
})();