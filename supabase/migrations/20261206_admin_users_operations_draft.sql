-- Migration aplicada no projeto Supabase wswezvcxfljzcttpqkch em 2026-12-07.
-- Gestão de Usuários / Fase 5 — estrutura aditiva de idempotência.
-- A função admin-users ainda não usa esta tabela para mutações; as mutações permanecem bloqueadas.

create table if not exists public.gm_admin_user_operations (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.usuarios(id) on delete restrict,
  idempotency_key text not null,
  action text not null,
  request_hash text not null,
  status text not null default 'processing'
    check (status in ('processing', 'succeeded', 'failed')),
  target_id uuid null references public.usuarios(id) on delete restrict,
  response jsonb null,
  error_code text null,
  created_at timestamptz not null default now(),
  finished_at timestamptz null,
  constraint gm_admin_user_operations_key_length check (char_length(idempotency_key) between 16 and 128),
  constraint gm_admin_user_operations_action_length check (char_length(action) between 1 and 60),
  constraint gm_admin_user_operations_hash_length check (char_length(request_hash) between 32 and 128),
  constraint gm_admin_user_operations_finished_state check (
    (status = 'processing' and finished_at is null)
    or (status in ('succeeded', 'failed') and finished_at is not null)
  )
);

create unique index if not exists gm_admin_user_operations_actor_key_uidx
  on public.gm_admin_user_operations(actor_id, idempotency_key);

create index if not exists gm_admin_user_operations_created_idx
  on public.gm_admin_user_operations(created_at desc);

alter table public.gm_admin_user_operations enable row level security;

revoke all on public.gm_admin_user_operations from anon, authenticated;
revoke all on public.gm_admin_user_operations from public;

comment on table public.gm_admin_user_operations is
  'Idempotência e resultado sanitizado das operações administrativas de usuários; acesso somente pela fronteira server-side.';
comment on column public.gm_admin_user_operations.request_hash is
  'Hash de payload não sensível; nunca armazenar CPF, senha, token ou resposta bruta do Auth.';
comment on column public.gm_admin_user_operations.response is
  'Somente resposta operacional sanitizada, sem segredo, token, CPF, hash ou auth_user_id.';
