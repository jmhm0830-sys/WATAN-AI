const $=s=>document.querySelector(s);
const messagesEl=$("#messages"), welcome=$("#welcome"), promptEl=$("#prompt"), composer=$("#composer"), modeNote=$("#modeNote");
let mode="chat",history=[];
const labels={chat:"المحادثة الذكية",image:"إنشاء صورة",video:"إنشاء فيديو"};
function addMessage(role,text,extra){welcome.classList.add("hidden");const el=document.createElement("div");el.className="message "+role;el.textContent=text||"";if(extra?.image){const img=document.createElement("img");img.src=extra.image;img.alt="صورة تم إنشاؤها";el.appendChild(img)}messagesEl.appendChild(el);el.scrollIntoView({behavior:"smooth",block:"end"});return el}
function setMode(next){mode=next;document.querySelectorAll(".tool").forEach(b=>b.classList.toggle("active",b.dataset.mode===mode));modeNote.textContent=labels[mode];promptEl.placeholder=mode==="chat"?"اكتب رسالتك هنا...":mode==="image"?"صف الصورة التي تريد إنشاءها...":"صف الفيديو الذي تريد إنشاءه...";$("#sidebar").classList.remove("open")}
document.querySelectorAll(".tool").forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.mode)));
$("#menuBtn").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));
$("#newChat").addEventListener("click",()=>{history=[];messagesEl.replaceChildren();welcome.classList.remove("hidden");setMode("chat")});
document.querySelectorAll("[data-prompt]").forEach(b=>b.addEventListener("click",()=>{promptEl.value=b.dataset.prompt;promptEl.focus()}));
promptEl.addEventListener("input",()=>{promptEl.style.height="auto";promptEl.style.height=Math.min(promptEl.scrollHeight,150)+"px"});
async function post(url,body){const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw new Error(d.error||"حدث خطأ غير متوقع.");return d}
composer.addEventListener("submit",async e=>{e.preventDefault();const text=promptEl.value.trim();if(!text)return;promptEl.value="";promptEl.style.height="auto";addMessage("user",text);const wait=addMessage("ai","جارٍ العمل...");const send=$(".send");send.disabled=true;
try{if(mode==="chat"){history.push({role:"user",content:text});const d=await post("/api/chat",{messages:history});history.push({role:"assistant",content:d.text});wait.textContent=d.text||"لم يصل رد."}
else if(mode==="image"){const d=await post("/api/images",{prompt:text});wait.textContent=d.image?"تم إنشاء الصورة:": "لم يتم إرجاع صورة.";if(d.image){const img=document.createElement("img");img.src=d.image;img.alt=text;wait.appendChild(img)}}
else{const d=await post("/api/video",{prompt:text});wait.textContent=d.url?"تم إرسال طلب الفيديو: "+d.url:JSON.stringify(d,null,2)}}
catch(err){wait.textContent=err.message;wait.classList.add("error")}finally{send.disabled=false;promptEl.focus()}});
