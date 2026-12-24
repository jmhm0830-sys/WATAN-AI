const express=require('express');
const {TikTokLiveConnection,WebcastEvent}=require('tiktok-live-connector');
const app=express();
app.use(express.json({limit:'2kb'}));
const sessions=new Map();
const allowed=process.env.CLIENT_ORIGIN||'https://watan-race.onrender.com';
app.use((req,res,next)=>{res.setHeader('Access-Control-Allow-Origin',allowed);res.setHeader('Access-Control-Allow-Headers','Content-Type');res.setHeader('Access-Control-Allow-Methods','GET,POST,DELETE,OPTIONS');if(req.method==='OPTIONS')return res.sendStatus(204);next()});
app.get('/health',(req,res)=>res.json({ok:true}));
app.post('/connect',async(req,res)=>{
 const username=String(req.body.username||'').replace(/^@/,'').toLowerCase();
 if(!/^[a-z0-9._]{2,24}$/.test(username))return res.status(400).json({error:'اسم حساب غير صالح'});
 if(req.get('origin')&&req.get('origin')!==allowed)return res.sendStatus(403);
 if(sessions.has(username))return res.status(409).json({error:'الحساب متصل بالفعل'});
 if(sessions.size>=20)return res.status(429).json({error:'الخادم مشغول'});
 const token=require('crypto').randomBytes(24).toString('hex');
 const conn=new TikTokLiveConnection(username);
 const session={conn,token,client:null,seen:new Map()};sessions.set(username,session);
 const send=(event,data)=>{if(session.client)session.client.write('event: '+event+'\ndata: '+JSON.stringify(data)+'\n\n')};
 conn.on(WebcastEvent.GIFT,d=>{if(d.giftType===1&&!d.repeatEnd)return;const key=String(d.msgId||d.groupId||'');const now=Date.now();for(const [k,t] of session.seen)if(now-t>300000)session.seen.delete(k);if(key&&session.seen.has(key))return;if(key)session.seen.set(key,now);send('gift',{giftId:String(d.giftId),name:String(d.gift?.name||d.giftName||''),diamonds:Number(d.diamondCount||d.gift?.diamondCount||0),count:Number(d.repeatCount||1),fan:String(d.user?.nickname||d.user?.uniqueId||'داعم'),avatar:String(d.user?.profilePictureUrl||'')})});
 conn.on('disconnected',()=>{send('status',{message:'انقطع اتصال تيك توك'});sessions.delete(username)});
 conn.on('error',()=>send('status',{message:'خطأ في اتصال تيك توك'}));
 try{await conn.connect();res.json({username,token})}catch(e){sessions.delete(username);res.status(502).json({error:'تعذر الاتصال بالبث. تأكد أن الحساب يبث الآن.'})}
});
app.get('/events',(req,res)=>{const s=sessions.get(req.query.username);if(!s||s.token!==req.query.token)return res.sendStatus(403);if(s.client)return res.sendStatus(409);res.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});res.flushHeaders();s.client=res;res.write('event: status\ndata: {"message":"متصل بالبث"}\n\n');const timer=setInterval(()=>res.write(': keepalive\n\n'),15000);req.on('close',()=>{clearInterval(timer);s.client=null;sessions.delete(req.query.username);s.conn.disconnect()})});
app.listen(process.env.PORT||3000);