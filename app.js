/* =========================================================
   BIBLIOTECA ICS — funcionamento do site
   Você não precisa mexer aqui. As configurações ficam em config.js.
   ========================================================= */
(function () {
  "use strict";

  const CFG = window.BIBLIOTECA_CONFIG || {};
  const DIAS_PADRAO = Number(CFG.DIAS_DE_EMPRESTIMO) || 14;
  const CHAVE_SESSAO = "biblioteca-ics-senha";

  const $ = (sel) => document.querySelector(sel);

  // ---------- Estado ----------
  let livros = [];            // catálogo público
  let ativos = new Map();     // livro_id -> empréstimo aberto (só equipe)
  let senha = sessionStorage.getItem(CHAVE_SESSAO) || "";
  let sb = null;

  // ---------- Utilidades ----------
  function esc(t) {
    return String(t ?? "").replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  const numFmt = (n) => "Nº " + String(n).padStart(3, "0");
  function hojeISO() {
    const d = new Date();
    return isoLocal(d);
  }
  function isoLocal(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function somarDias(iso, dias) {
    const [a, m, d] = iso.split("-").map(Number);
    return isoLocal(new Date(a, m - 1, d + dias));
  }
  function dataBR(iso) {
    if (!iso) return "";
    const [a, m, d] = String(iso).slice(0, 10).split("-");
    return `${d}/${m}/${a}`;
  }
  function semAcento(t) {
    return String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  }
  const FAIXA_NOME = { "0-3": "0 a 3 anos", "4-6": "4 a 6 anos", "7-9": "7 a 9 anos", "10-12": "10 a 12 anos", "13+": "13+ anos" };
  const ORIGEM_NOME = { "doação": "Doação", "casa da Elis": "Casa da Elis", "outro": "Outro" };

  let recadoTimer;
  function recado(msg, ruim) {
    const el = $("#recado");
    el.textContent = msg;
    el.classList.toggle("ruim", !!ruim);
    el.classList.add("mostrar");
    clearTimeout(recadoTimer);
    recadoTimer = setTimeout(() => el.classList.remove("mostrar"), ruim ? 5000 : 3000);
  }

  // ---------- Conversa com o Supabase ----------
  async function rpc(nome, params) {
    const { data, error } = await sb.rpc(nome, params || {});
    if (error) {
      console.error(error);
      throw new Error("Não consegui falar com o banco de dados. Confira a internet e tente de novo.");
    }
    if (data && data.ok === false) {
      if (data.senha === false && nome !== "entrar" && nome !== "trocar_senha") sair(true);
      throw new Error(data.erro || "Algo deu errado.");
    }
    return data;
  }

  // ---------- Carregar dados ----------
  async function carregar() {
    try {
      livros = (await rpc("catalogo")) || [];
    } catch (e) {
      $("#lista-livros").innerHTML = `<p class="nada">😕 ${esc(e.message)}</p>`;
      return;
    }
    if (senha) {
      try {
        const r = await rpc("emprestimos_ativos", { p_senha: senha });
        ativos = new Map(r.dados.map((x) => [x.livro_id, x]));
      } catch (e) {
        ativos = new Map();
        recado(e.message, true);
      }
    } else {
      ativos = new Map();
    }
    atualizarGeneros();
    desenharTudo();
  }

  function atualizarGeneros() {
    const generos = [...new Set(livros.map((l) => l.genero).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const sel = $("#f-genero");
    const atual = sel.value;
    sel.innerHTML = '<option value="">🎭 Todos os gêneros</option>' +
      generos.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join("");
    sel.value = generos.includes(atual) ? atual : "";
    const sugestoes = new Set(["Aventura", "Bíblico", "Conto de fadas", "Fábula", "Fantasia", "Gibi / HQ", "Humor", "Informativo", "Mistério", "Poesia", "Romance", ...generos]);
    $("#lista-generos").innerHTML = [...sugestoes].sort((a, b) => a.localeCompare(b, "pt-BR")).map((g) => `<option value="${esc(g)}">`).join("");
  }

  // ---------- Desenhar a tela ----------
  function desenharTudo() {
    desenharPainel();
    desenharAtrasados();
    desenharLivros();
  }

  function desenharPainel() {
    const emprestados = livros.filter((l) => l.emprestado).length;
    $("#p-total").textContent = livros.length;
    $("#p-emprestados").textContent = emprestados;
    $("#p-disponiveis").textContent = livros.length - emprestados;
    $("#p-atrasados").textContent = livros.filter((l) => l.atrasado).length;
  }

  function desenharAtrasados() {
    const secao = $("#secao-atrasados");
    secao.hidden = !senha;
    if (!senha) return;
    const lista = [...ativos.values()].filter((a) => a.atrasado).sort((a, b) => b.dias_atraso - a.dias_atraso);
    $("#lista-atrasados").innerHTML = lista.length
      ? lista.map((a) => `
        <li>
          <span><b>${esc(numFmt(a.numero))}</b> · ${esc(a.titulo)} — com <b>${esc(a.crianca)}</b>
          <span class="dias">(${a.dias_atraso} ${a.dias_atraso === 1 ? "dia" : "dias"} de atraso, era até ${dataBR(a.prazo)})</span></span>
          <span>
            <button class="botao botao-pequeno botao-roxo" data-acao="prazo" data-id="${a.livro_id}">📅 Prazo</button>
            <button class="botao botao-pequeno botao-verde" data-acao="devolver" data-id="${a.livro_id}">↩️ Devolver</button>
          </span>
        </li>`).join("")
      : '<li class="vazio">🎉 Nenhum livro atrasado!</li>';
  }

  function filtrados() {
    const q = semAcento($("#busca").value);
    const qNum = q.replace(/^n[ºo°]?\s*/, "").replace(/\D/g, "");
    const faixa = $("#f-faixa").value, genero = $("#f-genero").value, tamanho = $("#f-tamanho").value;
    const ilus = $("#f-ilustracao").value, status = $("#f-status").value;
    return livros.filter((l) => {
      if (q) {
        const noTexto = semAcento(l.titulo).includes(q) || semAcento(l.autor).includes(q);
        const noNumero = qNum && /^(n[ºo°]?\s*)?\d+$/.test(q) && Number(qNum) === l.numero;
        if (!noTexto && !noNumero) return false;
      }
      if (faixa && l.faixa_etaria !== faixa) return false;
      if (genero && l.genero !== genero) return false;
      if (tamanho && l.tamanho !== tamanho) return false;
      if (ilus === "sim" && l.ilustracao !== true) return false;
      if (ilus === "nao" && l.ilustracao !== false) return false;
      if (status === "disponivel" && l.emprestado) return false;
      if (status === "emprestado" && !l.emprestado) return false;
      return true;
    });
  }

  function desenharLivros() {
    const lista = filtrados();
    const el = $("#lista-livros");
    $("#contagem").textContent = livros.length
      ? (lista.length === livros.length ? `${lista.length} livros` : `${lista.length} de ${livros.length} livros`)
      : "";
    if (!livros.length) {
      el.innerHTML = `<p class="nada">📭 Ainda não há livros cadastrados.${senha ? " Clique em “➕ Novo livro” ou “📥 Importar planilha”." : ""}</p>`;
      return;
    }
    if (!lista.length) {
      el.innerHTML = '<p class="nada">🔍 Nenhum livro encontrado. Tente outra busca!</p>';
      return;
    }
    el.innerHTML = lista.map(cartaoLivro).join("");
  }

  function cartaoLivro(l) {
    const st = l.atrasado ? ["atrasado", "⏰ Atrasado"] : l.emprestado ? ["emprestado", "🎒 Emprestado"] : ["disponivel", "✅ Disponível"];
    const etq = [];
    if (l.faixa_etaria) etq.push("🎂 " + FAIXA_NOME[l.faixa_etaria]);
    if (l.genero) etq.push("🎭 " + l.genero);
    if (l.tamanho) etq.push("📏 " + l.tamanho[0].toUpperCase() + l.tamanho.slice(1));
    if (l.ilustracao === true) etq.push("🎨 Ilustrado");
    if (l.ilustracao === false) etq.push("🔤 Sem ilustração");
    if (senha && l.origem) etq.push("🎁 " + ORIGEM_NOME[l.origem]);

    let info = "";
    const a = ativos.get(l.id);
    if (l.emprestado) {
      info = senha && a
        ? `<p class="info-emprestimo">Com <b>${esc(a.crianca)}</b> desde ${dataBR(a.data_retirada)} · devolver até <b>${dataBR(a.prazo)}</b></p>`
        : `<p class="info-emprestimo">Volta até ${dataBR(l.prazo)}</p>`;
    }

    let acoes = "";
    if (senha) {
      acoes = `<div class="livro-acoes">` +
        (l.emprestado
          ? `<button class="botao botao-pequeno botao-verde" data-acao="devolver" data-id="${l.id}">↩️ Devolver</button>
             <button class="botao botao-pequeno botao-roxo" data-acao="prazo" data-id="${l.id}">📅 Prazo</button>`
          : `<button class="botao botao-pequeno botao-laranja" data-acao="emprestar" data-id="${l.id}">🎒 Emprestar</button>`) +
        `<button class="botao botao-pequeno botao-lilas" data-acao="historico" data-id="${l.id}">📜 Histórico</button>
         <button class="botao botao-pequeno botao-contorno" data-acao="editar" data-id="${l.id}">✏️ Editar</button>
         <button class="botao botao-pequeno botao-coral" data-acao="apagar" data-id="${l.id}">🗑️ Apagar</button>
        </div>`;
    }

    return `<article class="livro">
      <div class="livro-cabeca"><span class="adesivo">${numFmt(l.numero)}</span><span class="status ${st[0]}">${st[1]}</span></div>
      <h3>${esc(l.titulo)}</h3>
      ${l.autor ? `<p class="autor">${esc(l.autor)}</p>` : ""}
      ${etq.length ? `<div class="etiquetas">${etq.map((t) => `<span class="etiqueta">${esc(t)}</span>`).join("")}</div>` : ""}
      ${l.observacoes ? `<p class="obs">📝 ${esc(l.observacoes)}</p>` : ""}
      ${info}
      ${acoes}
    </article>`;
  }

  // ---------- Modo equipe ----------
  function atualizarModo() {
    $("#barra-equipe").hidden = !senha;
    $("#botao-equipe").hidden = !!senha;
  }

  function sair(porSenhaErrada) {
    senha = "";
    sessionStorage.removeItem(CHAVE_SESSAO);
    ativos = new Map();
    atualizarModo();
    desenharTudo();
    if (porSenhaErrada) recado("A senha mudou ou expirou. Entre de novo na área da equipe.", true);
  }

  function abrir(id) {
    const d = document.getElementById(id);
    d.querySelectorAll(".erro").forEach((e) => (e.textContent = ""));
    d.showModal();
    return d;
  }

  // Botões "Cancelar"/"Fechar"
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-fechar]");
    if (b) b.closest("dialog").close();
  });

  // Ajuda para formulários: trava o botão enquanto salva e mostra erros.
  function aoEnviar(form, erroEl, fn) {
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const botao = form.querySelector('[type="submit"]');
      botao.disabled = true;
      erroEl.textContent = "";
      try {
        await fn(new FormData(form));
      } catch (e) {
        erroEl.textContent = e.message;
      } finally {
        botao.disabled = false;
      }
    });
  }

  function confirmar(titulo, texto, textoSim) {
    return new Promise((resolve) => {
      const d = $("#d-confirmar");
      $("#confirmar-titulo").textContent = titulo;
      $("#confirmar-texto").textContent = texto;
      $("#confirmar-sim").textContent = textoSim || "Sim";
      d.returnValue = "";
      d.addEventListener("close", () => resolve(d.returnValue === "sim"), { once: true });
      d.showModal();
    });
  }

  // Login
  $("#botao-equipe").addEventListener("click", () => {
    $("#form-login").reset();
    abrir("d-login");
    $("#login-senha").focus();
  });
  aoEnviar($("#form-login"), $("#login-erro"), async () => {
    const s = $("#login-senha").value;
    await rpc("entrar", { p_senha: s });
    senha = s;
    sessionStorage.setItem(CHAVE_SESSAO, s);
    $("#d-login").close();
    atualizarModo();
    recado("Bem-vinda(o), equipe! 💜");
    await carregar();
  });
  $("#b-sair").addEventListener("click", () => { sair(); recado("Você saiu da área da equipe."); });

  // Trocar senha
  $("#b-senha").addEventListener("click", () => { $("#form-senha").reset(); abrir("d-senha"); });
  aoEnviar($("#form-senha"), $("#senha-erro"), async (f) => {
    if (f.get("nova") !== f.get("repetir")) throw new Error("As duas senhas novas não são iguais.");
    await rpc("trocar_senha", { p_senha: f.get("atual"), p_nova_senha: f.get("nova") });
    senha = f.get("nova");
    sessionStorage.setItem(CHAVE_SESSAO, senha);
    $("#d-senha").close();
    recado("Senha trocada! Avise a equipe. 🔒");
  });

  // ---------- Livros: novo / editar ----------
  const formLivro = $("#form-livro");
  function abrirLivro(l) {
    formLivro.reset();
    $("#livro-titulo-janela").textContent = l ? `✏️ Editar ${numFmt(l.numero)}` : "➕ Novo livro";
    if (l) {
      for (const campo of ["id", "numero", "titulo", "autor", "faixa_etaria", "genero", "tamanho", "origem", "observacoes"]) {
        formLivro.elements[campo].value = l[campo] ?? "";
      }
      formLivro.elements.ilustracao.value = l.ilustracao === true ? "sim" : l.ilustracao === false ? "nao" : "";
    } else {
      formLivro.elements.id.value = "";
    }
    abrir("d-livro");
    formLivro.elements.titulo.focus();
  }
  $("#b-novo").addEventListener("click", () => abrirLivro(null));
  aoEnviar(formLivro, $("#livro-erro"), async (f) => {
    const dados = Object.fromEntries(f.entries());
    dados.ilustracao = dados.ilustracao === "sim" ? true : dados.ilustracao === "nao" ? false : null;
    const r = await rpc("salvar_livro", { p_senha: senha, p_livro: dados });
    $("#d-livro").close();
    recado(`${dados.id ? "Livro atualizado" : "Livro cadastrado"}: ${numFmt(r.numero)} 📚`);
    await carregar();
  });

  // ---------- Emprestar ----------
  const formEmp = $("#form-emprestar");
  let livroEmprestar = null;
  function abrirEmprestar(l) {
    livroEmprestar = l;
    formEmp.reset();
    $("#emprestar-livro").textContent = `${numFmt(l.numero)} · ${l.titulo}`;
    const hoje = hojeISO();
    formEmp.elements.data_retirada.value = hoje;
    formEmp.elements.prazo.value = somarDias(hoje, DIAS_PADRAO);
    abrir("d-emprestar");
    formEmp.elements.primeiro_nome.focus();
  }
  // Se mudar a data de retirada, o prazo acompanha.
  formEmp.elements.data_retirada.addEventListener("change", (e) => {
    if (e.target.value) formEmp.elements.prazo.value = somarDias(e.target.value, DIAS_PADRAO);
  });
  // Se digitarem o nome completo, ajuda a separar.
  formEmp.elements.primeiro_nome.addEventListener("blur", (e) => {
    const partes = e.target.value.trim().split(/\s+/);
    if (partes.length > 1) {
      e.target.value = partes[0];
      if (!formEmp.elements.inicial.value) formEmp.elements.inicial.value = partes[partes.length - 1][0].toUpperCase();
      recado("Guardamos só o primeiro nome e a inicial 😉");
    }
  });
  aoEnviar(formEmp, $("#emprestar-erro"), async (f) => {
    const r = await rpc("emprestar", {
      p_senha: senha, p_livro_id: livroEmprestar.id,
      p_primeiro_nome: f.get("primeiro_nome").trim().split(/\s+/)[0],
      p_inicial: f.get("inicial"),
      p_data_retirada: f.get("data_retirada"), p_prazo: f.get("prazo"),
    });
    $("#d-emprestar").close();
    recado(`Emprestado para ${r.crianca} 🎒`);
    await carregar();
  });

  // ---------- Prazo ----------
  const formPrazo = $("#form-prazo");
  let livroPrazo = null;
  function abrirPrazo(l) {
    livroPrazo = l;
    formPrazo.reset();
    $("#prazo-livro").textContent = `${numFmt(l.numero)} · ${l.titulo}`;
    const a = ativos.get(l.id);
    formPrazo.elements.prazo.value = somarDias(hojeISO(), DIAS_PADRAO);
    if (a) formPrazo.elements.prazo.min = a.data_retirada;
    abrir("d-prazo");
  }
  aoEnviar(formPrazo, $("#prazo-erro"), async (f) => {
    await rpc("alterar_prazo", { p_senha: senha, p_livro_id: livroPrazo.id, p_prazo: f.get("prazo") });
    $("#d-prazo").close();
    recado(`Novo prazo: ${dataBR(f.get("prazo"))} 📅`);
    await carregar();
  });

  // ---------- Histórico ----------
  async function abrirHistorico(l) {
    $("#historico-livro").textContent = `${numFmt(l.numero)} · ${l.titulo}`;
    const box = $("#historico-conteudo");
    box.innerHTML = "<p>Carregando…</p>";
    abrir("d-historico");
    try {
      const r = await rpc("historico", { p_senha: senha, p_livro_id: l.id });
      box.innerHTML = r.dados.length
        ? `<div class="tabela-rolagem"><table><thead><tr><th>Criança</th><th>Retirou</th><th>Prazo</th><th>Devolveu</th></tr></thead><tbody>` +
          r.dados.map((h) => `<tr><td>${esc(h.crianca)}</td><td>${dataBR(h.data_retirada)}</td><td>${dataBR(h.prazo)}</td>
            <td>${h.data_devolucao ? dataBR(h.data_devolucao) : "<b>📖 Ainda está lendo</b>"}</td></tr>`).join("") +
          `</tbody></table></div>`
        : "<p>Ninguém pegou este livro ainda. 🌱</p>";
    } catch (e) {
      box.innerHTML = `<p class="erro">${esc(e.message)}</p>`;
    }
  }

  // ---------- Devolver / Apagar ----------
  async function devolver(l) {
    const a = ativos.get(l.id);
    const ok = await confirmar("↩️ Devolver livro", `Confirmar a devolução de “${l.titulo}”${a ? ` (com ${a.crianca})` : ""}?`, "Sim, devolveu");
    if (!ok) return;
    try {
      await rpc("devolver", { p_senha: senha, p_livro_id: l.id });
      recado("Livro devolvido! Obrigado 💚");
      await carregar();
    } catch (e) { recado(e.message, true); }
  }

  async function apagar(l) {
    const ok = await confirmar("🗑️ Apagar livro?",
      `Tem certeza que quer APAGAR “${l.titulo}” (${numFmt(l.numero)})? O histórico de empréstimos dele também será apagado. Isso não pode ser desfeito.`,
      "Sim, apagar");
    if (!ok) return;
    try {
      await rpc("apagar_livro", { p_senha: senha, p_livro_id: l.id });
      recado("Livro apagado.");
      await carregar();
    } catch (e) { recado(e.message, true); }
  }

  // Cliques nos botões dos cartões
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-acao]");
    if (!b) return;
    const l = livros.find((x) => x.id === Number(b.dataset.id));
    if (!l) return;
    const acoes = { emprestar: abrirEmprestar, devolver, prazo: abrirPrazo, historico: abrirHistorico, editar: abrirLivro, apagar };
    acoes[b.dataset.acao]?.(l);
  });

  // ---------- Busca e filtros ----------
  ["#busca", "#f-faixa", "#f-genero", "#f-tamanho", "#f-ilustracao", "#f-status"].forEach((s) =>
    $(s).addEventListener("input", desenharLivros));

  // =========================================================
  //  PLANILHAS (CSV)
  // =========================================================

  // Lê um CSV (aceita vírgula ou ponto e vírgula, e textos entre aspas).
  function lerCSV(texto) {
    texto = texto.replace(/^﻿/, "");
    const primeira = texto.split(/\r?\n/)[0] || "";
    const sep = (primeira.match(/;/g) || []).length > (primeira.match(/,/g) || []).length ? ";"
      : (primeira.includes("\t") && !primeira.includes(",") ? "\t" : ",");
    const linhas = [];
    let linha = [], campo = "", aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (aspas) {
        if (c === '"') {
          if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false;
        } else campo += c;
      } else if (c === '"') aspas = true;
      else if (c === sep) { linha.push(campo); campo = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && texto[i + 1] === "\n") i++;
        linha.push(campo); linhas.push(linha); linha = []; campo = "";
      } else campo += c;
    }
    if (campo !== "" || linha.length) { linha.push(campo); linhas.push(linha); }
    return linhas.filter((l) => l.some((c) => c.trim() !== ""));
  }

  // Descobre qual coluna é qual, mesmo com nomes um pouco diferentes.
  const APELIDOS = {
    numero: ["numero", "n", "no", "num", "nº", "n°", "codigo", "adesivo"],
    titulo: ["titulo", "livro", "nome", "nomedolivro"],
    autor: ["autor", "autora", "autores", "autoria", "escritor"],
    faixa_etaria: ["faixaetaria", "faixa", "idade", "idades", "faixadeidade"],
    genero: ["genero", "categoria", "tipo", "tema"],
    tamanho: ["tamanho", "extensao"],
    ilustracao: ["ilustracao", "ilustrado", "temilustracao", "ilustracoes", "ilustrada"],
    origem: ["origem", "procedencia", "veiode"],
    observacoes: ["observacoes", "observacao", "obs", "notas", "comentarios"],
  };
  function chaveColuna(nome) {
    const n = semAcento(nome).replace(/[^a-z0-9º°]/g, "");
    for (const [campo, lista] of Object.entries(APELIDOS)) if (lista.includes(n)) return campo;
    return null;
  }

  function normFaixa(v) {
    const t = semAcento(v).replace(/\s*anos?/, "").replace(/\s*(a|ate|-|–)\s*/, "-").replace(/\s+/g, "");
    if (!t) return "";
    if (["0-3", "4-6", "7-9", "10-12"].includes(t)) return t;
    if (/^13/.test(t) || t.includes("+") || t.includes("mais")) return "13+";
    return v.trim(); // inválido: o servidor vai avisar
  }
  function normTamanho(v) {
    const t = semAcento(v);
    if (!t) return "";
    if (t.startsWith("cur")) return "curto";
    if (t.startsWith("med")) return "médio";
    if (t.startsWith("lon") || t.startsWith("gra")) return "longo";
    return v.trim();
  }
  function normOrigem(v) {
    const t = semAcento(v);
    if (!t) return "";
    if (t.startsWith("doa")) return "doação";
    if (t.includes("elis")) return "casa da Elis";
    return "outro";
  }
  function normSimNao(v) {
    const t = semAcento(v);
    if (["sim", "s", "x", "yes", "true", "1", "com"].includes(t)) return true;
    if (["nao", "n", "no", "false", "0", "sem"].includes(t)) return false;
    return null;
  }

  let paraImportar = [];
  $("#b-importar").addEventListener("click", () => {
    $("#importar-arquivo").value = "";
    $("#importar-previa").innerHTML = "";
    $("#importar-confirmar").disabled = true;
    paraImportar = [];
    abrir("d-importar");
  });

  $("#importar-arquivo").addEventListener("change", async (ev) => {
    const arq = ev.target.files[0];
    const erro = $("#importar-erro");
    erro.textContent = "";
    $("#importar-previa").innerHTML = "";
    $("#importar-confirmar").disabled = true;
    paraImportar = [];
    if (!arq) return;

    let texto = await arq.text();
    // Arquivos salvos pelo Excel às vezes não vêm em UTF-8.
    if (texto.includes("�")) texto = new TextDecoder("windows-1252").decode(await arq.arrayBuffer());

    const linhas = lerCSV(texto);
    if (linhas.length < 2) { erro.textContent = "A planilha está vazia ou só tem o cabeçalho."; return; }

    const colunas = linhas[0].map(chaveColuna);
    if (!colunas.includes("titulo")) {
      erro.textContent = "Não encontrei a coluna “titulo”. Use o modelo de planilha como base.";
      return;
    }
    const vistos = new Set();
    for (let i = 1; i < linhas.length; i++) {
      const bruto = {};
      colunas.forEach((c, j) => { if (c && bruto[c] === undefined) bruto[c] = (linhas[i][j] ?? "").trim(); });
      const numero = (bruto.numero || "").replace(/\D/g, "");
      // A cópia de segurança repete o livro uma vez por empréstimo: pega só a primeira.
      if (numero && vistos.has(numero)) continue;
      if (numero) vistos.add(numero);
      paraImportar.push({
        _linha: i + 1,
        numero: numero ? String(Number(numero)) : "",
        titulo: bruto.titulo || "",
        autor: bruto.autor || "",
        faixa_etaria: normFaixa(bruto.faixa_etaria || ""),
        genero: bruto.genero || "",
        tamanho: normTamanho(bruto.tamanho || ""),
        ilustracao: normSimNao(bruto.ilustracao || ""),
        origem: normOrigem(bruto.origem || ""),
        observacoes: bruto.observacoes || "",
      });
    }

    const mostrar = paraImportar.slice(0, 50);
    $("#importar-previa").innerHTML =
      `<p><b>${paraImportar.length} livros</b> encontrados${paraImportar.length > 50 ? " (mostrando os 50 primeiros)" : ""}:</p>
      <div class="tabela-rolagem"><table><thead><tr><th>Nº</th><th>Título</th><th>Autor</th><th>Idade</th><th>Gênero</th><th>Tamanho</th><th>Ilustr.</th><th>Origem</th></tr></thead><tbody>` +
      mostrar.map((l) => `<tr><td>${l.numero ? esc(numFmt(l.numero)) : "<i>auto</i>"}</td><td>${esc(l.titulo) || '<b style="color:#C0392B">faltando!</b>'}</td>
        <td>${esc(l.autor)}</td><td>${esc(l.faixa_etaria)}</td><td>${esc(l.genero)}</td><td>${esc(l.tamanho)}</td>
        <td>${l.ilustracao === true ? "sim" : l.ilustracao === false ? "não" : ""}</td><td>${esc(l.origem)}</td></tr>`).join("") +
      `</tbody></table></div>`;
    $("#importar-confirmar").disabled = !paraImportar.length;
  });

  $("#importar-confirmar").addEventListener("click", async () => {
    const botao = $("#importar-confirmar");
    botao.disabled = true;
    botao.textContent = "Importando…";
    try {
      const r = await rpc("importar_livros", { p_senha: senha, p_livros: paraImportar });
      let msg = `✅ ${r.inseridos} livros importados.`;
      if (r.pulados.length) {
        msg += ` ${r.pulados.length} pulados:`;
        $("#importar-previa").innerHTML = `<p><b>${esc(msg)}</b></p><ul>` +
          r.pulados.map((p) => `<li>Linha ${p.linha}: ${esc(p.motivo)}</li>`).join("") + "</ul>";
      } else {
        $("#importar-previa").innerHTML = `<p><b>${esc(msg)}</b> 🎉</p>`;
      }
      paraImportar = [];
      recado(msg);
      await carregar();
    } catch (e) {
      $("#importar-erro").textContent = e.message;
      botao.disabled = false;
    } finally {
      botao.textContent = "Importar";
    }
  });

  // ---------- Baixar cópia (backup) ----------
  function campoCSV(v) {
    const t = v === null || v === undefined ? "" : String(v);
    return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  }
  function baixar(nome, texto) {
    const blob = new Blob(["﻿" + texto], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  $("#b-backup").addEventListener("click", async () => {
    try {
      const r = await rpc("backup", { p_senha: senha });
      const porLivro = new Map();
      for (const e of r.emprestimos) {
        if (!porLivro.has(e.livro_id)) porLivro.set(e.livro_id, []);
        porLivro.get(e.livro_id).push(e);
      }
      const cab = ["numero", "titulo", "autor", "faixa_etaria", "genero", "tamanho", "ilustracao", "origem", "observacoes",
        "situacao", "crianca", "data_retirada", "prazo", "data_devolucao"];
      const linhas = [cab.join(";")];
      for (const l of r.livros) {
        const base = [l.numero, l.titulo, l.autor, l.faixa_etaria, l.genero, l.tamanho,
          l.ilustracao === true ? "sim" : l.ilustracao === false ? "não" : "", l.origem, l.observacoes];
        const emps = porLivro.get(l.id) || [];
        const aberto = emps.some((e) => !e.data_devolucao);
        const situacao = aberto ? "emprestado" : "disponível";
        if (!emps.length) linhas.push([...base, situacao, "", "", "", ""].map(campoCSV).join(";"));
        for (const e of emps) {
          linhas.push([...base, situacao, e.crianca, dataBR(e.data_retirada), dataBR(e.prazo), dataBR(e.data_devolucao)].map(campoCSV).join(";"));
        }
      }
      baixar(`biblioteca-ics-copia-${hojeISO()}.csv`, linhas.join("\r\n"));
      recado("Cópia baixada! Guarde em lugar seguro 💾");
    } catch (e) { recado(e.message, true); }
  });

  // =========================================================
  //  INÍCIO
  // =========================================================
  function configOk() {
    const url = CFG.SUPABASE_URL || "", chave = CFG.SUPABASE_CHAVE_PUBLICA || "";
    return /^https:\/\/.+/.test(url) && chave && !chave.startsWith("COLE_AQUI");
  }

  if (!window.supabase || !configOk()) {
    const aviso = $("#aviso-config");
    aviso.hidden = false;
    aviso.innerHTML = !window.supabase
      ? "😕 Não consegui carregar o Supabase. Confira sua internet e recarregue a página."
      : "⚙️ <b>Quase lá!</b> Falta colocar a URL e a chave do Supabase no arquivo <code>config.js</code>. Veja o passo 4 do <b>GUIA.md</b>.";
    $("#lista-livros").innerHTML = "";
    return;
  }

  sb = window.supabase.createClient(CFG.SUPABASE_URL.replace(/\/+$/, ""), CFG.SUPABASE_CHAVE_PUBLICA, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  atualizarModo();
  carregar();
})();
