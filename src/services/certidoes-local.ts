// Documentos recebidos guardados NESTE navegador (IndexedDB).
// Garantem visualização e download mesmo com o Supabase indisponível, e permitem arquivar depois.
// Nada sai do navegador por aqui: o arquivamento no Supabase continua em services/certidoes.ts.

export type DocumentoLocal = {
  id: string; cnpj: string; tipo: string; nome: string; pdf: Blob; sha256: string; tamanho: number;
  fonte: string; metodo: string; recebidoEm: string;
  verificacao: { resultado: string; detalhe: string };
  arquivado: boolean; arquivadoEm?: string; requestId?: string;
};

const DB = "mw-certidoes-local";
const STORE = "documentos";

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("Armazenamento local indisponível neste navegador.")); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: "id" });
      store.createIndex("cnpj", "cnpj");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Falha ao abrir o armazenamento local."));
  });
}

async function tx<T>(modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, modo);
      const r = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(r.result);
      t.onerror = () => reject(t.error || r.error);
      t.onabort = () => reject(t.error || new Error("Operação local cancelada."));
    });
  } finally { db.close(); }
}

export const salvarDocumentoLocal = (doc: DocumentoLocal) => tx("readwrite", (s) => s.put(doc)).then(() => doc);
export const obterDocumentoLocal = (id: string) => tx<DocumentoLocal | undefined>("readonly", (s) => s.get(id));
export const removerDocumentoLocal = (id: string) => tx("readwrite", (s) => s.delete(id)).then(() => undefined);

export async function listarDocumentosLocais(cnpj: string): Promise<DocumentoLocal[]> {
  const rows = await tx<DocumentoLocal[]>("readonly", (s) => s.index("cnpj").getAll(cnpj.replace(/\D/g, "")));
  return rows.sort((a, b) => b.recebidoEm.localeCompare(a.recebidoEm));
}

export async function marcarArquivado(id: string) {
  const doc = await obterDocumentoLocal(id);
  if (doc) await salvarDocumentoLocal({ ...doc, arquivado: true, arquivadoEm: new Date().toISOString() });
}
