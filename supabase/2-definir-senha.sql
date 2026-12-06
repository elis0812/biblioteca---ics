-- =====================================================================
--  BIBLIOTECA ICS — PASSO 2: criar (ou recriar) a senha da equipe
--
--  1. Troque  SUA-SENHA-AQUI  pela senha que a equipe vai usar
--     (mínimo 6 caracteres; mantenha as aspas simples ' ').
--  2. Cole no "SQL Editor" do Supabase e clique em "Run".
--
--  Esqueceu a senha? Rode este arquivo de novo com uma senha nova.
--  Para trocar a senha no dia a dia, use o botão "Trocar senha" no site.
-- =====================================================================

do $$
declare
  nova_senha text := 'SUA-SENHA-AQUI';
begin
  if nova_senha = 'SUA-SENHA-AQUI' or length(nova_senha) < 6 then
    raise exception 'Troque SUA-SENHA-AQUI por uma senha de verdade (mínimo 6 caracteres).';
  end if;

  insert into public.config (id, senha_hash)
  values (1, extensions.crypt(nova_senha, extensions.gen_salt('bf')))
  on conflict (id) do update set senha_hash = excluded.senha_hash;

  delete from public.tentativas_senha;  -- libera um eventual bloqueio
end $$;
