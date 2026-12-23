"use strict";
const HUMORES = [
  ["preciso de colo", "#8EA2D8"],
  ["meio pra baixo", "#7CC0D3"],
  ["de boa", "#93CBAE"],
  ["feliz", "#F2B84B"],
  ["radiante", "#FB8A68"],
];
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const hora = (d) => new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const diaCurto = (d) => new Date(d).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");

let sb, eu = null, par = null, canal = null, espera = null, ultimoToqueVisto = null;
let autenticacaoEmAndamento = false;

function bloquearBotoesAuth(bloquear) {
  $("#form-login").querySelectorAll("button").forEach((botao) => {
    botao.disabled = bloquear;
  });
}

function mostrar(id) {
  for (const t of ["tela-carregando", "tela-login", "tela-recuperar", "tela-parear", "app"]) $("#" + t).hidden = t !== id;
}
function abrirAba(nome) {
  for (const a of ["inicio", "humor", "ajustes"]) $("#aba-" + a).hidden = a !== nome;
  $$("nav button").forEach((b) => b.dataset.aba === nome ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  scrollTo(0, 0);
}

/* ---------- barbante ---------- */
let quadro;
function balancar(sentido) {
  const fio = $("#barbante");
  cancelAnimationFrame(quadro);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const inicio = performance.now();
  (function passo(agora) {
    const t = Math.max(0, (agora - inicio) / 1000);
    const forca = Math.exp(-2.2 * t);
    const y = 170 + Math.sin(t * 18) * 70 * forca;
    const x = 175 - sentido * Math.cos(t * 6) * 90 * forca;
    fio.setAttribute("d", `M62 62 Q${x.toFixed(1)} ${y.toFixed(1)} 288 62`);
    if (t < 2.2) quadro = requestAnimationFrame(passo);
    else fio.setAttribute("d", "M62 62 Q175 170 288 62");
  })(inicio);
}

/* ---------- login e pareamento ---------- */
const ERROS = {
  codigo_invalido: "Código errado, vencido ou já usado.",
  codigo_proprio: "Esse é o seu código. Mande para a outra pessoa.",
  ja_pareado: "Essa conta já está pareada.",
  "Invalid login credentials": "E-mail ou senha incorretos.",
  "User already registered": "Esse e-mail já tem conta. Toque em Entrar; não tente cadastrar novamente.",
  email_exists: "Esse e-mail já tem conta. Toque em Entrar.",
  user_already_exists: "Esse e-mail já tem conta. Toque em Entrar.",
  "Signups not allowed for this instance": "Novos cadastros estão fechados.",
  "Email not confirmed": "Seu e-mail ainda não foi confirmado. Abra o e-mail enviado pelo Supabase e clique no link de confirmação.",
};

function explicar(e) {
  const codigo = String(e?.code || "").toLowerCase();
  const mensagem = String(e?.message || "").toLowerCase();
  if (codigo.includes("over_email_send_rate_limit") || mensagem.includes("email rate limit")) {
    return "O limite de envio de e-mails do Supabase foi atingido. No serviço grátis padrão são 2 e-mails por hora para o projeto inteiro. Não clique novamente: aguarde a liberação do limite ou configure um SMTP próprio no Supabase.";
  }
  if (codigo.includes("over_request_rate_limit") || (e?.status === 429 && !mensagem.includes("email"))) {
    return "Muitas tentativas em pouco tempo. Pare de tentar e aguarde alguns minutos antes de entrar novamente.";
  }
  if (codigo.includes("email_address_not_authorized")) {
    return "O serviço de e-mail padrão do Supabase só envia para endereços autorizados da equipe do projeto. Para enviar a qualquer e-mail, configure um SMTP próprio.";
  }
  if (codigo.includes("email_not_confirmed") || mensagem === "email not confirmed") {
    return "Seu e-mail ainda não foi confirmado. Abra a mensagem de confirmação e clique no link antes de entrar.";
  }
  if (codigo.includes("invalid_credentials") || mensagem.includes("invalid login credentials")) {
    return "O Supabase não reconheceu a combinação de e-mail e senha. Confira o e-mail e a senha. Se você acabou de criar a conta, confirme primeiro o e-mail recebido. Se esqueceu a senha, use “Esqueci minha senha”.";
  }
  const chave = e?.message || e?.code || "sem mensagem";
  return `Erro: ${ERROS[chave] || chave}` + (e?.code ? ` | Código: ${e.code}` : "") + (e?.status ? ` | HTTP: ${e.status}` : "");
}

async function autenticar(criar) {
  if (autenticacaoEmAndamento) return;
  if (!$("#form-login").reportValidity()) return;
  const dados = { email: $("#email").value.trim().toLowerCase(), password: $("#senha").value };
  autenticacaoEmAndamento = true;
  bloquearBotoesAuth(true);
  try {
    const { data, error } = criar
      ? await sb.auth.signUp({
          ...dados,
          options: {
            emailRedirectTo: new URL("./", window.location.href).href,
          },
        })
      : await sb.auth.signInWithPassword(dados);
    if (error) return alert(explicar(error));
    if (!data.session && data.user?.identities?.length === 0) {
      return alert("Esse e-mail já tem uma conta. Use Entrar ou toque em “Esqueci minha senha” para recuperar o acesso.");
    }
    if (!data.session) return alert("Conta criada. Confirme pelo e-mail e depois toque em Entrar. Confira também a caixa de spam.");
    eu = data.session.user;
    await carregarPar();
  } catch (e) {
    console.error("Falha ao autenticar no Supabase:", e);
    alert(explicar(e));
  } finally {
    autenticacaoEmAndamento = false;
    bloquearBotoesAuth(false);
  }
}

async function carregarPar() {
  clearTimeout(espera);
  const { data: membros, error } = await sb.from("membros").select("user_id, nome, casal_id");
  if (error) { mostrar("tela-carregando"); $("#msg-carregando").textContent = "Sem conexão. Tentando de novo…"; espera = setTimeout(carregarPar, 4000); return; }
  const meu = membros.find((m) => m.user_id === eu.id);
  par = membros.find((m) => m.user_id !== eu.id) || null;
  if (meu) $("#nome").value = meu.nome;
  else if (!$("#nome").value.trim()) $("#nome").value = membros.length === 0 ? "João" : "Maju";
  if (meu && par) return entrarNoApp();

  desligarCanal();
  mostrar("tela-parear");
  if (meu) {
    const { data } = await sb.from("casais").select("codigo").maybeSingle();
    $("#meu-codigo").textContent = data?.codigo || "";
    $("#caixa-codigo").hidden = !data?.codigo;
    $("#criar-codigo").textContent = "Gerar outro código";
    espera = setTimeout(carregarPar, 4000);
  } else {
    $("#caixa-codigo").hidden = true;
    $("#criar-codigo").textContent = "Criar código";
  }
}

function pegarNome() {
  const nome = $("#nome").value.trim();
  if (!nome) { alert("Escreva seu nome primeiro."); $("#nome").focus(); }
  return nome;
}

/* ---------- tela principal ---------- */
async function entrarNoApp() {
  $$(".nome-par").forEach((e) => (e.textContent = par.nome));
  $("#nome-par-svg").textContent = par.nome;
  mostrar("app");
  if (!canal) {
    canal = sb.channel("casal")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "toques" }, atualizar)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "humores" }, atualizar)
      .subscribe();
  }
  await atualizar();
  await conferirAvisos();
}

async function atualizar() {
  if (!par) return;
  const desde = new Date(); desde.setHours(0, 0, 0, 0); desde.setDate(desde.getDate() - 6);
  const [atual, semana, toque, meu] = await Promise.all([
    sb.from("humores").select("*").eq("user_id", par.user_id).order("criado_em", { ascending: false }).limit(1),
    sb.from("humores").select("*").eq("user_id", par.user_id).gte("criado_em", desde.toISOString()).order("criado_em", { ascending: false }).limit(200),
    sb.from("toques").select("*").order("criado_em", { ascending: false }).limit(1),
    sb.from("humores").select("*").eq("user_id", eu.id).order("criado_em", { ascending: false }).limit(1),
  ]);
  if (atual.error || semana.error || toque.error || meu.error) {
    // Pode ter sido o par desfeito ou só falta de internet
    $("#status-toque").textContent = "Sem conexão no momento.";
    return;
  }
  const h = atual.data[0];
  $("#humor-par").textContent = h ? HUMORES[h.nivel - 1][0] : "sem humor ainda";
  $("#recado-par").textContent = h?.recado ? `“${h.recado}”` : "";
  $("#cartao-humor-par").style.boxShadow = h ? `inset 0 -8px 0 ${HUMORES[h.nivel - 1][1]}` : "";

  const t = toque.data[0];
  if (t) {
    const hoje = new Date(t.criado_em).toDateString() === new Date().toDateString();
    $("#ultimo-toque").textContent = hora(t.criado_em);
    $("#quem-toque").textContent = `${t.de === eu.id ? "seu" : "de " + par.nome}${hoje ? "" : ", " + diaCurto(t.criado_em)}`;
    const novo = ultimoToqueVisto !== null && t.id !== ultimoToqueVisto;
    if (novo && t.de !== eu.id) { balancar(-1); $("#status-toque").textContent = `${par.nome} puxou o barbante!`; }
    ultimoToqueVisto = t.id;
  } else ultimoToqueVisto = 0;

  if (meu.data[0] && !termometroMexido) { $("#nivel").value = meu.data[0].nivel; pintarTermometro(); }
  desenharSemana(semana.data);
}

function desenharSemana(lista) {
  const svg = $("#contas");
  const dias = [...Array(7)].map((_, i) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - 6 + i); return d; });
  // A lista vem do mais novo para o mais antigo: o primeiro de cada dia é o que vale
  const pontos = dias.map((d, i) => ({ d, x: 22 + i * 46, h: lista.find((h) => new Date(h.criado_em).toDateString() === d.toDateString()) }));
  const y = (n) => 82 - (n - 1) * 17;
  const com = pontos.filter((p) => p.h);
  svg.innerHTML = `<polyline points="${com.map((p) => `${p.x},${y(p.h.nivel)}`).join(" ")}"/>` +
    com.map((p) => `<circle cx="${p.x}" cy="${y(p.h.nivel)}" r="11" fill="${HUMORES[p.h.nivel - 1][1]}"/>`).join("") +
    pontos.map((p) => `<text x="${p.x}" y="108">${diaCurto(p.d)}</text>`).join("");
  svg.setAttribute("aria-label", "Humor por dia: " + (com.map((p) => `${diaCurto(p.d)} ${HUMORES[p.h.nivel - 1][0]}`).join(", ") || "nenhum registro"));

  $("#historico").replaceChildren(...lista.map((h) => {
    const li = document.createElement("li");
    li.style.setProperty("--c", HUMORES[h.nivel - 1][1]);
    const quando = document.createElement("small");
    quando.textContent = `${diaCurto(h.criado_em)}, ${hora(h.criado_em)}`;
    li.append(quando, HUMORES[h.nivel - 1][0] + (h.recado ? ` · ${h.recado}` : ""));
    return li;
  }));
}

let termometroMexido = false;
function pintarTermometro() {
  const [nome, cor] = HUMORES[$("#nivel").value - 1];
  $("#nome-humor").textContent = nome;
  $("#nivel").setAttribute("aria-valuetext", nome);
  $("#termometro").style.setProperty("--cor", cor);
}

async function pensar() {
  const botao = $("#pensando");
  botao.disabled = true;
  balancar(1);
  $("#status-toque").textContent = "Enviando…";
  const { data, error } = await sb.functions.invoke("toque", { method: "POST" });
  if (error) {
    $("#status-toque").textContent = error.context?.status === 429 ? "Calma, o barbante ainda está balançando. Espere uns segundos." : "O toque não foi. Tente de novo.";
  } else {
    $("#status-toque").textContent = data.enviados ? "Toque enviado." : `Toque salvo, mas ${par.nome} ainda não ativou as notificações.`;
    await atualizar();
  }
  botao.disabled = false;
}

/* ---------- notificações ---------- */
const ehIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const instalado = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const temPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function base64ParaBytes(texto) {
  const b = atob((texto + "=".repeat((4 - (texto.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function assinar() {
  const reg = await navigator.serviceWorker.ready;
  const chave = base64ParaBytes(CONFIG.VAPID_PUBLIC_KEY);
  let sub = await reg.pushManager.getSubscription();
  if (sub && new Uint8Array(sub.options.applicationServerKey).join() !== chave.join()) { await sub.unsubscribe(); sub = null; }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
  const j = sub.toJSON();
  const { error } = await sb.rpc("salvar_assinatura", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
  if (error) throw error;
}

function avisos(texto, ativo) {
  $("#status-avisos").textContent = texto;
  $("#ativar").textContent = ativo ? "Notificações ativadas" : "Ativar notificações";
  $("#ativar").disabled = ativo;
  $("#atalho-avisos").hidden = ativo;
}

async function conferirAvisos() {
  $("#instrucao-ios").hidden = !ehIOS || instalado();
  if (!temPush()) return avisos(ehIOS ? "Adicione o app à tela inicial para liberar este botão." : "Este navegador não aceita notificações. Use o Chrome.", false);
  if (Notification.permission === "denied") return avisos("Os avisos estão bloqueados. Libere nas configurações do celular.", false);
  if (Notification.permission !== "granted") return avisos("", false);
  try { await assinar(); avisos("Este celular já recebe os toques.", true); }
  catch (e) { console.error(e); avisos("Não consegui registrar este celular. Toque no botão para tentar de novo.", false); }
}

async function ativar() {
  if (!temPush()) { abrirAba("ajustes"); return conferirAvisos(); }
  const resposta = await Notification.requestPermission(); // precisa vir direto do toque no botão
  if (resposta !== "granted") abrirAba("ajustes");
  await conferirAvisos();
}

/* ---------- sair ---------- */
function desligarCanal() {
  if (canal) sb.removeChannel(canal);
  canal = null; ultimoToqueVisto = null;
}
async function limpar() {
  clearTimeout(espera); desligarCanal(); eu = par = null; termometroMexido = false;
  $("#form-login").reset(); $("#form-codigo").reset(); $("#nome").value = ""; $("#recado").value = "";
  abrirAba("inicio"); mostrar("tela-login");
}
async function sair() {
  if ("serviceWorker" in navigator) {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) { await sb.from("assinaturas").delete().eq("endpoint", sub.endpoint); await sub.unsubscribe(); }
  }
  await sb.auth.signOut({ scope: "local" });
  await limpar();
}

/* ---------- início ---------- */
function ligar() {
  $("#form-login").addEventListener("submit", (e) => { e.preventDefault(); autenticar(false); });
  $("#form-recuperar").addEventListener("submit", async (e) => {
    e.preventDefault();
    const senha = $("#nova-senha").value;
    if (senha.length < 6) return alert("A senha precisa ter pelo menos 6 caracteres.");
    if (senha !== $("#confirmar-senha").value) return alert("As senhas não são iguais.");
    const { error } = await sb.auth.updateUser({ password: senha });
    if (error) return alert(explicar(error));
    $("#form-recuperar").reset();
    alert("Senha alterada! Entre com a nova senha.");
    await sb.auth.signOut({ scope: "local" });
    mostrar("tela-login");
  });
  $("#criar-conta").addEventListener("click", () => autenticar(true));
  $("#mostrar-senha").addEventListener("click", () => {
    const campo = $("#senha");
    const mostrarSenha = campo.type === "password";
    campo.type = mostrarSenha ? "text" : "password";
    $("#mostrar-senha").textContent = mostrarSenha ? "Ocultar senha" : "Mostrar senha";
  });
  $("#recuperar-senha").addEventListener("click", async () => {
    const email = $("#email").value.trim().toLowerCase();
    if (!email) return alert("Digite seu e-mail primeiro.");
    if (autenticacaoEmAndamento) return;
    autenticacaoEmAndamento = true;
    bloquearBotoesAuth(true);
    try {
      const { error } = await sb.auth.resetPasswordForEmail(email, {
        redirectTo: new URL("./", window.location.href).href,
      });
      if (error) return alert(explicar(error));
      alert("Se esse e-mail estiver cadastrado, você receberá as instruções para criar uma nova senha. Confira também o spam.");
    } catch (e) {
      console.error("Falha ao solicitar recuperação de senha:", e);
      alert(explicar(e));
    } finally {
      autenticacaoEmAndamento = false;
      bloquearBotoesAuth(false);
    }
  });
  $("#reenviar-confirmacao").addEventListener("click", async () => {
    if (autenticacaoEmAndamento) return;
    const email = $("#email").value.trim();
    if (!email) return alert("Digite seu e-mail primeiro.");
    autenticacaoEmAndamento = true;
    bloquearBotoesAuth(true);
    try {
      const { error } = await sb.auth.resend({
        type: "signup",
        email,
        options: {
          emailRedirectTo: new URL("./", window.location.href).href,
        },
      });
      if (error) return alert(explicar(error));
      alert("Enviei o e-mail de confirmação. Abra a mensagem mais recente e clique no link.");
    } catch (e) {
      console.error("Falha ao reenviar confirmação:", e);
      alert(explicar(e));
    } finally {
      autenticacaoEmAndamento = false;
      bloquearBotoesAuth(false);
    }
  });
  $("#criar-codigo").addEventListener("click", async () => {
    const nome = pegarNome(); if (!nome) return;
    const { error } = await sb.rpc("criar_casal", { p_nome: nome });
    if (error) alert(explicar(error));
    await carregarPar();
  });
  $("#form-codigo").addEventListener("submit", async (e) => {
    e.preventDefault();
    const nome = pegarNome(); if (!nome) return;
    const { error } = await sb.rpc("entrar_casal", { p_codigo: $("#codigo").value, p_nome: nome });
    if (error) return alert(explicar(error));
    await carregarPar();
  });
  $$("nav button").forEach((b) => b.addEventListener("click", () => abrirAba(b.dataset.aba)));
  $("#cartao-humor-par").addEventListener("click", () => abrirAba("humor"));
  $("#pensando").addEventListener("click", pensar);
  $("#nivel").addEventListener("input", () => { termometroMexido = true; pintarTermometro(); });
  $("#enviar-humor").addEventListener("click", async () => {
    const { error } = await sb.from("humores").insert({ nivel: Number($("#nivel").value), recado: $("#recado").value.trim() || null });
    $("#status-humor").textContent = error ? "Não foi. Tente de novo." : `Enviado. ${par.nome} já pode ver.`;
    if (!error) { $("#recado").value = ""; termometroMexido = false; }
  });
  $("#ativar").addEventListener("click", ativar);
  $("#atalho-avisos").addEventListener("click", ativar);
  $$(".sair").forEach((b) => b.addEventListener("click", sair));
  $("#desfazer").addEventListener("click", async () => {
    if (!confirm("Isso apaga o par e todo o histórico dos DOIS. Continuar?")) return;
    const { error } = await sb.rpc("desfazer_par");
    if (error) return alert(explicar(error));
    desligarCanal(); par = null; abrirAba("inicio"); await carregarPar();
  });
  // O iPhone congela o app em segundo plano: ao voltar, recarrega tudo
  document.addEventListener("visibilitychange", () => { if (!document.hidden && eu && par) carregarPar(); });
  navigator.serviceWorker?.addEventListener("message", () => atualizar());
}

async function iniciar() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(console.error);
  if (!window.supabase) { $("#msg-carregando").textContent = "Sem conexão. Abra de novo quando a internet voltar."; return; }
  if (CONFIG.SUPABASE_URL.includes("SEU-PROJETO")) { $("#msg-carregando").textContent = "Falta preencher o arquivo config.js (veja o guia)."; return; }
  // Versão de diagnóstico para confirmar que o navegador carregou este arquivo.
  console.info("[Barbante] versão 6 carregada.");
  // Preserva os cabeçalhos da requisição e garante o envio da chave pública.
  const fetchComApikey = (entrada, opcoes = {}) => {
    const cabecalhos = new Headers(entrada instanceof Request ? entrada.headers : undefined);
    new Headers(opcoes.headers || {}).forEach((valor, nome) => cabecalhos.set(nome, valor));
    cabecalhos.set("apikey", CONFIG.SUPABASE_KEY);
    console.info("[Barbante] Requisição Supabase; cabeçalho apikey presente:", cabecalhos.has("apikey"));
    return fetch(entrada, { ...opcoes, headers: cabecalhos });
  };
  sb = supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, {
    global: {
      headers: { apikey: CONFIG.SUPABASE_KEY },
      fetch: fetchComApikey,
    },
  });
  sb.auth.onAuthStateChange((evento) => {
    if (evento === "PASSWORD_RECOVERY") mostrar("tela-recuperar");
  });
  ligar();
  pintarTermometro();
  $(".dica-instalar").hidden = !ehIOS || instalado();
  const { data } = await sb.auth.getSession();
  if (!data.session) return mostrar("tela-login");
  eu = data.session.user;
  await carregarPar();
}
iniciar();
