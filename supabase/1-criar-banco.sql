-- =====================================================================
--  BIBLIOTECA ICS — PASSO 1: criar o banco de dados
--  Copie TODO este arquivo, cole no "SQL Editor" do Supabase e clique em "Run".
--  Pode rodar de novo sem problema: ele não apaga nenhum dado.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
--  TABELAS
-- ---------------------------------------------------------------------

create table if not exists public.livros (
  id           bigint generated always as identity primary key,
  numero       integer not null unique check (numero > 0),
  titulo       text not null check (length(trim(titulo)) between 1 and 200),
  autor        text check (length(autor) <= 200),
  faixa_etaria text check (faixa_etaria in ('0-3','4-6','7-9','10-12','13+')),
  genero       text check (length(genero) <= 60),
  tamanho      text check (tamanho in ('curto','médio','longo')),
  ilustracao   boolean,
  origem       text check (origem in ('doação','casa da Elis','outro')),
  observacoes  text check (length(observacoes) <= 1000),
  criado_em    timestamptz not null default now()
);

create table if not exists public.emprestimos (
  id             bigint generated always as identity primary key,
  livro_id       bigint not null references public.livros(id) on delete cascade,
  crianca        text not null check (length(crianca) <= 40),
  data_retirada  date not null,
  prazo          date not null,
  data_devolucao date,
  criado_em      timestamptz not null default now(),
  check (prazo >= data_retirada)
);

-- Um livro só pode ter UM empréstimo em aberto por vez.
create unique index if not exists emprestimo_aberto_unico
  on public.emprestimos (livro_id) where data_devolucao is null;
create index if not exists emprestimos_livro on public.emprestimos (livro_id);

-- Guarda a senha da equipe (só o "hash", nunca a senha em si).
create table if not exists public.config (
  id         integer primary key default 1 check (id = 1),
  senha_hash text not null
);

-- Registra senhas erradas, para bloquear quem tentar adivinhar.
create table if not exists public.tentativas_senha (
  em timestamptz not null default now()
);

-- ---------------------------------------------------------------------
--  SEGURANÇA: ninguém mexe nas tabelas direto pelo site.
--  Tudo passa pelas funções abaixo, que conferem a senha no servidor.
-- ---------------------------------------------------------------------

alter table public.livros           enable row level security;
alter table public.emprestimos      enable row level security;
alter table public.config           enable row level security;
alter table public.tentativas_senha enable row level security;

revoke all on public.livros, public.emprestimos, public.config, public.tentativas_senha
  from anon, authenticated;

-- ---------------------------------------------------------------------
--  FUNÇÕES INTERNAS
-- ---------------------------------------------------------------------

-- Data de hoje no horário de Brasília.
create or replace function public._hoje()
returns date language sql stable
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- Confere a senha. Responde: 'ok', 'errada', 'bloqueada' ou 'sem_senha'.
create or replace function public._checar_senha(p_senha text)
returns text
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_hash text;
begin
  delete from tentativas_senha where em < now() - interval '1 day';

  if (select count(*) from tentativas_senha where em > now() - interval '15 minutes') >= 30 then
    return 'bloqueada';
  end if;

  select senha_hash into v_hash from config where id = 1;
  if v_hash is null then
    return 'sem_senha';
  end if;

  if p_senha is not null and crypt(p_senha, v_hash) = v_hash then
    return 'ok';
  end if;

  insert into tentativas_senha default values;
  return 'errada';
end $$;

create or replace function public._erro_senha(p_status text)
returns jsonb language sql immutable
as $$
  select jsonb_build_object('ok', false, 'senha', false, 'erro',
    case p_status
      when 'bloqueada' then 'Muitas tentativas com senha errada. Espere 15 minutos e tente de novo.'
      when 'sem_senha' then 'A senha da equipe ainda não foi criada no Supabase (passo 2 do guia).'
      else 'Senha incorreta.'
    end)
$$;

create or replace function public._erro(p_msg text)
returns jsonb language sql immutable
as $$ select jsonb_build_object('ok', false, 'erro', p_msg) $$;

-- ---------------------------------------------------------------------
--  FUNÇÕES PÚBLICAS (qualquer pessoa pode usar, sem senha)
-- ---------------------------------------------------------------------

-- Lista de livros com status. NÃO mostra o nome das crianças.
create or replace function public.catalogo()
returns table (
  id bigint, numero integer, titulo text, autor text, faixa_etaria text,
  genero text, tamanho text, ilustracao boolean, origem text, observacoes text,
  emprestado boolean, prazo date, atrasado boolean
)
language sql stable security definer
set search_path = public
as $$
  select l.id, l.numero, l.titulo, l.autor, l.faixa_etaria, l.genero, l.tamanho,
         l.ilustracao, l.origem, l.observacoes,
         e.id is not null,
         e.prazo,
         coalesce(e.prazo < _hoje(), false)
  from livros l
  left join emprestimos e on e.livro_id = l.id and e.data_devolucao is null
  order by l.numero
$$;

-- ---------------------------------------------------------------------
--  FUNÇÕES DA EQUIPE (todas pedem a senha)
-- ---------------------------------------------------------------------

create or replace function public.entrar(p_senha text)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare v text := _checar_senha(p_senha);
begin
  if v <> 'ok' then return _erro_senha(v); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.trocar_senha(p_senha text, p_nova_senha text)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare v text := _checar_senha(p_senha);
begin
  if v <> 'ok' then return _erro_senha(v); end if;
  if p_nova_senha is null or length(p_nova_senha) < 6 then
    return _erro('A nova senha precisa ter pelo menos 6 caracteres.');
  end if;
  update config set senha_hash = crypt(p_nova_senha, gen_salt('bf')) where id = 1;
  return jsonb_build_object('ok', true);
end $$;

-- Normaliza e valida os dados de um livro vindos do site.
create or replace function public._limpar_livro(p jsonb)
returns jsonb language plpgsql immutable
as $$
declare
  r jsonb;
  v_num text := nullif(trim(p->>'numero'), '');
begin
  if v_num is not null and v_num !~ '^[0-9]{1,6}$' then
    raise exception 'Número inválido: %', v_num;
  end if;
  r := jsonb_build_object(
    'numero',       v_num::integer,
    'titulo',       nullif(trim(p->>'titulo'), ''),
    'autor',        nullif(trim(p->>'autor'), ''),
    'faixa_etaria', nullif(trim(p->>'faixa_etaria'), ''),
    'genero',       nullif(trim(p->>'genero'), ''),
    'tamanho',      nullif(trim(p->>'tamanho'), ''),
    'ilustracao',   case when p ? 'ilustracao' and jsonb_typeof(p->'ilustracao') = 'boolean'
                         then p->'ilustracao' else 'null'::jsonb end,
    'origem',       nullif(trim(p->>'origem'), ''),
    'observacoes',  nullif(trim(p->>'observacoes'), '')
  );
  if r->>'titulo' is null then raise exception 'O título é obrigatório.'; end if;
  if (r->>'numero')::int = 0 then raise exception 'O número precisa ser maior que zero.'; end if;
  if r->>'faixa_etaria' is not null and r->>'faixa_etaria' not in ('0-3','4-6','7-9','10-12','13+') then
    raise exception 'Faixa etária inválida: %', r->>'faixa_etaria';
  end if;
  if r->>'tamanho' is not null and r->>'tamanho' not in ('curto','médio','longo') then
    raise exception 'Tamanho inválido: %', r->>'tamanho';
  end if;
  if r->>'origem' is not null and r->>'origem' not in ('doação','casa da Elis','outro') then
    raise exception 'Origem inválida: %', r->>'origem';
  end if;
  if length(r->>'titulo') > 200 or length(r->>'autor') > 200 or length(r->>'genero') > 60
     or length(r->>'observacoes') > 1000 then
    raise exception 'Algum campo ficou comprido demais.';
  end if;
  return r;
end $$;

-- Cadastra (sem id) ou edita (com id) um livro.
create or replace function public.salvar_livro(p_senha text, p_livro jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v text := _checar_senha(p_senha);
  l jsonb;
  v_id bigint := nullif(p_livro->>'id', '')::bigint;
  v_num integer;
begin
  if v <> 'ok' then return _erro_senha(v); end if;

  begin
    l := _limpar_livro(p_livro);
  exception when others then
    return _erro(sqlerrm);
  end;

  v_num := coalesce((l->>'numero')::int, (select coalesce(max(numero), 0) + 1 from livros));

  if exists (select 1 from livros where numero = v_num and id is distinct from v_id) then
    return _erro(format('Já existe outro livro com o Nº %s.', lpad(v_num::text, 3, '0')));
  end if;

  if v_id is null then
    insert into livros (numero, titulo, autor, faixa_etaria, genero, tamanho, ilustracao, origem, observacoes)
    values (v_num, l->>'titulo', l->>'autor', l->>'faixa_etaria', l->>'genero', l->>'tamanho',
            (l->>'ilustracao')::boolean, l->>'origem', l->>'observacoes')
    returning id into v_id;
  else
    update livros set
      numero = v_num, titulo = l->>'titulo', autor = l->>'autor',
      faixa_etaria = l->>'faixa_etaria', genero = l->>'genero', tamanho = l->>'tamanho',
      ilustracao = (l->>'ilustracao')::boolean, origem = l->>'origem', observacoes = l->>'observacoes'
    where id = v_id;
    if not found then return _erro('Livro não encontrado.'); end if;
  end if;

  return jsonb_build_object('ok', true, 'id', v_id, 'numero', v_num);
end $$;

create or replace function public.apagar_livro(p_senha text, p_livro_id bigint)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare v text := _checar_senha(p_senha);
begin
  if v <> 'ok' then return _erro_senha(v); end if;
  delete from livros where id = p_livro_id;
  if not found then return _erro('Livro não encontrado.'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Importa vários livros de uma vez (vindos da planilha).
-- Livros com número que já existe são pulados (não duplica).
create or replace function public.importar_livros(p_senha text, p_livros jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v text := _checar_senha(p_senha);
  item jsonb;
  l jsonb;
  v_num integer;
  v_linha integer := 0;
  v_inseridos integer := 0;
  v_pulados jsonb := '[]'::jsonb;
begin
  if v <> 'ok' then return _erro_senha(v); end if;
  if jsonb_typeof(p_livros) <> 'array' then return _erro('Lista de livros inválida.'); end if;
  if jsonb_array_length(p_livros) > 3000 then
    return _erro('Planilha grande demais (máximo 3000 livros por vez).');
  end if;

  for item in select * from jsonb_array_elements(p_livros) loop
    v_linha := v_linha + 1;
    begin
      l := _limpar_livro(item);
    exception when others then
      v_pulados := v_pulados || jsonb_build_object('linha', coalesce((item->>'_linha')::int, v_linha), 'motivo', sqlerrm);
      continue;
    end;

    v_num := coalesce((l->>'numero')::int, (select coalesce(max(numero), 0) + 1 from livros));
    if exists (select 1 from livros where numero = v_num) then
      v_pulados := v_pulados || jsonb_build_object('linha', coalesce((item->>'_linha')::int, v_linha),
        'motivo', format('Nº %s já existe', lpad(v_num::text, 3, '0')));
      continue;
    end if;

    insert into livros (numero, titulo, autor, faixa_etaria, genero, tamanho, ilustracao, origem, observacoes)
    values (v_num, l->>'titulo', l->>'autor', l->>'faixa_etaria', l->>'genero', l->>'tamanho',
            (l->>'ilustracao')::boolean, l->>'origem', l->>'observacoes');
    v_inseridos := v_inseridos + 1;
  end loop;

  return jsonb_build_object('ok', true, 'inseridos', v_inseridos, 'pulados', v_pulados);
end $$;

-- Empresta um livro. O nome é montado no servidor: "Ana S."
create or replace function public.emprestar(
  p_senha text, p_livro_id bigint, p_primeiro_nome text, p_inicial text,
  p_data_retirada date, p_prazo date)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v text := _checar_senha(p_senha);
  v_nome text := trim(coalesce(p_primeiro_nome, ''));
  v_ini  text := upper(left(trim(coalesce(p_inicial, '')), 1));
  v_crianca text;
begin
  if v <> 'ok' then return _erro_senha(v); end if;

  if v_nome !~ '^[A-Za-zÀ-ÖØ-öø-ÿ''-]{1,25}$' then
    return _erro('Escreva só o PRIMEIRO nome da criança (sem espaços).');
  end if;
  if v_ini !~ '^[A-ZÀ-ÖØ-Þ]$' then
    return _erro('Escreva a inicial do sobrenome (uma letra).');
  end if;
  v_crianca := upper(left(v_nome, 1)) || lower(substr(v_nome, 2)) || ' ' || v_ini || '.';

  if p_data_retirada is null or p_prazo is null then
    return _erro('Preencha a data de retirada e o prazo.');
  end if;
  if p_prazo < p_data_retirada then
    return _erro('O prazo de devolução não pode ser antes da retirada.');
  end if;
  if not exists (select 1 from livros where id = p_livro_id) then
    return _erro('Livro não encontrado.');
  end if;
  if exists (select 1 from emprestimos where livro_id = p_livro_id and data_devolucao is null) then
    return _erro('Este livro já está emprestado.');
  end if;

  insert into emprestimos (livro_id, crianca, data_retirada, prazo)
  values (p_livro_id, v_crianca, p_data_retirada, p_prazo);
  return jsonb_build_object('ok', true, 'crianca', v_crianca);
end $$;

create or replace function public.devolver(p_senha text, p_livro_id bigint)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare v text := _checar_senha(p_senha);
begin
  if v <> 'ok' then return _erro_senha(v); end if;
  update emprestimos set data_devolucao = _hoje()
  where livro_id = p_livro_id and data_devolucao is null;
  if not found then return _erro('Este livro não estava emprestado.'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.alterar_prazo(p_senha text, p_livro_id bigint, p_prazo date)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare v text := _checar_senha(p_senha);
begin
  if v <> 'ok' then return _erro_senha(v); end if;
  update emprestimos set prazo = p_prazo
  where livro_id = p_livro_id and data_devolucao is null and p_prazo >= data_retirada;
  if not found then return _erro('Não foi possível mudar o prazo (confira a data).'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Empréstimos em aberto (com o nome da criança). Só para a equipe.
create or replace function public.emprestimos_ativos(p_senha text)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare v text := _checar_senha(p_senha);
begin
  if v <> 'ok' then return _erro_senha(v); end if;
  return jsonb_build_object('ok', true, 'dados', coalesce((
    select jsonb_agg(jsonb_build_object(
      'livro_id', e.livro_id, 'numero', l.numero, 'titulo', l.titulo,
      'crianca', e.crianca, 'data_retirada', e.data_retirada, 'prazo', e.prazo,
      'atrasado', e.prazo < _hoje(), 'dias_atraso', greatest(_hoje() - e.prazo, 0)
    ) order by e.prazo)
    from emprestimos e join livros l on l.id = e.livro_id
    where e.data_devolucao is null), '[]'::jsonb));
end $$;

-- Histórico de quem já pegou um livro. Só para a equipe.
create or replace function public.historico(p_senha text, p_livro_id bigint)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare v text := _checar_senha(p_senha);
begin
  if v <> 'ok' then return _erro_senha(v); end if;
  return jsonb_build_object('ok', true, 'dados', coalesce((
    select jsonb_agg(jsonb_build_object(
      'crianca', crianca, 'data_retirada', data_retirada, 'prazo', prazo,
      'data_devolucao', data_devolucao
    ) order by data_retirada desc, id desc)
    from emprestimos where livro_id = p_livro_id), '[]'::jsonb));
end $$;

-- Tudo (livros + empréstimos) para o botão "Baixar cópia". Só para a equipe.
create or replace function public.backup(p_senha text)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare v text := _checar_senha(p_senha);
begin
  if v <> 'ok' then return _erro_senha(v); end if;
  return jsonb_build_object('ok', true,
    'livros', coalesce((select jsonb_agg(to_jsonb(l) - 'criado_em' order by l.numero) from livros l), '[]'::jsonb),
    'emprestimos', coalesce((select jsonb_agg(jsonb_build_object(
        'livro_id', livro_id, 'crianca', crianca, 'data_retirada', data_retirada,
        'prazo', prazo, 'data_devolucao', data_devolucao) order by data_retirada, id)
      from emprestimos), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------
--  PERMISSÕES: o site só pode chamar as funções "de fora".
-- ---------------------------------------------------------------------

revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.catalogo(),
  public.entrar(text),
  public.trocar_senha(text, text),
  public.salvar_livro(text, jsonb),
  public.apagar_livro(text, bigint),
  public.importar_livros(text, jsonb),
  public.emprestar(text, bigint, text, text, date, date),
  public.devolver(text, bigint),
  public.alterar_prazo(text, bigint, date),
  public.emprestimos_ativos(text),
  public.historico(text, bigint),
  public.backup(text)
to anon, authenticated;

-- Pronto! Agora rode o arquivo 2-definir-senha.sql.
