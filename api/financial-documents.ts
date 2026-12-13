// Arquivo financeiro privado; credenciais permanecem exclusivamente no servidor.
export const maxDuration = 60;
const FOLDER_ID = "1rUojDL3fDN9pK253w2FbggCkw_1_4sXe";
const ALLOWED = new Set(["application/pdf", "image/png", "image/jpeg"]);
const MAX_SIZE = 3 * 1024 * 1024;
const MAX_DOWNLOAD = 4 * 1024 * 1024;
const FOLDER_MIME = "application/vnd.google-apps.folder";
type Req = { method?: string; headers: Record<string,string | string[] | undefined>; body?: any; query?: Record<string,string> };
type Res = { setHeader: (k:string,v:string)=>void; status:(n:number)=>Res; json:(x:unknown)=>void; send:(x:Buffer)=>void };
async function authorize(req: Req) {
  const jwt = String(req.headers.authorization || "").replace(/^Bearer\s+/i,"").trim();
  if (!jwt) throw new Error("Faça login no sistema para acessar notas fiscais.");
  const project = process.env.VITE_APPWRITE_PROJECT_ID;
  const endpoint = process.env.VITE_APPWRITE_ENDPOINT || "https://cloud.appwrite.io/v1";
  if (!project) throw new Error("Appwrite não configurado no servidor.");
  const response = await fetch(endpoint.replace(/\/$/,"")+"/account", { headers: { "X-Appwrite-Project": project, "X-Appwrite-JWT": jwt } });
  if (!response.ok) throw new Error("Sessão inválida ou expirada.");
  const user = await response.json();
  const allowed = (process.env.MW_FINANCE_DRIVE_ALLOWED_EMAILS || "").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
  if (!allowed.length) throw new Error("Acesso privado às notas ainda não configurado.");
  if (!allowed.includes(String(user.email || "").toLowerCase())) throw new Error("Acesso às notas fiscais não autorizado.");
}
async function googleToken() {
  const { GOOGLE_DRIVE_CLIENT_ID:id, GOOGLE_DRIVE_CLIENT_SECRET:secret, GOOGLE_DRIVE_REFRESH_TOKEN:refresh } = process.env;
  if (!id || !secret || !refresh) throw new Error("Integração Google Drive pendente: configure GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET e GOOGLE_DRIVE_REFRESH_TOKEN na Vercel.");
  const response = await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:id,client_secret:secret,refresh_token:refresh,grant_type:"refresh_token"})});
  const data = await response.json();
  if(!response.ok || !data.access_token) throw new Error("Não foi possível renovar a autorização do Google Drive.");
  return String(data.access_token);
}
async function scopedFile(token:string,id:string) {
  if(!/^[A-Za-z0-9_-]{10,150}$/.test(id)) throw new Error("Identificador inválido.");
  const seen=new Set<string>();
  async function meta(key:string) {
    const q=new URLSearchParams({fields:"id,name,mimeType,parents,trashed,size",supportsAllDrives:"true"});
    const r=await fetch("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(key)+"?"+q,{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(8000)});
    if(!r.ok) throw new Error("Documento indisponível.");
    const data=await r.json();
    if(data.trashed) throw new Error("Documento indisponível.");
    return data;
  }
  const first=await meta(id);
  let current=first;
  for(let depth=0;depth<20;depth++){
    if(current.id===FOLDER_ID)return first;
    if(seen.has(current.id)||!Array.isArray(current.parents)||current.parents.length!==1)break;
    seen.add(current.id);current=await meta(current.parents[0]);
  }
  throw new Error("Acesso ao documento não autorizado.");
}
export default async function handler(req:Req,res:Res) {
  res.setHeader("Cache-Control","no-store");
  if(req.method !== "GET" && req.method !== "POST") return res.status(405).json({error:"Método não permitido."});
  try {
    await authorize(req);
    const token = await googleToken();
    if(req.method === "GET") {
      const fileId=req.query?.file;
      if(fileId){
        const item=await scopedFile(token,fileId);
        if(item.mimeType===FOLDER_MIME||item.mimeType==="application/vnd.google-apps.shortcut")return res.status(400).json({error:"Tipo de arquivo não suportado."});
        const native=["application/vnd.google-apps.document","application/vnd.google-apps.spreadsheet","application/vnd.google-apps.presentation"].includes(item.mimeType);
        if(!native&&item.mimeType.startsWith("application/vnd.google-apps."))return res.status(400).json({error:"Formato Google não suportado."});
        if(Number(item.size)>MAX_DOWNLOAD)return res.status(413).json({error:"Arquivo acima do limite de 4 MB desta integração."});
        const url="https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(fileId)+(native?"/export?mimeType=application%2Fpdf":"?alt=media&supportsAllDrives=true");
        const upstream=await fetch(url,{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(30000)});
        if(!upstream.ok||!upstream.body)return res.status(502).json({error:"Não foi possível obter o arquivo."});
        const reader=upstream.body.getReader();const chunks:Uint8Array[]=[];let total=0;
        while(true){const part=await reader.read();if(part.done)break;total+=part.value.length;if(total>MAX_DOWNLOAD){await reader.cancel();return res.status(413).json({error:"Arquivo acima do limite de 4 MB desta integração."});}chunks.push(part.value);}
        const type=native?"application/pdf":item.mimeType;
        const safe=["application/pdf","image/png","image/jpeg","image/gif","image/webp"].includes(type);
        res.setHeader("Content-Type",safe?type:"application/octet-stream");
        res.setHeader("X-Content-Type-Options","nosniff");
        res.setHeader("Content-Disposition","attachment");
        return res.status(200).send(Buffer.concat(chunks));
      }
      const folder=req.query?.folder||FOLDER_ID;
      const parent=await scopedFile(token,folder);
      if(parent.mimeType!==FOLDER_MIME)return res.status(400).json({error:"Pasta inválida."});
      const q = new URLSearchParams({q:"'"+folder+"' in parents and trashed = false",fields:"nextPageToken,files(id,name,mimeType,size,createdTime)",pageSize:"100",orderBy:"folder,name",supportsAllDrives:"true",includeItemsFromAllDrives:"true"});
      if(req.query?.page)q.set("pageToken",req.query.page);
      const r=await fetch("https://www.googleapis.com/drive/v3/files?"+q,{headers:{Authorization:"Bearer "+token}});
      const data=await r.json();
      if(!r.ok) throw new Error("Falha ao listar notas fiscais no Google Drive.");
      return res.status(200).json({files:data.files || [],nextPageToken:data.nextPageToken || null});
    }
    const {name,mimeType,data:encoded,folder=FOLDER_ID}=req.body || {};
    const parent=await scopedFile(token,String(folder));
    if(parent.mimeType!==FOLDER_MIME)return res.status(400).json({error:"Pasta inválida."});
    if(typeof name!=="string" || typeof encoded!=="string" || !ALLOWED.has(mimeType)) return res.status(400).json({error:"Envie PDF, PNG ou JPG."});
    const bytes=Buffer.from(encoded,"base64");
    if(!bytes.length || bytes.length>MAX_SIZE) return res.status(400).json({error:"O arquivo deve ter até 3 MB."});
    const safeName=name.replace(/[\\/\u0000-\u001f]/g,"_").slice(0,160);
    const form=new FormData();
    form.append("metadata",new Blob([JSON.stringify({name:safeName,parents:[String(folder)]})],{type:"application/json"}));
    form.append("file",new Blob([bytes],{type:mimeType}),safeName);
    const r=await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink",{method:"POST",headers:{Authorization:"Bearer "+token},body:form});
    if(!r.ok) throw new Error("Não foi possível salvar a nota no Google Drive.");
    const file=await r.json();
    return res.status(201).json({file});
  } catch(e:any) { const msg=String(e?.message || "Falha na integração."); res.status(/autorizado|Sessão|login/.test(msg)?403:503).json({error:msg}); }
}
