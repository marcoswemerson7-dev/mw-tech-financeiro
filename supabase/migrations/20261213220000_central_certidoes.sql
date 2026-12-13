-- Central de Certidões (MW TECH CONTROL)
-- Acesso exclusivo pela Edge Function `mw-certidoes` (service role), que valida o JWT do Appwrite.
-- RLS ligado e nenhuma policy: anon/authenticated não leem nem gravam nada diretamente.
-- Não altera nenhuma tabela existente.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists public.cert_empresas (
  owner_id text not null,
  cnpj char(14) not null check (cnpj ~ '^\d{14}$'),
  razao_social text not null default '',
  nome_fantasia text not null default '',
  municipio text not null default '',
  uf char(2) not null default '',
  codigo_ibge text not null default '',
  dados jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, cnpj)
);

-- Situação atual de cada certidão por empresa (uma linha por owner+cnpj+tipo).
create table if not exists public.cert_documentos (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  owner_email text not null default '',
  cnpj char(14) not null check (cnpj ~ '^\d{14}$'),
  razao_social text not null default '',
  tipo text not null check (tipo ~ '^[a-z0-9_]{2,40}$'),
  nome text not null,
  orgao text not null default '',
  modo text not null default 'manual' check (modo in ('automatico','manual')),
  situacao text not null check (situacao in ('aguardando','consultando','emitida','negativa','positiva','positiva_efeito_negativa','vencida','intervencao','indisponivel','pendente')),
  emissao timestamptz,
  validade date,
  arquivo_path text,
  sha256 char(64),
  codigo_autenticidade text not null default '',
  origem text not null default '' check (origem in ('','automatica','manual','assistida','agendada')),
  detalhe text not null default '',
  consulta text not null default '',
  ultima_consulta timestamptz,
  proxima_verificacao timestamptz,
  periodicidade_dias int not null default 30 check (periodicidade_dias between 1 and 365),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, cnpj, tipo),
  -- Nenhuma situação de certidão emitida sem PDF oficial.
  constraint cert_doc_pdf_obrigatorio check (situacao not in ('emitida','negativa','positiva','positiva_efeito_negativa','vencida') or arquivo_path is not null)
);
create index if not exists cert_documentos_owner_cnpj on public.cert_documentos (owner_id, cnpj);
create index if not exists cert_documentos_proxima on public.cert_documentos (proxima_verificacao) where modo = 'automatico';
create index if not exists cert_documentos_validade on public.cert_documentos (validade) where arquivo_path is not null;

-- Histórico permanente: cada consulta/emissão/renovação; PDFs anteriores nunca são apagados.
create table if not exists public.cert_versoes (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  cnpj char(14) not null,
  tipo text not null,
  situacao text not null,
  detalhe text not null default '',
  arquivo_path text,
  sha256 char(64),
  emissao timestamptz,
  validade date,
  codigo_autenticidade text not null default '',
  origem text not null default '',
  request_id text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists cert_versoes_owner_cnpj on public.cert_versoes (owner_id, cnpj, created_at desc);

-- Notificações exibidas no sino do MW TECH CONTROL.
create table if not exists public.cert_notificacoes (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  cnpj char(14) not null,
  tipo text not null,
  chave text not null,
  nivel text not null default 'info' check (nivel in ('info','atencao','critico')),
  titulo text not null,
  mensagem text not null default '',
  lida boolean not null default false,
  created_at timestamptz not null default now(),
  unique (owner_id, chave)
);
create index if not exists cert_notificacoes_owner on public.cert_notificacoes (owner_id, lida, created_at desc);

-- Configuração interna (token do agendamento diário). Nunca exposta.
create table if not exists public.cert_config (
  id int primary key check (id = 1),
  cron_token text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  -- Preenchida automaticamente pela função mw-certidoes no primeiro acesso (SUPABASE_URL do próprio projeto).
  function_url text,
  updated_at timestamptz not null default now()
);
insert into public.cert_config (id) values (1) on conflict (id) do nothing;

alter table public.cert_empresas enable row level security;
alter table public.cert_documentos enable row level security;
alter table public.cert_versoes enable row level security;
alter table public.cert_notificacoes enable row level security;
alter table public.cert_config enable row level security;
revoke all on public.cert_empresas, public.cert_documentos, public.cert_versoes, public.cert_notificacoes, public.cert_config from anon, authenticated;

-- Bucket privado (somente PDF, até 10 MB). Sem policies: acesso apenas via service role / URL assinada.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('certidoes', 'certidoes', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

-- Verificação diária às 06:17 (Brasília) — renova o que tem integração e gera alertas de vencimento.
select cron.unschedule(jobid) from cron.job where jobname = 'mw-certidoes-diario';
select cron.schedule(
  'mw-certidoes-diario',
  '17 9 * * *',
  $$
  select net.http_post(
    url := c.function_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-token', c.cron_token),
    body := '{"action":"cron"}'::jsonb,
    timeout_milliseconds := 120000
  )
  from public.cert_config c where c.id = 1 and c.function_url is not null;
  $$
);

alter table public.cert_config add column if not exists function_url text;
