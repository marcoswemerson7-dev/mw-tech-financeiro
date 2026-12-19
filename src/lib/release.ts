export const APP_NAME = "MW TECH Control";
export const APP_VERSION = "3.0";
export const RELEASE_DATE = "2026-12-19";

export type ReleaseNote = {
  version: string;
  date: string;
  title: string;
  items: Array<{ type: "novo" | "melhoria" | "correcao"; text: string }>;
};

export const RELEASES: ReleaseNote[] = [
  {
    version: "3.0",
    date: "2026-12-19",
    title: "Experiência móvel refinada",
    items: [
      { type: "correcao", text: "Cartões de armazenamento sem cortes laterais, com valores no formato brasileiro." },
      { type: "novo", text: "Ações rápidas para receitas, despesas, preparação de NFS-e e certidões." },
      { type: "melhoria", text: "Painel móvel compacto, controles de atualização e superfícies neutras." },
    ],
  },
  {
    version: "2.8",
    date: "2026-12-19",
    title: "Início em destaque no aplicativo",
    items: [
      { type: "melhoria", text: "Botão Início central, maior e elevado na barra inferior do celular e tablet, mantendo os demais atalhos." },
    ],
  },
  {
    version: "2.7",
    date: "2026-12-19",
    title: "Painel leve e contas a pagar atualizadas",
    items: [
      { type: "correcao", text: "Contas a pagar hoje consideram apenas despesas pendentes com vencimento no dia, separando pagamentos já realizados." },
      { type: "correcao", text: "Consulta atualizada das despesas e acesso às pendências de todos os meses pelo painel." },
      { type: "melhoria", text: "Interface móvel clara e neutra, com módulos agrupados e cabeçalho discreto." },
    ],
  },
  {
    version: "2.6",
    date: "2026-12-19",
    title: "Experiência de aplicativo no celular e tablet",
    items: [
      { type: "novo", text: "Tela inicial com módulos em grade e navegação inferior fixa em dispositivos móveis." },
      { type: "melhoria", text: "Tipografia nativa do dispositivo, ícones por área e cartões financeiros compactos, com modos claro e escuro." },
      { type: "melhoria", text: "Atalhos internos do painel navegam sem recarregar a página inteira." },
      { type: "correcao", text: "Exibição das iniciais quando a foto do perfil não pode ser carregada." },
    ],
  },
  {
    version: "2.5",
    date: "2026-12-15",
    title: "Visual profissional e central de tecnologia",
    items: [
      { type: "novo", text: "Projetos / Código conectado ao GitHub, com todos os repositórios organizados por categoria." },
      { type: "novo", text: "Central de monitoramento unificada em abas: visão geral, técnico, incidentes, usuários e auditoria." },
      { type: "novo", text: "Tabela padrão com ordenação por coluna, paginação e exportação CSV." },
      { type: "novo", text: "Página de novidades e versão do sistema no rodapé." },
      { type: "melhoria", text: "Painel: meses sem movimento destacados, lançamentos mais legíveis e próximos vencimentos." },
      { type: "melhoria", text: "Gráfico de latência em tempo real com rolagem contínua." },
      { type: "melhoria", text: "Sistemas e órgãos com resumo, filtros, visão em lista e inventário Supabase." },
      { type: "melhoria", text: "Cabeçalhos, estados vazios e botões padronizados em todas as telas." },
      { type: "melhoria", text: "Nova tela de login com a identidade MW TECH." },
    ],
  },
  {
    version: "2.4",
    date: "2026-12-15",
    title: "Novo layout e navegação por departamento",
    items: [
      { type: "novo", text: "Menu no topo por departamento, busca rápida Ctrl K e cartão de navegação lateral." },
      { type: "novo", text: "Relatórios com atalhos de período, busca e gráficos de evolução e por categoria." },
      { type: "melhoria", text: "Design system central, fonte Inter e modo escuro revisado." },
    ],
  },
  {
    version: "2.3",
    date: "2026-12-14",
    title: "Central de Certidões",
    items: [
      { type: "novo", text: "Consulta assistida de certidões por CNPJ com histórico pesquisável." },
      { type: "novo", text: "Emissão oficial TCU com validação de PDF e arquivo privado por CNPJ." },
      { type: "novo", text: "Extensão Chrome MW Certidões e assistente local para Windows." },
      { type: "melhoria", text: "Rascunho de NFS-e para revisão, sem transmissão fiscal." },
    ],
  },
  {
    version: "2.2",
    date: "2026-12-13",
    title: "Google Drive integrado",
    items: [
      { type: "novo", text: "Explorador interno do Drive com pastas, pré-visualização e download." },
      { type: "novo", text: "Pasta de notas fiscais com visualização interna e pesquisa." },
    ],
  },
  {
    version: "2.1",
    date: "2026-12-05",
    title: "Escritório virtual e atualizações",
    items: [
      { type: "novo", text: "Escritório virtual com cena animada e painel de tarefas." },
      { type: "novo", text: "Central manual de atualizações para Prefeitura e Câmara." },
      { type: "melhoria", text: "Monitoramento adaptado para celular e tablet." },
    ],
  },
];

export function formatReleaseDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
