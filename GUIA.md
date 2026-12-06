# 📚 Guia passo a passo — Biblioteca ICS

Este guia mostra **tudo o que você precisa fazer fora do código**, só clicando no navegador.
Não precisa usar terminal. Separe uns 30 minutos. 💜

**Resumo do caminho:**
0. Juntar o código na branch principal do GitHub
1. Criar o projeto no Supabase (o banco de dados)
2. Criar as tabelas (colar o arquivo `1-criar-banco.sql`)
3. Criar a senha da equipe (colar o arquivo `2-definir-senha.sql`)
4. Colocar o endereço e a chave do Supabase no arquivo `config.js`
5. Publicar na Vercel
6. (Opcional) Colocar a logo do ICS

---

## Passo 0 — Juntar o código na branch principal (GitHub)

O código foi enviado para uma "branch" (uma cópia de trabalho) chamada `claude/elegant-ritchie-9lyjqd`.
A Vercel publica a branch principal (`main`), então primeiro juntamos as duas:

1. Abra **github.com/elis0812/biblioteca---ics**.
2. Se aparecer uma faixa amarela com o botão **"Compare & pull request"**, clique nele.
   - Se não aparecer: clique na aba **"Pull requests"** → botão verde **"New pull request"** →
     no campo **"compare:"** escolha `claude/elegant-ritchie-9lyjqd` → **"Create pull request"**.
3. Clique em **"Create pull request"** (botão verde).
4. Na página seguinte, clique em **"Merge pull request"** e depois em **"Confirm merge"**.

Pronto: agora o código está na `main`.

---

## Passo 1 — Criar o projeto no Supabase

1. Entre em **supabase.com** e clique em **"Start your project"**.
2. Clique em **"Continue with GitHub"** (é o jeito mais fácil de criar a conta).
3. Clique em **"New project"**.
4. Preencha:
   - **Name:** `biblioteca-ics`
   - **Database Password:** clique em **"Generate a password"** e **guarde essa senha** num lugar seguro
     (ela é do banco, NÃO é a senha da equipe; você quase nunca vai precisar dela).
   - **Region:** escolha **South America (São Paulo)**.
5. Clique em **"Create new project"** e espere uns 2 minutos até ficar pronto.

---

## Passo 2 — Criar as tabelas (arquivo `1-criar-banco.sql`)

1. No GitHub, abra a pasta **`supabase`** e clique no arquivo **`1-criar-banco.sql`**.
2. No canto direito, acima do código, clique no ícone **"Copy raw file"** (dois quadradinhos 📋).
3. No Supabase, no menu da esquerda, clique em **"SQL Editor"** (ícone `>_`).
4. Clique em **"+ New query"** (ou no **"+"** ao lado das abas).
5. Clique dentro da área branca e cole (**Ctrl+V**, ou segure o dedo e "Colar" no celular).
6. Clique no botão verde **"Run"** (canto inferior direito).
   - Se aparecer um aviso dizendo **"Potential issue detected"** ou **"destructive operation"**,
     clique em **"Run this query"**. É seguro: o script não apaga nada.
7. Deve aparecer **"Success. No rows returned"**. ✅

> Pode rodar esse arquivo de novo no futuro sem perder dados.

---

## Passo 3 — Criar a senha da equipe (arquivo `2-definir-senha.sql`)

1. No GitHub, abra **`supabase/2-definir-senha.sql`** e copie com o ícone **"Copy raw file"** 📋.
2. No Supabase → **SQL Editor** → **"+ New query"** → cole.
3. **Ainda no Supabase** (⚠️ nunca no GitHub!), troque o texto `SUA-SENHA-AQUI` pela senha que a equipe vai usar.
   Mantenha as aspas simples. Exemplo:
   ```
   nova_senha text := 'livros-do-ics-2027';
   ```
   Dica: use uma frase fácil de lembrar e difícil de adivinhar, com pelo menos 10 letras.
4. Clique em **"Run"**. Deve aparecer **"Success"**. ✅

**Esqueceu a senha?** Faça este passo 3 de novo com uma senha nova.
**Quer trocar a senha?** É mais fácil pelo próprio site: entre na área da equipe e clique em **"🔒 Trocar senha"**.

---

## Passo 4 — Ligar o site ao Supabase (arquivo `config.js`)

### 4a. Pegar os dois valores no Supabase
1. No Supabase, clique no botão **"Connect"** no topo da página do projeto
   (ou na engrenagem **"Project Settings"** no menu da esquerda).
2. Copie a **Project URL** — algo como `https://abcdefghijk.supabase.co`.
   (Também fica em **Project Settings → Data API**.)
3. Copie a **chave pública**: em **Project Settings → API Keys**, a **"Publishable key"**
   (começa com `sb_publishable_...`). Se o seu projeto mostrar as chaves antigas,
   use a chave **"anon public"**.

> ⚠️ **Nunca** use a chave **"secret"** nem a **"service_role"** no site. Essas são só para o servidor.

### 4b. Colar no `config.js`
1. No GitHub, abra o arquivo **`config.js`** (na pasta principal).
2. Clique no **lápis ✏️** ("Edit this file"), no canto direito.
3. Troque `COLE_AQUI_A_URL_DO_PROJETO` pela URL e `COLE_AQUI_A_CHAVE_PUBLICA` pela chave,
   **mantendo as aspas**. Fica assim:
   ```js
   SUPABASE_URL: "https://abcdefghijk.supabase.co",
   SUPABASE_CHAVE_PUBLICA: "sb_publishable_xxxxxxxxxxxxxxxx",
   ```
4. Clique em **"Commit changes..."** (botão verde) e depois **"Commit changes"** de novo.

É normal essa chave ficar visível: ela só deixa o site **ver** os livros.
Para mudar qualquer coisa, o banco exige a senha da equipe.

Quer mudar o prazo padrão de 14 dias? É a linha `DIAS_DE_EMPRESTIMO` no mesmo arquivo.

---

## Passo 5 — Publicar na Vercel

1. Entre em **vercel.com** e clique em **"Sign Up"** → escolha **"Hobby"** (grátis) → **"Continue with GitHub"**.
2. Na página inicial, clique em **"Add New..."** → **"Project"**.
3. Na lista **"Import Git Repository"**, procure **`biblioteca---ics`** e clique em **"Import"**.
   - Se ele não aparecer, clique em **"Adjust GitHub App Permissions"** e dê acesso a esse repositório.
4. Em **"Framework Preset"**, deixe **"Other"**. Não precisa mexer em mais nada.
5. Clique em **"Deploy"** e espere menos de 1 minuto. 🎉
6. Clique em **"Continue to Dashboard"** → o endereço do site aparece em **"Domains"**
   (algo como `biblioteca-ics.vercel.app`). Esse é o link para compartilhar!

**Daqui para frente:** toda vez que um arquivo mudar na `main` do GitHub, a Vercel atualiza o site sozinha.

Quer mudar o nome do link? Na Vercel: **Settings → Domains → Edit**.

---

## Passo 6 (opcional) — Colocar a logo do ICS

1. Salve a logo como uma imagem chamada exatamente **`logo.png`**.
2. No GitHub, na página principal do repositório, clique em **"Add file"** → **"Upload files"**.
3. Arraste o `logo.png` → **"Commit changes"**.
4. Em 1 minuto ela aparece no topo do site.

---

## 🧒 Como usar no dia a dia

| Quero... | Faço assim |
|---|---|
| Ver os livros | Só abrir o site. Qualquer pessoa pode, sem senha. |
| Entrar como equipe | Botão **"🔑 Área da equipe"** → digitar a senha. |
| Cadastrar um livro | **"➕ Novo livro"**. Deixe o número vazio para o site usar o próximo. |
| Cadastrar muitos livros | **"📥 Importar planilha"** → baixe o modelo, preencha, salve como CSV e envie. |
| Emprestar | No cartão do livro, **"🎒 Emprestar"**. Só primeiro nome + inicial (Ana S.). |
| Devolver | **"↩️ Devolver"** no cartão ou na lista de atrasados. |
| Dar mais prazo | **"📅 Prazo"**. |
| Ver quem já leu | **"📜 Histórico"**. |
| Fazer backup | **"💾 Baixar cópia"** — faça isso **toda semana** e guarde no Google Drive. |
| Sair (computador compartilhado) | **"🚪 Sair"**. A senha também é esquecida ao fechar a aba. |

**Privacidade:** visitantes veem se o livro está disponível e quando ele volta, mas **nunca** o nome das crianças.
Nomes, atrasados e histórico só aparecem para quem digitou a senha.

**Segurança da senha:** se alguém errar a senha 30 vezes em 15 minutos, o site bloqueia novas tentativas
por 15 minutos (para impedir que tentem adivinhar). Se isso acontecer com a equipe, basta esperar,
ou refazer o Passo 3.

### Planilha para importar
Colunas (a ordem não importa): `numero`, `titulo`, `autor`, `faixa_etaria`, `genero`, `tamanho`,
`ilustracao`, `origem`, `observacoes`. Só o **título** é obrigatório.

- **faixa_etaria:** `0-3`, `4-6`, `7-9`, `10-12` ou `13+`
- **tamanho:** `curto`, `médio` ou `longo`
- **ilustracao:** `sim` ou `não`
- **origem:** `doação`, `casa da Elis` ou `outro`

O arquivo da **"Baixar cópia"** também pode ser importado de volta, se um dia precisar recuperar os livros.

---

## 🆘 Deu problema?

- **O site diz "Quase lá! Falta colocar a URL e a chave"** → refaça o Passo 4b e confira as aspas.
- **"Não consegui falar com o banco de dados"** → confira se a URL do `config.js` está certa,
  se o Passo 2 deu "Success", e se o projeto do Supabase não está pausado
  (projetos grátis sem uso por 7 dias são pausados: entre no Supabase e clique em **"Restore project"**).
- **"A senha da equipe ainda não foi criada"** → faça o Passo 3.
- **Mudei algo no GitHub e o site não mudou** → espere 1 minuto e recarregue a página.
  Na Vercel, a aba **"Deployments"** mostra se a atualização deu certo.
