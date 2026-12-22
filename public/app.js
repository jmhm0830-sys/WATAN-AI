const $=s=>document.querySelector(s);
const messagesEl=$("#messages"),welcome=$("#welcome"),promptEl=$("#prompt"),composer=$("#composer"),modeNote=$("#modeNote");
let mode="chat",history=[],authMode="register",pendingEmail="";
const labels={chat:"المحادثة الذكية",image:"إنشاء صورة",video:"إنشاء فيديو"};
async function api(url,body){const r=await fetch(url,{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(body||{})});const d=await r.json();if(!r.ok)throw new Error(d.error||"حدث خطأ غير متوقع.");return d}
function authView(next){authMode=next;const title={register:"أنشئ حسابك",login:"تسجيل الدخول",verify:"تأكيد بريدك الإلكتروني",forgot:"استعادة كلمة المرور",reset:"تعيين كلمة مرور جديدة"};const subtitle={register:"سجّل ببريدك الإلكتروني الحقيقي للبدء.",login:"أهلاً بعودتك إلى WATAN AI.",verify:"أدخل الرمز المكوّن من 6 أرقام الذي أرسلناه إلى بريدك.",forgot:"سنرسل رمز استعادة إلى بريدك الإلكتروني.",reset:"أدخل رمز الاستعادة وكلمة المرور الجديدة."};$("#authTitle").textContent=title[next];$("#authSubtitle").textContent=subtitle[next];$("#nameField").classList.toggle("hidden",next!=="register");$("#passwordField").classList.toggle("hidden",!["register","login"].includes(next));$("#codeField").classList.toggle("hidden",!["verify","reset"].includes(next));$("#newPasswordField").classList.toggle("hidden",next!=="reset");$("#authSubmit").textContent={register:"إنشاء حساب وإرسال الرمز",login:"دخول",verify:"تأكيد الحساب",forgot:"إرسال رمز الاستعادة",reset:"حفظ كلمة المرور الجديدة"}[next];$("#authLinks").classList.toggle("hidden",next==="verify"||next==="reset");$("#authMessage").textContent="";$("#authPassword").autocomplete=next==="login"?"current-password":"new-password";$("#authCode").value="";}
function authError(message){$("#authMessage").textContent=message;$("#authMessage").classList.add("error")}
document.querySelectorAll("[data-auth-mode]").forEach(b=>b.addEventListener("click",()=>authView(b.dataset.authMode)));
$("#authForm").addEventListener("submit",async e=>{e.preventDefault();const email=$("#authEmail").value.trim().toLowerCase();const message=$("#authMessage");const btn=$("#authSubmit");btn.disabled=true;message.classList.remove("error");message.textContent="جارٍ التنفيذ...";
try{
if(authMode==="register"){const d=await api("/api/auth/register",{name:$("#authName").value,email,password:$("#authPassword").value});pendingEmail=email;authView("verify");$("#authEmail").value=email;$("#authMessage").textContent=d.message;}
else if(authMode==="login"){const d=await api("/api/auth/login",{email,password:$("#authPassword").value});enterApp(d.user);}
else if(authMode==="verify"){const d=await api("/api/auth/verify",{email:pendingEmail||email,code:$("#authCode").value});enterApp(d.user);}
else if(authMode==="forgot"){await api("/api/auth/forgot",{email});pendingEmail=email;authView("reset");$("#authEmail").value=email;$("#authMessage").textContent="إذا كان البريد مسجلاً، سيصلك رمز الاستعادة.";}
else if(authMode==="reset"){const d=await api("/api/auth/reset",{email:pendingEmail||email,code:$("#authCode").value,password:$("#authNewPassword").value});authView("login");$("#authEmail").value=email;$("#authMessage").textContent=d.message;}
}catch(err){authError(err.message)}finally{btn.disabled=false}});
function enterApp(user){$("#authScreen").classList.add("hidden");$("#app").classList.remove("hidden");$("#userLabel").textContent=user?.name||user?.email||"حسابك";}
async function checkSession(){try{const r=await fetch("/api/auth/me",{credentials:"same-origin"});const d=await r.json();if(d.user)enterApp(d.user);else authView("register")}catch{authView("register")}}
$("#logoutBtn").addEventListener("click",async()=>{await api("/api/auth/logout");history=[];messagesEl.replaceChildren();$("#app").classList.add("hidden");$("#authScreen").classList.remove("hidden");authView("login")});
const addMessage=(role,text)=>{welcome.classList.add("hidden");const el=document.createElement("div");el.className="message "+role;el.textContent=text||"";messagesEl.appendChild(el);el.scrollIntoView({behavior:"smooth",block:"end"});return el};
function setMode(next){mode=next;document.querySelectorAll(".tool").forEach(b=>b.classList.toggle("active",b.dataset.mode===mode));modeNote.textContent=labels[mode];promptEl.placeholder=mode==="chat"?"اكتب رسالتك هنا...":mode==="image"?"صف الصورة التي تريد إنشاءها...":"صف الفيديو الذي تريد إنشاءه...";$("#sidebar").classList.remove("open")}
document.querySelectorAll(".tool").forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.mode)));
$("#menuBtn").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));
$("#newChat").addEventListener("click",()=>{history=[];messagesEl.replaceChildren();welcome.classList.remove("hidden");setMode("chat")});
document.querySelectorAll("[data-prompt]").forEach(b=>b.addEventListener("click",()=>{promptEl.value=b.dataset.prompt;promptEl.focus()}));
promptEl.addEventListener("input",()=>{promptEl.style.height="auto";promptEl.style.height=Math.min(promptEl.scrollHeight,150)+"px"});
composer.addEventListener("submit",async e=>{e.preventDefault();const text=promptEl.value.trim();if(!text)return;promptEl.value="";promptEl.style.height="auto";addMessage("user",text);const wait=addMessage("ai","جارٍ العمل...");const send=$(".send");send.disabled=true;
try{if(mode==="chat"){history.push({role:"user",content:text});const d=await api("/api/chat",{messages:history});history.push({role:"assistant",content:d.text});wait.textContent=d.text||"لم يصل رد."}
else if(mode==="image"){const d=await api("/api/images",{prompt:text});wait.textContent="تم إنشاء الصورة:";if(d.image){const img=document.createElement("img");img.src=d.image;img.alt=text;img.style.maxWidth="100%";img.style.display="block";img.style.marginTop="10px";wait.appendChild(img)}}
else{const d=await api("/api/video",{prompt:text});wait.textContent=d.url?"تم إرسال طلب الفيديو: "+d.url:JSON.stringify(d,null,2)}}
catch(err){wait.textContent=err.message;wait.classList.add("error")}finally{send.disabled=false;promptEl.focus()}});
checkSession();