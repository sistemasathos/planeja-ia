-- Separa o nome da secretaria, a unidade orçamentária e a dotação
-- sem apagar coluna de secretarias e sem trocar contratos.secretaria_id.
-- Linha sem código permanece não mapeada. Nenhum código é inventado.
-- backfill_dominio_orcamentario pode rodar de novo.

create or replace function public.nome_secretaria(p_nome text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when btrim(split_part(coalesce(p_nome, ''), ' - ', 1)) <> ''
      then btrim(split_part(coalesce(p_nome, ''), ' - ', 1))
    else nullif(btrim(coalesce(p_nome, '')), '')
  end;
$$;

create or replace function public.chave_nome_secretaria(p_nome text)
returns text
language sql
immutable
set search_path = public
as $$
  select nullif(
    upper(btrim(regexp_replace(coalesce(public.nome_secretaria(p_nome), ''), '[[:space:]]+', ' ', 'g'))),
    ''
  );
$$;

revoke all on function public.nome_secretaria(text) from public, anon, authenticated;
revoke all on function public.chave_nome_secretaria(text) from public, anon, authenticated;

create table public.cadastro_secretarias (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  nome_chave text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cadastro_secretarias_nome_preenchido check (btrim(nome) <> ''),
  constraint cadastro_secretarias_chave_preenchida check (btrim(nome_chave) <> '')
);

create table public.unidades_orcamentarias (
  id uuid primary key default gen_random_uuid(),
  cadastro_secretaria_id uuid not null references public.cadastro_secretarias(id),
  m2a_uo_id text not null,
  m2a_orgao_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint unidades_orcamentarias_uo_preenchida check (btrim(m2a_uo_id) <> ''),
  constraint unidades_orcamentarias_cadastro_uo unique (cadastro_secretaria_id, m2a_uo_id)
);

create table public.dotacoes (
  id uuid primary key default gen_random_uuid(),
  secretaria_id uuid not null unique references public.secretarias(id) on delete cascade,
  cadastro_secretaria_id uuid references public.cadastro_secretarias(id),
  unidade_orcamentaria_id uuid references public.unidades_orcamentarias(id),
  origem text not null default 'secretarias',
  texto text,
  complemento_nome text,
  sigla text,
  numero integer,
  m2a_dot_id text,
  m2a_dot_orgao_id text,
  m2a_fiscal_codigo text,
  m2a_gestor_codigo text,
  m2a_ref_coluna integer,
  mapeada boolean generated always as (
    cadastro_secretaria_id is not null
    and unidade_orcamentaria_id is not null
    and m2a_dot_id is not null
    and btrim(m2a_dot_id) <> ''
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dotacoes_origem_secretarias check (origem = 'secretarias')
);

create index dotacoes_cadastro_idx on public.dotacoes (cadastro_secretaria_id);
create index dotacoes_unidade_idx on public.dotacoes (unidade_orcamentaria_id);

create table public.dominio_pendencias (
  id uuid primary key default gen_random_uuid(),
  secretaria_id uuid not null references public.secretarias(id) on delete cascade,
  classe text not null,
  detalhe text,
  atualizado_em timestamptz not null default now(),
  constraint dominio_pendencias_classe check (
    classe in ('sem_nome', 'sem_uo', 'sem_dotacao', 'orgao_divergente')
  ),
  constraint dominio_pendencias_secretaria_classe unique (secretaria_id, classe)
);

comment on table public.cadastro_secretarias is
  'Nome da secretaria usado no filtro. Uma linha por nome, sem sigla e sem dotação.';
comment on table public.unidades_orcamentarias is
  'Unidade orçamentária de uma secretaria. Só existe quando secretarias.m2a_uo_id está preenchido.';
comment on table public.dotacoes is
  'Uma dotação por secretarias.id. secretaria_id é a origem. Contratos continuam apontando para secretarias.';
comment on column public.dotacoes.secretaria_id is
  'Identificador da linha de origem em secretarias.';
comment on table public.dominio_pendencias is
  'Relatório do backfill. sem_nome, sem_uo, sem_dotacao e orgao_divergente não recebem código inventado.';

revoke all on table public.cadastro_secretarias from public, anon, authenticated;
revoke all on table public.unidades_orcamentarias from public, anon, authenticated;
revoke all on table public.dotacoes from public, anon, authenticated;
revoke all on table public.dominio_pendencias from public, anon, authenticated;

grant select, insert, update, delete on public.cadastro_secretarias to authenticated;
grant select, insert, update, delete on public.unidades_orcamentarias to authenticated;
grant select, insert, update, delete on public.dotacoes to authenticated;
grant select on public.dominio_pendencias to authenticated;
grant all on public.cadastro_secretarias to service_role;
grant all on public.unidades_orcamentarias to service_role;
grant all on public.dotacoes to service_role;
grant all on public.dominio_pendencias to service_role;

alter table public.cadastro_secretarias enable row level security;
alter table public.unidades_orcamentarias enable row level security;
alter table public.dotacoes enable row level security;
alter table public.dominio_pendencias enable row level security;

create policy cadastro_secretarias_select
  on public.cadastro_secretarias
  for select
  to authenticated
  using (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'gestor'::public.app_role)
    or public.has_role(auth.uid(), 'operador'::public.app_role)
  );

create policy cadastro_secretarias_insert
  on public.cadastro_secretarias
  for insert
  to authenticated
  with check (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'gestor'::public.app_role)
  );

create policy cadastro_secretarias_update
  on public.cadastro_secretarias
  for update
  to authenticated
  using (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'gestor'::public.app_role)
  )
  with check (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'gestor'::public.app_role)
  );

create policy cadastro_secretarias_delete
  on public.cadastro_secretarias
  for delete
  to authenticated
  using (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'gestor'::public.app_role)
  );

create policy unidades_orcamentarias_select
  on public.unidades_orcamentarias
  for select
  to authenticated
  using (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'gestor'::public.app_role)
    or public.has_role(auth.uid(), 'operador'::public.app_role)
  );

create policy unidades_orcamentarias_insert
  on public.unidades_orcamentarias
  for insert
  to authenticated
  with check (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'gestor'::public.app_role)
  );

create policy unidades_orcamentarias_update
  on public.unidades_orcamentarias
  for update
  to authenticated
  using (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'gestor'::public.app_role)
  )
  with check (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'gestor'::public.app_role)
  );

create policy unidades_orcamentarias_delete
  on public.unidades_orcamentarias
  for delete
  to authenticated
  using (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'gestor'::public.app_role)
  );

create policy dotacoes_select
  on public.dotacoes
  for select
  to authenticated
  using (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'gestor'::public.app_role)
    or public.has_role(auth.uid(), 'operador'::public.app_role)
  );

create policy dotacoes_insert
  on public.dotacoes
  for insert
  to authenticated
  with check (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'gestor'::public.app_role)
  );

create policy dotacoes_update
  on public.dotacoes
  for update
  to authenticated
  using (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'gestor'::public.app_role)
  )
  with check (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'gestor'::public.app_role)
  );

create policy dotacoes_delete
  on public.dotacoes
  for delete
  to authenticated
  using (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'gestor'::public.app_role)
  );

create policy dominio_pendencias_select
  on public.dominio_pendencias
  for select
  to authenticated
  using (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'gestor'::public.app_role)
  );

create trigger cadastro_secretarias_touch
  before update on public.cadastro_secretarias
  for each row execute function public.touch_updated_at();

create trigger unidades_orcamentarias_touch
  before update on public.unidades_orcamentarias
  for each row execute function public.touch_updated_at();

create trigger dotacoes_touch
  before update on public.dotacoes
  for each row execute function public.touch_updated_at();

create or replace function public.contagens_operacionais_dominio()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'secretarias', (select count(*)::bigint from public.secretarias),
    'contratos', (select count(*)::bigint from public.contratos),
    'processos', (select count(*)::bigint from public.processos),
    'contrato_itens', (select count(*)::bigint from public.contrato_itens),
    'contrato_item_dotacoes', (select count(*)::bigint from public.contrato_item_dotacoes),
    'm2a_envio_preferencias', (select count(*)::bigint from public.m2a_envio_preferencias)
  );
$$;

create or replace function public.reconciliar_dominio_orcamentario()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select public.contagens_operacionais_dominio() || jsonb_build_object(
    'cadastro_secretarias', (select count(*)::bigint from public.cadastro_secretarias),
    'unidades_orcamentarias', (select count(*)::bigint from public.unidades_orcamentarias),
    'dotacoes', (select count(*)::bigint from public.dotacoes),
    'dotacoes_mapeadas', (select count(*)::bigint from public.dotacoes where mapeada),
    'pendencias', (select count(*)::bigint from public.dominio_pendencias),
    'pendencia_sem_nome', (select count(*)::bigint from public.dominio_pendencias where classe = 'sem_nome'),
    'pendencia_sem_uo', (select count(*)::bigint from public.dominio_pendencias where classe = 'sem_uo'),
    'pendencia_sem_dotacao', (select count(*)::bigint from public.dominio_pendencias where classe = 'sem_dotacao'),
    'pendencia_orgao_divergente', (select count(*)::bigint from public.dominio_pendencias where classe = 'orgao_divergente'),
    'cadastros_sem_dotacao', (
      select count(*)::bigint
      from public.cadastro_secretarias c
      where not exists (
        select 1 from public.dotacoes d where d.cadastro_secretaria_id = c.id
      )
    ),
    'unidades_sem_dotacao', (
      select count(*)::bigint
      from public.unidades_orcamentarias u
      where not exists (
        select 1 from public.dotacoes d where d.unidade_orcamentaria_id = u.id
      )
    )
  );
$$;

create or replace function public.backfill_dominio_orcamentario()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_antes jsonb;
  v_depois jsonb;
  v_inicio timestamptz := clock_timestamp();
begin
  v_antes := public.contagens_operacionais_dominio();

  insert into public.cadastro_secretarias (nome, nome_chave)
  select distinct on (public.chave_nome_secretaria(s.nome))
    public.nome_secretaria(s.nome),
    public.chave_nome_secretaria(s.nome)
  from public.secretarias s
  where public.chave_nome_secretaria(s.nome) is not null
    and public.nome_secretaria(s.nome) is not null
  order by public.chave_nome_secretaria(s.nome),
    length(public.nome_secretaria(s.nome)),
    public.nome_secretaria(s.nome)
  on conflict (nome_chave) do update
  set nome = excluded.nome
  where public.cadastro_secretarias.nome is distinct from excluded.nome;

  insert into public.unidades_orcamentarias (cadastro_secretaria_id, m2a_uo_id)
  select distinct c.id, btrim(s.m2a_uo_id)
  from public.secretarias s
  join public.cadastro_secretarias c
    on c.nome_chave = public.chave_nome_secretaria(s.nome)
  where nullif(btrim(s.m2a_uo_id), '') is not null
  on conflict (cadastro_secretaria_id, m2a_uo_id) do nothing;

  with grupos as (
    select
      c.id as cadastro_id,
      btrim(s.m2a_uo_id) as uo,
      count(distinct nullif(btrim(s.m2a_orgao_id), '')) as distintos,
      min(nullif(btrim(s.m2a_orgao_id), '')) as unico
    from public.secretarias s
    join public.cadastro_secretarias c
      on c.nome_chave = public.chave_nome_secretaria(s.nome)
    where nullif(btrim(s.m2a_uo_id), '') is not null
    group by c.id, btrim(s.m2a_uo_id)
  )
  update public.unidades_orcamentarias u
  set m2a_orgao_id = case when g.distintos = 1 then g.unico else null end
  from grupos g
  where u.cadastro_secretaria_id = g.cadastro_id
    and u.m2a_uo_id = g.uo
    and u.m2a_orgao_id is distinct from (case when g.distintos = 1 then g.unico else null end);

  insert into public.dotacoes (
    secretaria_id,
    cadastro_secretaria_id,
    unidade_orcamentaria_id,
    origem,
    texto,
    complemento_nome,
    sigla,
    numero,
    m2a_dot_id,
    m2a_dot_orgao_id,
    m2a_fiscal_codigo,
    m2a_gestor_codigo,
    m2a_ref_coluna
  )
  select
    s.id,
    c.id,
    u.id,
    'secretarias',
    nullif(btrim(s.m2a_dotacao_default), ''),
    case
      when position(' - ' in coalesce(s.nome, '')) > 0
        then nullif(btrim(substr(s.nome, position(' - ' in s.nome) + 3)), '')
      else null
    end,
    s.sigla,
    s.numero,
    nullif(btrim(s.m2a_dot_id), ''),
    nullif(btrim(s.m2a_dot_orgao_id), ''),
    nullif(btrim(s.m2a_fiscal_codigo), ''),
    nullif(btrim(s.m2a_gestor_codigo), ''),
    s.m2a_ref_coluna
  from public.secretarias s
  left join public.cadastro_secretarias c
    on c.nome_chave = public.chave_nome_secretaria(s.nome)
  left join public.unidades_orcamentarias u
    on u.cadastro_secretaria_id = c.id
   and u.m2a_uo_id = btrim(s.m2a_uo_id)
   and nullif(btrim(s.m2a_uo_id), '') is not null
  on conflict (secretaria_id) do update
  set cadastro_secretaria_id = excluded.cadastro_secretaria_id,
      unidade_orcamentaria_id = excluded.unidade_orcamentaria_id,
      origem = excluded.origem,
      texto = excluded.texto,
      complemento_nome = excluded.complemento_nome,
      sigla = excluded.sigla,
      numero = excluded.numero,
      m2a_dot_id = excluded.m2a_dot_id,
      m2a_dot_orgao_id = excluded.m2a_dot_orgao_id,
      m2a_fiscal_codigo = excluded.m2a_fiscal_codigo,
      m2a_gestor_codigo = excluded.m2a_gestor_codigo,
      m2a_ref_coluna = excluded.m2a_ref_coluna;

  insert into public.dominio_pendencias (secretaria_id, classe, detalhe, atualizado_em)
  select s.id, 'sem_nome', 'nome vazio', v_inicio
  from public.secretarias s
  where public.chave_nome_secretaria(s.nome) is null
  on conflict (secretaria_id, classe) do update
  set detalhe = excluded.detalhe,
      atualizado_em = excluded.atualizado_em;

  insert into public.dominio_pendencias (secretaria_id, classe, detalhe, atualizado_em)
  select s.id, 'sem_uo', 'sem m2a_uo_id', v_inicio
  from public.secretarias s
  where nullif(btrim(s.m2a_uo_id), '') is null
  on conflict (secretaria_id, classe) do update
  set detalhe = excluded.detalhe,
      atualizado_em = excluded.atualizado_em;

  insert into public.dominio_pendencias (secretaria_id, classe, detalhe, atualizado_em)
  select s.id, 'sem_dotacao', 'sem m2a_dot_id', v_inicio
  from public.secretarias s
  where nullif(btrim(s.m2a_dot_id), '') is null
  on conflict (secretaria_id, classe) do update
  set detalhe = excluded.detalhe,
      atualizado_em = excluded.atualizado_em;

  insert into public.dominio_pendencias (secretaria_id, classe, detalhe, atualizado_em)
  select s.id, 'orgao_divergente', g.codigos, v_inicio
  from public.secretarias s
  join public.cadastro_secretarias c
    on c.nome_chave = public.chave_nome_secretaria(s.nome)
  join (
    select
      c2.id as cadastro_id,
      btrim(s2.m2a_uo_id) as uo,
      string_agg(distinct nullif(btrim(s2.m2a_orgao_id), ''), ', ' order by nullif(btrim(s2.m2a_orgao_id), '')) as codigos,
      count(distinct nullif(btrim(s2.m2a_orgao_id), '')) as distintos
    from public.secretarias s2
    join public.cadastro_secretarias c2
      on c2.nome_chave = public.chave_nome_secretaria(s2.nome)
    where nullif(btrim(s2.m2a_uo_id), '') is not null
    group by c2.id, btrim(s2.m2a_uo_id)
  ) g
    on g.cadastro_id = c.id
   and g.uo = btrim(s.m2a_uo_id)
   and g.distintos > 1
  on conflict (secretaria_id, classe) do update
  set detalhe = excluded.detalhe,
      atualizado_em = excluded.atualizado_em;

  delete from public.dominio_pendencias
  where atualizado_em < v_inicio;

  if (select count(*) from public.dotacoes) <> (select count(*) from public.secretarias) then
    raise exception 'Cada secretaria precisa de uma dotação de origem.';
  end if;

  v_depois := public.contagens_operacionais_dominio();
  if v_antes is distinct from v_depois then
    raise exception 'O backfill alterou contagem de tabela que deveria permanecer.';
  end if;

  return public.reconciliar_dominio_orcamentario();
end;
$$;

revoke all on function public.contagens_operacionais_dominio() from public, anon, authenticated;
revoke all on function public.reconciliar_dominio_orcamentario() from public, anon, authenticated;
revoke all on function public.backfill_dominio_orcamentario() from public, anon, authenticated;
grant execute on function public.contagens_operacionais_dominio() to service_role;
grant execute on function public.reconciliar_dominio_orcamentario() to service_role;
grant execute on function public.backfill_dominio_orcamentario() to service_role;

do $$
begin
  perform public.backfill_dominio_orcamentario();
end $$;
