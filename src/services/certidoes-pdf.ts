// Utilitários de PDF/ZIP carregados sob demanda (não pesam no carregamento inicial).

export type PdfEntry = { name: string; bytes: Uint8Array };

const safe = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.-]+/g, "_").replace(/_+/g, "_").slice(0, 90);

export function fileName(cnpj: string, nome: string, emissao?: string) {
  return `${safe(nome)}_${cnpj}${emissao ? "_" + emissao.slice(0, 10) : ""}.pdf`;
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** ZIP com todos os PDFs + manifesto com SHA-256 para conferência. */
export async function buildZip(entries: PdfEntry[], manifest: string) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const used = new Set<string>();
  for (const e of entries) {
    let name = e.name;
    for (let i = 2; used.has(name); i++) name = e.name.replace(/\.pdf$/, `_${i}.pdf`);
    used.add(name);
    zip.file(name, e.bytes);
  }
  zip.file("MANIFESTO.txt", manifest);
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}

/** Une os PDFs em um único arquivo, na ordem recebida. PDFs idênticos (mesmo hash) entram uma vez. */
export async function mergePdfs(entries: PdfEntry[]) {
  const { PDFDocument } = await import("pdf-lib");
  const out = await PDFDocument.create();
  for (const e of entries) {
    const src = await PDFDocument.load(e.bytes, { ignoreEncryption: true });
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }
  const bytes = await out.save();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}
