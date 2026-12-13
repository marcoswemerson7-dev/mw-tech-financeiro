export const maxDuration = 60;
type Req = {method?: string; headers: Record<string,string|string[]|undefined>; body?: {cnpj?: string}};
type Res = {setHeader:(k:string,v:string)=>void;status:(n:number)=>Res;json:(x:unknown)=>void};
export default async function handler(req:Req,res:Res) {
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="POST") return res.status(405).json({error:"Método não permitido."});
  const jwt=String(req.headers.authorization||"").replace(/^Bearer\s+/i,"").trim();
  const project=process.env.VITE_APPWRITE_PROJECT_ID;
  const endpoint=process.env.VITE_APPWRITE_ENDPOINT||"https://cloud.appwrite.io/v1";
  if(!jwt||!project) return res.status(401).json({error:"Sessão necessária."});
  try {
    const auth=await fetch(endpoint.replace(/\/$/,"")+"/account",{headers:{"X-Appwrite-Project":project,"X-Appwrite-JWT":jwt},signal:AbortSignal.timeout(10000)});
    if(!auth.ok) return res.status(403).json({error:"Sessão inválida."});
    const cnpj=String(req.body?.cnpj||"");
    const check=(base:string,w:number[])=>{const n=w.reduce((s,x,i)=>s+x*Number(base[i]),0)%11;return n<2?0:11-n;};
    if(!/^\d{14}$/.test(cnpj)||/^(\d)\1+$/.test(cnpj)||check(cnpj,[5,4,3,2,9,8,7,6,5,4,3,2])!==Number(cnpj[12])||check(cnpj,[6,5,4,3,2,9,8,7,6,5,4,3,2])!==Number(cnpj[13])) return res.status(400).json({error:"CNPJ inválido."});
    const upstream=await fetch("https://certidoes-apf.apps.tcu.gov.br/api/rest/publico/certidoes/"+cnpj+"?seEmitirPDF=true",{headers:{Accept:"application/json"},signal:AbortSignal.timeout(45000),redirect:"error"});
    if(!upstream.ok) return res.status(502).json({error:"TCU indisponível ou consulta recusada ("+upstream.status+")."});
    const data=await upstream.json();
    const raw=typeof data.certidaoPDF==="string"?data.certidaoPDF.replace(/^data:application\/pdf;base64,/i,"").replace(/\s/g,""):"";
    if(!raw||raw.length>4000000||!(/^[A-Za-z0-9+/]+={0,2}$/).test(raw)) return res.status(502).json({error:"O TCU não retornou um PDF reconhecido."});
    const bytes=Buffer.from(raw,"base64");
    if(bytes.subarray(0,5).toString()!=="%PDF-") return res.status(502).json({error:"Arquivo retornado não é um PDF válido."});
    if(String(data.cnpj||"").replace(/\D/g,"").padStart(14,"0")!==cnpj) return res.status(502).json({error:"CNPJ da resposta não confere."});
    return res.status(200).json({pdf:raw,razaoSocial:String(data.razaoSocial||""),cnpj});
  } catch {return res.status(503).json({error:"Não foi possível concluir a consulta ao TCU. Tente novamente."});}
}
