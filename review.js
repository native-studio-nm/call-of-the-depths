const ORIGIN='https://native-studio-nm.github.io';
const APK_URL=ORIGIN+'/call-of-the-depths/call-of-the-depths-v3.2.apk';
const APK_BYTES=13291144;
const common={'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'authorization, content-type','Access-Control-Expose-Headers':'x-apk-bytes','Vary':'Origin','X-Content-Type-Options':'nosniff'};
const j=(status,value)=>Response.json(value,{status,headers:common});
const FROM='FROM feedback';
async function key(token){const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));return Array.from(new Uint8Array(h),b=>b.toString(16).padStart(2,'0')).join('');}
function tokenOf(req){const s=req.headers.get('Authorization')||'';const match=/^Bearer ([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/.exec(s);return match?.[1]||'';}
async function smallJson(req){if(!req.body)return undefined;const reader=req.body.getReader(), chunks=[];let count=0;for(;;){const part=await reader.read();if(part.done)break;count+=part.value.byteLength;if(count>4096){await reader.cancel();return undefined;}chunks.push(part.value);}try{return JSON.parse(await new Blob(chunks).text());}catch{return undefined;}}
async function serve(req,env){
 if(req.headers.get('Origin')!==ORIGIN)return j(403,{error:'origin'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:common});
 const url=new URL(req.url), token=tokenOf(req);
 if(url.pathname==='/start'&&req.method==='POST')return j(200,{token:token||crypto.randomUUID()});
 if(!token)return j(403,{error:'download_required'});
 const hash=await key(token), db=env.REVIEWS;
 if(url.pathname==='/apk'&&req.method==='GET'){
  const src=await fetch(APK_URL,{redirect:'error',headers:{Accept:'application/vnd.android.package-archive'}});
  if(src.status!==200||!src.body||!/^application\/(vnd\.android\.package-archive|octet-stream)\b/i.test(src.headers.get('content-type')||''))return j(502,{error:'app_unavailable'});
  let total=0;
  const stream=src.body.pipeThrough(new TransformStream({transform(chunk,c){total+=chunk.byteLength;if(total>APK_BYTES)throw Error('length');c.enqueue(chunk);},async flush(){if(total!==APK_BYTES)throw Error('length');await db.prepare('INSERT INTO feedback (receipt,downloaded_at) VALUES (?,?) ON CONFLICT(receipt) DO NOTHING').bind(hash,Date.now()).run();}}));
  return new Response(stream,{headers:{...common,'Content-Type':'application/vnd.android.package-archive','X-APK-Bytes':String(APK_BYTES),'Content-Disposition':'attachment; filename="call-of-the-depths-v3.2.apk"'}});
 }
 if(url.pathname!=='/reviews')return j(404,{error:'not_found'});
 const mine=await db.prepare('SELECT stars, comment, updated_at '+FROM+' WHERE receipt=?').bind(hash).first();
 if(!mine)return j(403,{error:'download_required'});
 if(req.method==='GET'){
  const after=url.searchParams.get('after');
  if(after&&!/^\d{1,14}:\d{1,15}$/.test(after))return j(400,{error:'invalid_cursor'});
  const limit=after?50:10, cursor=after?.split(':').map(Number);
  const columns='SELECT rowid AS id, comment, posted_at '+FROM;
  const statement=after?db.prepare(columns+" WHERE hidden=0 AND comment<>'' AND (posted_at<? OR (posted_at=? AND rowid<?)) ORDER BY posted_at DESC,rowid DESC LIMIT ?").bind(cursor[0],cursor[0],cursor[1],limit+1):db.prepare(columns+" WHERE hidden=0 AND comment<>'' ORDER BY posted_at DESC,rowid DESC LIMIT ?").bind(limit+1);
  const [{results:rows},{results:[stats]}]=await db.batch([statement,db.prepare('SELECT COUNT(stars) AS count, AVG(stars) AS average '+FROM+' WHERE hidden=0 AND stars IS NOT NULL')]);
  const show=rows.slice(0,limit), last=show.at(-1);
  return j(200,{count:stats.count,average:stats.average,comments:show.map(r=>({comment:r.comment})),next:rows.length>limit?`${last.posted_at}:${last.id}`:'',mine:{stars:mine.stars,comment:mine.comment}});
 }
 if(req.method==='POST'){
  if(!(req.headers.get('content-type')||'').startsWith('application/json'))return j(415,{error:'json_required'});
  const input=await smallJson(req);if(!input||typeof input!=='object'||typeof input.comment!=='string'||!Number.isInteger(input.stars)||input.stars<0||input.stars>5)return j(400,{error:'invalid_review'});
  const text=input.comment.trim(), stars=input.stars||null;
  if(text.length>500||(!text&&!stars))return j(400,{error:'invalid_review'});
  const now=Date.now();
  const result=await db.prepare("UPDATE feedback SET stars=?,comment=?,posted_at=CASE WHEN ?<>'' THEN COALESCE(posted_at,?) ELSE NULL END,updated_at=? WHERE receipt=? AND (updated_at IS NULL OR updated_at<?)").bind(stars,text,text,now,now,hash,now-15000).run();
  if(!result.meta.changes)return j(429,{error:'retry_soon'});
  return j(200,{saved:true});
 }
 return j(405,{error:'method'});
}
export default {async fetch(req,env){try{return await serve(req,env);}catch{return j(503,{error:'unavailable'});}}};
