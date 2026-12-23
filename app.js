"use strict";
const HUMORES = [
  ["Mal humor", "#8EA2D8"],
  ["Triste", "#7CC0D3"],
  ["Normal", "#93CBAE"],
  ["Bom humor", "#F2B84B"],
  ["Feliz", "#FB8A68"],
];
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const hora = (d) => new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const diaCurto = (d) => new Date(d).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");

let sb, eu = null, par = null, canal = null, espera = null, ultimoToqueVisto = null;
let envioAtual = 0;
function mostrar(id) {
  for (const t of ["tela-carregando", "tela-parear", "app"]) $("#" + t).hidden = t !== id;
}
function abrirAba(nome) {
  for (const a of ["inicio", "humor", "ajustes"]) $("#aba-" + a).hidden = a !== nome;
  $$("nav button").forEach((b) => b.dataset.aba === nome ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  scrollTo(0, 0);
}

/* ---------- barbante ---------- */
let quadro;
function balancar(sentido = 1) {
  const fio = $("#barbante");
  cancelAnimationFrame(quadro);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    fio.setAttribute("d", "M62 62 Q175 170 288 62");
    return;
  }
  const inicio = performance.now();
  (function passo(agora) {
    const t = Math.max(0, (agora - inicio) / 1000);
    const forca = Math.exp(-1.55 * t);
    const y = 170 + Math.sin(t * 16) * 92 * forca;
    const x = 175 - sentido * Math.cos(t * 5.5) * 110 * forca;
    fio.setAttribute("d", `M62 62 Q${x.toFixed(1)} ${y.toFixed(1)} 288 62`);
    if (t < 3) quadro = requestAnimationFrame(passo);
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

async function carregarPar() {
  clearTimeout(espera);
  const { data: membros, error } = await sb.from("membros").select("user_id, nome, casal_id");
  if (error) { mostrar("tela-carregando"); $("#msg-carregando").textContent = "Sem conexão. Tentando de novo…"; espera = setTimeout(carregarPar, 4000); return; }
  const meu = membros.find((m) => m.user_id === eu.id);
  // Nunca misture pessoas de casais diferentes: pode existir convite antigo sem par.
  par = meu ? membros.find((m) => m.casal_id === meu.casal_id && m.user_id !== eu.id) || null : null;
  if (meu) $("#nome").value = meu.nome;
  else if (!$("#nome").value.trim()) $("#nome").value = "João";
  if (meu && par) return entrarNoApp();

  desligarCanal();
  mostrar("tela-parear");
  if (meu) {
    const { data } = await sb.from("casais").select("codigo").eq("id", meu.casal_id).maybeSingle();
    $("#meu-codigo").textContent = data?.codigo || "";
    $("#caixa-codigo").hidden = !data?.codigo;
    $("#criar-codigo").textContent = "Gerar novo convite";
    espera = setTimeout(carregarPar, 4000);
  } else {
    $("#caixa-codigo").hidden = true;
    $("#criar-codigo").textContent = "Criar convite";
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
  const nivel = Number($("#nivel").value);
  const [nome, cor] = HUMORES[nivel - 1] || HUMORES[2];
  $("#nome-humor").textContent = nome;
  $("#nivel").setAttribute("aria-valuetext", nome);
  $("#termometro").style.setProperty("--cor", cor);
  $$(".opcao-humor").forEach((botao) => {
    const selecionado = Number(botao.dataset.nivel) === nivel;
    botao.setAttribute("aria-pressed", String(selecionado));
  });
}

const MENSAGENS_TOQUE = {
  pensando: "Está pensando em você.",
  puxao: "Puxou o barbante para chamar você.",
  abraco: "Mandou um abraço bem apertado. 🤗",
  beijo: "Mandou um beijo. 😘",
  saudade: "Está com saudade de você. 💗",
  teamo: "Mandou um eu te amo daqueles. 💘",
  bomdia: "Desejou um dia lindo para você. ☀️",
  boanoite: "Mandou um beijo de boa noite. 🌙",
};

async function pensar(tipo = "pensando") {
  const envio = ++envioAtual;
  balancar(tipo === "beijo" ? -1 : 1);
  document.body.classList.remove("carinho-ativo");
  void document.body.offsetWidth;
  document.body.classList.add("carinho-ativo");
  setTimeout(() => document.body.classList.remove("carinho-ativo"), 720);
  navigator.vibrate?.(24);
  $("#status-toque").textContent = "Carinho a caminho…";
  try {
    const { data, error } = await sb.functions.invoke("toque", {
      method: "POST",
      body: { tipo },
    });
    if (error) {
      console.error("Falha ao enviar carinho:", error);
      if (envio === envioAtual) $("#status-toque").textContent = "Não consegui enviar. Confira a conexão e tente novamente.";
    } else {
      if (envio === envioAtual) {
        if (data.enviados > 0) {
          $("#status-toque").textContent = MENSAGENS_TOQUE[tipo] || "Carinho enviado!";
        } else if (!data.push_configurado) {
          $("#status-toque").textContent = "Carinho salvo, mas o servidor está sem configuração de notificações (VAPID).";
        } else if (!data.assinaturas) {
          $("#status-toque").textContent = "Carinho salvo, mas o outro celular ainda não tem uma assinatura de notificação ativa.";
        } else if (data.falhas > 0) {
          $("#status-toque").textContent = "Carinho salvo, mas o serviço de notificações recusou o envio. Confira a configuração VAPID.";
        } else {
          $("#status-toque").textContent = "Carinho salvo. O serviço aceitou o aviso, mas ainda não confirmou a entrega ao aparelho.";
        }
      }
      await atualizar();
    }
  } catch (erro) {
    console.error("Falha ao enviar carinho:", erro);
    if (envio === envioAtual) $("#status-toque").textContent = "Não consegui enviar agora. Confira sua conexão.";
  }
}

/* ---------- notificações ---------- */
const ehIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const instalado = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const temPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function base64ParaBytes(texto) {
  const b = atob((texto + "=".repeat((4 - (texto.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function assinar(forcarNova = false) {
  const reg = await navigator.serviceWorker.ready;
  const chave = base64ParaBytes(CONFIG.VAPID_PUBLIC_KEY);
  let sub = await reg.pushManager.getSubscription();
  if (forcarNova && sub) {
    await sub.unsubscribe();
    sub = null;
  }
  const chaveAtual = sub?.options?.applicationServerKey
    ? Array.from(new Uint8Array(sub.options.applicationServerKey)).join(",")
    : "";
  if (sub && chaveAtual !== Array.from(chave).join(",")) {
    await sub.unsubscribe();
    sub = null;
  }
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: chave,
    });
  }
  const j = sub.toJSON();
  if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) {
    throw new Error("O navegador criou uma assinatura incompleta.");
  }
  const { error } = await sb.rpc("salvar_assinatura", {
    p_endpoint: j.endpoint,
    p_p256dh: j.keys.p256dh,
    p_auth: j.keys.auth,
  });
  if (error) throw error;
  return sub;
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
  const registro = await navigator.serviceWorker.ready;
  const assinatura = await registro.pushManager.getSubscription();
  avisos(assinatura ? "Assinatura encontrada. Toque para renovar e sincronizar com o servidor." : "Toque para ativar as notificações neste celular.", false);
}

async function ativar() {
  if (!temPush()) {
    abrirAba("ajustes");
    return conferirAvisos();
  }
  const botao = $("#ativar");
  let ativado = false;
  botao.disabled = true;
  botao.textContent = "Ativando…";
  try {
    // A solicitação de permissão acontece diretamente após o toque do usuário.
    const resposta = Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();
    if (resposta !== "granted") {
      avisos("Permissão não concedida. Libere as notificações nas configurações do celular.", false);
      return;
    }
    await navigator.serviceWorker.ready;
    await assinar(false);
    ativado = true;
    avisos("Notificações ativadas neste celular. Faça o mesmo no outro aparelho.", true);
  } catch (erro) {
    console.error("Falha ao ativar notificações:", erro);
    avisos(`Não consegui ativar: ${erro?.message || "verifique a conexão e tente novamente."}`, false);
  } finally {
    botao.disabled = ativado;
    botao.textContent = ativado ? "Notificações ativadas" : "Tentar novamente";
  }
}

/* ---------- sair ---------- */
function desligarCanal() {
  if (canal) sb.removeChannel(canal);
  canal = null; ultimoToqueVisto = null;
}

/* ---------- início ---------- */
function ligar() {

  $("#criar-codigo").addEventListener("click", async () => {
    const nome = pegarNome(); if (!nome) return;
    const botao = $("#criar-codigo");
    botao.disabled = true;
    try {
      const { error } = await sb.rpc("criar_casal", { p_nome: nome });
      if (error) { alert(explicar(error)); return; }
      await carregarPar();
      $("#status-parear").textContent = "Convite pronto! Envie o link para a outra pessoa.";
    } catch (erro) {
      console.error(erro);
      $("#status-parear").textContent = "Não consegui criar o convite. Confira a internet e tente novamente.";
    } finally {
      botao.disabled = false;
    }
  });

  $("#compartilhar-codigo").addEventListener("click", async () => {
    const codigo = $("#meu-codigo").textContent.trim();
    if (!codigo) return;
    const convite = new URL("./", window.location.href);
    convite.searchParams.set("convite", codigo);
    const dados = { title: "Nosso convite do Barbante", text: "Abre esse convite para conectar nossos celulares no Barbante 💗", url: convite.href };
    try {
      if (navigator.share) await navigator.share(dados);
      else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(convite.href);
        $("#status-parear").textContent = "Link copiado! Agora é só enviar para Maju.";
      } else {
        $("#status-parear").textContent = "Copie este código e envie: " + codigo;
      }
    } catch (erro) {
      if (erro.name !== "AbortError") {
        console.error(erro);
        $("#status-parear").textContent = "Não consegui compartilhar. Envie o código: " + codigo;
      }
    }
  });
  $("#form-codigo").addEventListener("submit", async (e) => {
    e.preventDefault();
    if ($("#nome").value.trim() === "João") $("#nome").value = "Maju";
    const nome = pegarNome(); if (!nome) return;
    const { error } = await sb.rpc("entrar_casal", { p_codigo: $("#codigo").value, p_nome: nome });
    if (error) return alert(explicar(error));
    await carregarPar();
  });
  $$("nav button").forEach((b) => b.addEventListener("click", () => abrirAba(b.dataset.aba)));
  $("#cartao-humor-par").addEventListener("click", () => abrirAba("humor"));
  $("#pensando").addEventListener("click", () => pensar("pensando"));
  $$(".acao-carinho").forEach((botao) => botao.addEventListener("click", () => pensar(botao.dataset.toque)));
  $$(".opcao-humor").forEach((botao) => botao.addEventListener("click", () => {
    $("#nivel").value = botao.dataset.nivel;
    termometroMexido = true;
    pintarTermometro();
    navigator.vibrate?.(15);
  }));

  // Puxar o próprio fio com o dedo também envia um carinho.
  const alvo = $("#area-puxar");
  let inicioPuxao = null;
  let distanciaPuxao = 0;
  alvo.addEventListener("pointerdown", (evento) => {
    inicioPuxao = evento.clientY;
    distanciaPuxao = 0;
    alvo.setPointerCapture(evento.pointerId);
  });
  alvo.addEventListener("pointermove", (evento) => {
    if (inicioPuxao === null) return;
    distanciaPuxao = Math.max(-20, Math.min(105, evento.clientY - inicioPuxao));
    $("#barbante").setAttribute("d", `M62 62 Q175 ${170 + distanciaPuxao} 288 62`);
  });
  const soltarFio = () => {
    if (inicioPuxao === null) return;
    const puxou = distanciaPuxao > 24;
    inicioPuxao = null;
    $("#barbante").setAttribute("d", "M62 62 Q175 170 288 62");
    if (puxou) pensar("puxao");
  };
  alvo.addEventListener("pointerup", soltarFio);
  alvo.addEventListener("pointercancel", soltarFio);
  $("#enviar-humor").addEventListener("click", async () => {
    const botao = $("#enviar-humor");
    if (botao.disabled || !par) return;
    botao.disabled = true;
    $("#status-humor").textContent = "Enviando seu humor…";
    try {
      const { data, error } = await sb.functions.invoke("toque", {
        method: "POST",
        body: {
          acao: "humor",
          nivel: Number($("#nivel").value),
          recado: $("#recado").value.trim().slice(0, 140) || null,
        },
      });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.erro || "Não foi possível enviar o humor.");
      $("#status-humor").textContent = data.enviados > 0
        ? `Enviado! ${par.nome} recebeu seu humor.`
        : `Humor salvo, mas o aviso não chegou (${data.assinaturas || 0} aparelho(s) registrado(s)). Confira as notificações nos Ajustes.`;
      $("#recado").value = "";
      termometroMexido = false;
      await atualizar();
    } catch (erro) {
      console.error("Falha ao enviar humor:", erro);
      $("#status-humor").textContent = "Não consegui enviar. Confira a conexão e tente novamente.";
    } finally {
      botao.disabled = false;
    }
  });
  $("#ativar").addEventListener("click", ativar);
  $("#atalho-avisos").addEventListener("click", ativar);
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
  try {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch((erro) => console.error("Falha ao registrar cache:", erro));
    }
    if (!window.supabase || typeof window.supabase.createClient !== "function") {
      throw new Error("A biblioteca do Supabase não carregou. Verifique a conexão e tente novamente.");
    }
    if (!window.CONFIG || !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_KEY) {
      throw new Error("A configuração do Supabase não foi carregada.");
    }
    sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY);
    ligar();
    pintarTermometro();
    const { data, error: erroSessao } = await sb.auth.getSession();
    if (erroSessao) throw erroSessao;
    let sessao = data?.session || null;
    if (!sessao) {
      const { data: anonimo, error } = await sb.auth.signInAnonymously();
      if (error) {
        console.error("Falha ao criar acesso automático:", error);
        $("#msg-carregando").textContent = "Não consegui criar o acesso automático. Confira se o acesso anônimo está ativado no Supabase e tente novamente.";
        $("#ativar-acesso-anonimo").hidden = false;
        return;
      }
      sessao = anonimo?.session || null;
    }
    if (!sessao?.user?.id) throw new Error("O Supabase não retornou uma sessão válida.");
    eu = sessao.user;
    const parametros = new URLSearchParams(window.location.search);
    const convite = parametros.get("convite");
    if (convite) {
      history.replaceState({}, "", new URL("./", window.location.href).href);
      $("#nome").value = "Maju";
      mostrar("tela-parear");
      $("#status-parear").textContent = "Conectando ao convite…";
      const { error } = await sb.rpc("entrar_casal", { p_codigo: convite, p_nome: "Maju" });
      if (error) {
        $("#status-parear").textContent = explicar(error);
        await carregarPar();
        return;
      }
    }
    await carregarPar();
  } catch (erro) {
    console.error("[Barbante] Falha ao iniciar:", erro);
    mostrar("tela-carregando");
    const detalhe = erro?.message || erro?.code || "erro desconhecido";
    $("#msg-carregando").textContent = "Não consegui abrir o Barbante: " + detalhe;
  }
}
iniciar();
