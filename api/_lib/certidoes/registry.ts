import { resolveCatalog, type ResolvedDefinition } from "./catalog.js";
import { audit, mapLimit, UpstreamError } from "./http.js";
import { cadastroConnector } from "./connectors/cadastro.js";
import { tcuConnector } from "./connectors/tcu.js";
import type { Company, Connector, ConnectorResult } from "./types.js";

/** Conectores ativos. Para um órgão novo, crie o módulo em ./connectors e registre aqui. */
export const CONNECTORS: Record<string, Connector> = {
  [tcuConnector.id]: tcuConnector,
  [cadastroConnector.id]: cadastroConnector,
};

const MAX_CONCURRENCY = 3;

/** Resultado para tipos sem conector: nunca "emitida" sem PDF. */
function manualResult(def: ResolvedDefinition): ConnectorResult {
  return {
    tipo: def.id,
    status: def.implantado ? "intervencao" : "pendente",
    detalhe: def.motivoManual || "Emissão manual no portal oficial.",
    urlManual: def.urlManual,
  };
}

async function runConnector(connector: Connector, cnpj: string, company: Company | null, requestId: string): Promise<ConnectorResult[]> {
  const started = Date.now();
  try {
    const results = await Promise.race([
      connector.run({ cnpj, company, requestId }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new UpstreamError("Tempo limite do conector excedido.")), connector.timeoutMs)),
    ]);
    audit("connector_ok", { requestId, connector: connector.id, ms: Date.now() - started, results: results.map((r) => ({ tipo: r.tipo, status: r.status, sha256: r.sha256 })) });
    return results;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha no conector.";
    audit("connector_error", { requestId, connector: connector.id, ms: Date.now() - started, error: message });
    return connector.tipos.map((tipo) => ({
      tipo,
      status: "indisponivel" as const,
      detalhe: `Serviço indisponível: ${message} Tente novamente em instantes.`,
      duracaoMs: Date.now() - started,
    }));
  }
}

/**
 * Emite os tipos pedidos (ou todos): agrupa por conector, executa em fila com
 * concorrência limitada e completa os tipos manuais com o motivo da intervenção.
 */
export async function emit(cnpj: string, company: Company | null, tipos: string[] | null, requestId: string): Promise<ConnectorResult[]> {
  const defs = resolveCatalog(company).filter((d) => !tipos || tipos.includes(d.id));
  const connectorIds = [...new Set(defs.map((d) => d.conector).filter((id): id is string => Boolean(id && CONNECTORS[id])))];
  const batches = await mapLimit(connectorIds, MAX_CONCURRENCY, (id) => runConnector(CONNECTORS[id], cnpj, company, requestId));
  const byTipo = new Map<string, ConnectorResult>();
  for (const result of batches.flat()) byTipo.set(result.tipo, result);

  const selected = defs.map((def) => {
    const produced = byTipo.get(def.id);
    if (!produced) return manualResult(def);
    return { ...produced, urlManual: produced.urlManual || def.urlManual };
  });
  // CEIS/CNEP reutilizam o PDF consolidado. Inclua o documento de origem mesmo na emissão individual.
  for (const result of [...selected]) {
    if (!result.pdfDe || selected.some((x) => x.tipo === result.pdfDe)) continue;
    const source = byTipo.get(result.pdfDe);
    if (source?.pdf) selected.unshift(source);
  }
  return selected;
}
