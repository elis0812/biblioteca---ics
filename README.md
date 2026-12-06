# 📚 Biblioteca ICS

Site da biblioteca infantil do **Instituto Cristão Social**: catálogo de livros, empréstimos,
devoluções, atrasados, histórico e cópia de segurança.

👉 **Para colocar o site no ar, siga o [GUIA.md](GUIA.md)** — passo a passo, sem terminal.

## Arquivos

| Arquivo | Para que serve |
|---|---|
| `index.html` | A página do site |
| `estilo.css` | Cores e visual |
| `app.js` | Funcionamento (busca, empréstimos, planilhas…) |
| `config.js` | **Único arquivo para editar:** endereço e chave do Supabase |
| `modelo-livros.csv` | Modelo de planilha para importar livros |
| `supabase/1-criar-banco.sql` | Cria tabelas e regras de segurança no Supabase |
| `supabase/2-definir-senha.sql` | Cria/recria a senha da equipe |
| `vercel.json` | Ajustes de segurança para a Vercel |

## Como a segurança funciona

- O site usa só a chave **pública** do Supabase. As tabelas ficam fechadas (RLS ligado, sem acesso direto).
- Tudo passa por funções no banco. Ver o catálogo é livre; cadastrar, editar, apagar, emprestar,
  devolver, ver nomes/histórico e baixar a cópia exigem a senha da equipe, **conferida no servidor**.
- A senha é guardada só como hash (bcrypt). Erros demais bloqueiam novas tentativas por 15 minutos.
- O nome da criança é montado no servidor como "Primeiro nome + inicial" (ex.: Ana S.).

Site no ar: https://biblioteca-ics.vercel.app 🎉
