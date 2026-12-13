// Tipos compartilhados pelos conectores da Central de Certidões.
// Arquivos em api/_lib não viram funções serverless na Vercel (prefixo "_").

export type CertStatus =
  | "aguardando"
  | "consultando"
  | "emitida"
  | "negativa"
  | "positiva"
  | "positiva_efeito_negativa"
  | "vencida"
  | "intervencao"
  | "indisponivel"
  | "pendente";

export type Escopo = "federal" | "estadual" | "municipal";

export type Company = {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  municipio: string;
  uf: string;
  codigoIbge: string;
  situacaoCadastral: string;
  dataSituacaoCadastral: string;
  naturezaJuridica: string;
  porte: string;
  simples: { optante: boolean | null; dataOpcao: string; dataExclusao: string; mei: boolean | null } | null;
  inscricoesEstaduais: { inscricao: string; uf: string; ativa: boolean }[];
  fonte: string;
  consultadoEm: string;
};

/** Como o documento é obtido. */
export type Modo =
  | "automatico"   // conector consulta o órgão e recebe o PDF oficial
  | "manual";      // órgão exige CAPTCHA, login gov.br, certificado digital ou taxa

export type CertDefinition = {
  id: string;
  nome: string;
  orgao: string;
  categoria: "Cadastral" | "Fiscal" | "Trabalhista" | "Jurídica" | "Integridade" | "Cadastro";
  escopo: Escopo;
  modo: Modo;
  /** Conector que produz o resultado (vários tipos podem compartilhar um conector). */
  conector?: string;
  urlManual?: string;
  /** Motivo exibido quando a emissão exige intervenção humana. */
  motivoManual?: string;
  /** Prazo usual de validade (dias) para sugerir no envio manual. */
  validadeDias?: number;
  opcional?: boolean;
};

export type ConnectorResult = {
  tipo: string;
  status: CertStatus;
  detalhe: string;
  /** PDF oficial em base64 (somente quando recebido do órgão). */
  pdf?: string;
  /** Quando o PDF é o mesmo de outro tipo (ex.: CEIS/CNEP dentro da consolidada TCU). */
  pdfDe?: string;
  sha256?: string;
  emissao?: string;
  validade?: string;
  codigoAutenticidade?: string;
  /** Resultado textual de consultas sem PDF (ex.: opção pelo Simples). */
  consulta?: string;
  urlManual?: string;
  tentativas?: number;
  duracaoMs?: number;
};

export type ConnectorContext = { cnpj: string; company: Company | null; requestId: string };

export type Connector = {
  id: string;
  /** Tipos de certidão que este conector preenche. */
  tipos: string[];
  timeoutMs: number;
  run: (ctx: ConnectorContext) => Promise<ConnectorResult[]>;
};
