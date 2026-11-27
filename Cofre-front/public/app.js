"use strict";

const STORAGE_KEY = "cofre-local-v1";
const enc = new TextEncoder();
const dec = new TextDecoder();
const state = { key: null, data: null, csrf: null, pendingPassword: null, mfaEnabled: false, view: "dashboard", query: "", visible: new Map(), inactivityTimer: null };

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const esc = (value = "") => String(value).replace(/[&<>'"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]));
const fmt = value => new Intl.DateTimeFormat("pt-BR", { day:"2-digit", month:"short", year:"numeric" }).format(new Date(value)).replace(" de ", " ").replace(" de ", " ");
const fmtTime = value => new Intl.RelativeTimeFormat("pt-BR", { numeric:"auto" }).format(-Math.max(1, Math.round((Date.now()-new Date(value))/60000)), "minute");
const defaultCategories = ["E-mail","Servidor","Telefonia","Banco","Rede","Roteador","Wi-Fi","Sistema","Escola","Site","Aplicativo","Outros"];

const icons = {
  grid:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
  key:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="8" cy="15" r="4"/><path d="m11 12 9-9m-3 3 3 3m-6 0 3 3"/></svg>',
  tag:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 13 13 20l-10-10V3h7z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
  spark:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 3-1.5 4.5L6 9l4.5 1.5L12 15l1.5-4.5L18 9l-4.5-1.5zM5 16l-.7 2.3L2 19l2.3.7L5 22l.7-2.3L8 19l-2.3-.7zM19 14l-.7 2.3-2.3.7 2.3.7L19 20l.7-2.3L22 17l-2.3-.7z"/></svg>',
  gear:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6 1.7 1.7 0 0 0 10 3v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/></svg>',
  logout:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 17l5-5-5-5m5 5H3m12-9h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/></svg>',
  search:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
  plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>',
  menu:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  eye:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/></svg>',
  copy:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
  edit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>',
  trash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m3 0-1 15H6L5 6m5 4v7m4-7v7"/></svg>',
  shield:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-5"/></svg>'
};

function hydrateIcons(root=document){ $$('[data-icon]', root).forEach(el => { el.innerHTML = icons[el.dataset.icon] || ""; }); }
function bytesToB64(bytes){ return btoa(String.fromCharCode(...new Uint8Array(bytes))); }
function b64ToBytes(s){ return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }

async function deriveKey(password, salt){
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name:"PBKDF2", salt, iterations:310000, hash:"SHA-256" }, base, { name:"AES-GCM", length:256 }, false, ["encrypt","decrypt"]);
}
async function encryptData(key, data){
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name:"AES-GCM", iv }, key, enc.encode(JSON.stringify(data)));
  return { iv:bytesToB64(iv), cipher:bytesToB64(cipher) };
}
async function decryptData(key, payload){
  const clear = await crypto.subtle.decrypt({ name:"AES-GCM", iv:b64ToBytes(payload.iv) }, key, b64ToBytes(payload.cipher));
  return JSON.parse(dec.decode(clear));
}
async function save(){
  if(!state.key || !state.data) return;
  const vault = await encryptData(state.key, state.data);
  const response=await api("/api/vault",{method:"PUT",headers:{"Content-Type":"application/json","X-CSRF-Token":state.csrf},body:JSON.stringify({vault})});
  if(!response.ok) throw new Error("Não foi possível salvar o cofre.");
}

async function init(){
  hydrateIcons();
  bindGlobal();
  try{const response=await api("/api/status");const status=await response.json();$(status.configured ? "#login-panel" : "#setup-panel").hidden=false;}catch{$("#login-panel").hidden=false;$("#login-error").textContent="Servidor indisponível. Tente novamente em instantes.";}
}

function api(path,options={}){return fetch(path,{credentials:"same-origin",...options});}

function bindGlobal(){
  $("#setup-password").addEventListener("input", e => updateSetupStrength(e.target.value));
  $("#setup-form").addEventListener("submit", setupVault);
  $("#login-form").addEventListener("submit", login);
  $("#mfa-form").addEventListener("submit", verifyMfa);
  $("#logout-btn").addEventListener("click", lockVault);
  $("#menu-btn").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
  $("#quick-add").addEventListener("click", () => openCredentialModal());
  $$(".nav-item[data-view]").forEach(btn => btn.addEventListener("click", () => navigate(btn.dataset.view)));
  $("#global-search").addEventListener("input", e => { state.query=e.target.value; navigate("passwords"); });
  document.addEventListener("keydown", e => {
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){ e.preventDefault(); $("#global-search").focus(); }
    if(e.key==="Escape") closeModal();
  });
  $("#modal").addEventListener("click", e => { if(e.target.closest("[data-close-modal]")) closeModal(); });
  ["pointerdown","keydown","touchstart"].forEach(name => document.addEventListener(name, resetInactivity, {passive:true}));
}

function updateSetupStrength(password){
  const s = scorePassword(password); const meter=$("#setup-strength");
  meter.style.setProperty("--strength", `${s.pct}%`); meter.style.setProperty("--strength-color",s.color); $("span",meter).textContent=s.label;
}
async function setupVault(e){
  e.preventDefault(); const user=$("#setup-username").value.trim(), pass=$("#setup-password").value, confirm=$("#setup-confirm").value;
  if(pass.length<10){ toast("A senha principal precisa ter ao menos 10 caracteres."); return; }
  if(pass!==confirm){ toast("As senhas não coincidem."); return; }
  e.submitter.classList.add("loading");
  try{
    const salt=crypto.getRandomValues(new Uint8Array(16)); const key=await deriveKey(pass,salt);
    state.key=key; state.data={username:user,categories:[...defaultCategories],credentials:[],activity:[{id:uid(),type:"setup",text:"Cofre criado",at:now()}],settings:{timeout:15}};
    const verifier=await encryptData(key,{ok:true,user}); const vault=await encryptData(key,state.data);
    const response=await api("/api/setup",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:user,password:pass,salt:bytesToB64(salt),verifier,vault})});
    const result=await response.json();if(!response.ok)throw new Error(result.detail||"Falha na configuração");
    state.csrf=result.csrf;state.mfaEnabled=false;enterApp();
  }catch{ toast("Não foi possível criar o cofre neste navegador."); }
  finally{e.submitter.classList.remove("loading");}
}
async function login(e){
  e.preventDefault(); const user=$("#login-username").value.trim(), pass=$("#login-password").value;
  const error=$("#login-error"); error.textContent=""; e.submitter.classList.add("loading");
  try{
    await new Promise(r=>setTimeout(r,350));
    const response=await api("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:user,password:pass})});if(!response.ok)throw new Error();const result=await response.json();
    state.pendingPassword=pass;if(result.mfa_required){$("#login-panel").hidden=true;$("#mfa-panel").hidden=false;$("#mfa-enrollment").hidden=true;$("#mfa-copy").textContent="Digite o código de 6 dígitos exibido no seu aplicativo autenticador.";$("#mfa-code").value="";$("#mfa-code").focus();}else{await completeLogin(result);}
  }catch{ error.textContent="Usuário ou senha inválidos."; $("#login-password").value=""; }
  finally{e.submitter.classList.remove("loading");}
}
async function completeLogin(result){const key=await deriveKey(state.pendingPassword,b64ToBytes(result.salt));await decryptData(key,result.verifier);state.key=key;state.data=await decryptData(key,result.vault);state.csrf=result.csrf;state.mfaEnabled=!!result.mfa_enabled;state.pendingPassword=null;enterApp();}
async function verifyMfa(e){e.preventDefault();const error=$("#mfa-error");error.textContent="";e.submitter.classList.add("loading");try{const response=await api("/api/auth/mfa",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code:$("#mfa-code").value.replace(/\s/g,"")})});const result=await response.json();if(!response.ok)throw new Error(result.detail||"Código inválido");await completeLogin(result);}catch(err){error.textContent=err.message||"Código inválido.";$("#mfa-code").value="";}finally{e.submitter.classList.remove("loading");}}
function enterApp(){
  $("#auth-screen").hidden=true; $("#app").hidden=false; $("#profile-name").textContent=state.data.username; $("#profile-avatar").textContent=state.data.username[0].toUpperCase();
  resetInactivity(); navigate("dashboard");
}
function lockVault(){
  api("/api/auth/logout",{method:"POST"}).catch(()=>{});clearTimeout(state.inactivityTimer); state.key=null; state.data=null;state.csrf=null;state.pendingPassword=null;state.mfaEnabled=false; state.visible.clear(); $("#app").hidden=true; $("#auth-screen").hidden=false; $("#setup-panel").hidden=true;$("#mfa-panel").hidden=true; $("#login-panel").hidden=false; $("#login-password").value=""; $("#login-error").textContent="";
}
function resetInactivity(){
  if(!state.data) return; clearTimeout(state.inactivityTimer); const minutes=Number(state.data.settings.timeout);
  if(minutes>0) state.inactivityTimer=setTimeout(()=>{ lockVault(); toast("Cofre bloqueado por inatividade."); },minutes*60000);
}
function navigate(view){
  if(!state.data) return; state.view=view; $$(".nav-item[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===view)); $("#sidebar").classList.remove("open");
  const renderers={dashboard:renderDashboard,passwords:renderPasswords,categories:renderCategories,generator:renderGenerator,settings:renderSettings}; (renderers[view]||renderDashboard)();
  $("#nav-count").textContent=state.data.credentials.length; hydrateIcons($("#view-root")); window.scrollTo({top:0,behavior:"smooth"});
}
function viewHead(kicker,title,copy,action="") { return `<div class="view-head"><div><p class="eyebrow">${kicker}</p><h1>${title}</h1><p>${copy}</p></div>${action}</div>`; }
function serviceIcon(title){ return esc((title||"?").trim()[0]?.toUpperCase()||"?"); }
function recentCredentials(){ return [...state.data.credentials].sort((a,b)=>new Date(b.updatedAt)-new Date(a.updatedAt)); }

function renderDashboard(){
  const creds=recentCredentials(), latest=creds.slice(0,5), changed=creds.filter(c=>c.updatedAt!==c.createdAt).slice(0,5);
  $("#view-root").innerHTML=`${viewHead("VISÃO GERAL","Seu cofre","Acompanhe suas credenciais sem expor informações sensíveis.",`<button class="btn btn-primary" data-add><span data-icon="plus"></span>NOVA CREDENCIAL</button>`)}
  <section class="stat-grid">
    <article class="stat-card"><div class="stat-icon"><span data-icon="key"></span></div><strong>${creds.length}</strong><span>Credenciais salvas</span><small>${creds.length?"Protegidas e organizadas":"Comece adicionando seu primeiro acesso"}</small></article>
    <article class="stat-card"><div class="stat-icon"><span data-icon="tag"></span></div><strong>${state.data.categories.length}</strong><span>Categorias disponíveis</span><small>Organize cada acesso por contexto</small></article>
    <article class="stat-card"><div class="stat-icon"><span data-icon="shield"></span></div><strong>AES</strong><span>Proteção local ativa</span><small>A chave permanece apenas nesta sessão</small></article>
  </section>
  <section class="content-grid">
    <article class="panel"><div class="panel-head"><h2>Credenciais recentes</h2><button data-goto="passwords">VER TODAS →</button></div>${latest.length?`<div class="credential-list">${latest.map(c=>`<div class="credential-row"><div class="service"><div class="service-icon">${serviceIcon(c.title)}</div><div><b>${esc(c.title)}</b><small>${esc(c.username||"Sem usuário")}</small></div></div><span class="tag">${esc(c.category||"Outros")}</span><span class="date">${fmt(c.updatedAt)}</span><button class="icon-btn" data-edit="${c.id}" aria-label="Editar ${esc(c.title)}"><span data-icon="edit"></span></button></div>`).join("")}</div>`:emptyMarkup("Nenhuma credencial","Cadastre seu primeiro acesso para vê-lo aqui.")}</article>
    <article class="panel"><div class="panel-head"><h2>Atividade recente</h2></div><div class="activity-list">${state.data.activity.slice(0,6).map(a=>`<div class="activity"><i></i><div><b>${esc(a.text)}</b><small>${fmtTime(a.at)}</small></div></div>`).join("")}</div></article>
  </section>`;
  bindViewCommon();
}
function emptyMarkup(title,copy){return `<div class="empty"><div class="stat-icon"><span data-icon="key"></span></div><h3>${title}</h3><p>${copy}</p></div>`;}

function filteredCredentials(){ const q=state.query.trim().toLocaleLowerCase("pt-BR"); return recentCredentials().filter(c=>!q||[c.title,c.username,c.category,c.url,c.notes].some(v=>(v||"").toLocaleLowerCase("pt-BR").includes(q))); }
function renderPasswords(){
  const creds=filteredCredentials();
  $("#view-root").innerHTML=`${viewHead("CREDENCIAIS","Senhas","Gerencie seus acessos. As senhas ficam mascaradas por padrão.",`<button class="btn btn-primary" data-add><span data-icon="plus"></span>NOVA CREDENCIAL</button>`)}
  <div class="filter-bar vault-toolbar"><div><label for="category-filter">Filtrar por categoria</label><select id="category-filter" class="select"><option value="">Todas as categorias</option>${state.data.categories.map(c=>`<option>${esc(c)}</option>`).join("")}</select></div><span class="result-count"><strong>${creds.length}</strong> ${creds.length===1?"credencial":"credenciais"}</span></div>
  <section class="panel table-panel">${creds.length?`<div class="table-intro"><div><strong>Seus acessos</strong><span>Selecione uma ação sem precisar revelar a senha.</span></div><span class="privacy-chip"><span data-icon="shield"></span> Protegido</span></div><div class="table-scroll"><table class="vault-table"><thead><tr><th>Serviço</th><th>Usuário</th><th>Senha</th><th>Categoria</th><th>Endereço</th><th>Alteração</th><th>Ações</th></tr></thead><tbody>${creds.map(c=>credentialRow(c)).join("")}</tbody></table></div>`:emptyMarkup("Nada encontrado",state.query?"Tente outro termo de pesquisa.":"Adicione uma credencial para começar.")}</section>`;
  bindViewCommon(); bindCredentialActions();
  $("#category-filter")?.addEventListener("change",e=>{ const val=e.target.value; $$(".vault-table tbody tr").forEach(r=>r.hidden=!!val&&r.dataset.category!==val); });
}
function credentialRow(c){ const visible=state.visible.has(c.id); return `<tr data-category="${esc(c.category)}"><td><div class="service"><div class="service-icon">${serviceIcon(c.title)}</div><div><b>${esc(c.title)}</b><small>${esc(c.notes||"Sem observação")}</small></div></div></td><td><div class="user-cell"><span title="${esc(c.username||"")}">${esc(c.username||"—")}</span>${c.username?`<button class="mini-action" data-copy-user="${c.id}" aria-label="Copiar usuário"><span data-icon="copy"></span><span>Copiar</span></button>`:""}</div></td><td class="password-cell" data-password-cell="${c.id}">${visible?esc(state.visible.get(c.id)):"••••••••••••"}</td><td><span class="tag">${esc(c.category||"Outros")}</span></td><td>${c.url?`<a class="url-link" href="${safeUrl(c.url)}" target="_blank" rel="noopener noreferrer" title="${esc(c.url)}">${esc(c.url)}</a>`:"—"}</td><td class="date">${fmt(c.updatedAt)}</td><td class="actions-cell"><div class="row-actions"><button class="action-btn" data-reveal="${c.id}" aria-label="${visible?"Ocultar":"Visualizar"} senha"><span data-icon="eye"></span><span>${visible?"Ocultar":"Ver"}</span></button><button class="action-btn" data-copy-pass="${c.id}" aria-label="Copiar senha"><span data-icon="copy"></span><span>Copiar</span></button><button class="action-btn" data-edit="${c.id}" aria-label="Editar credencial"><span data-icon="edit"></span><span>Editar</span></button><button class="action-btn danger" data-delete="${c.id}" aria-label="Excluir credencial"><span data-icon="trash"></span><span>Excluir</span></button></div></td></tr>`; }
function safeUrl(url){ const u=url.trim(); if(/^https?:\/\//i.test(u)) return esc(u); if(/^[\d.]+(?::\d+)?(?:\/.*)?$/.test(u)) return `http://${esc(u)}`; return `https://${esc(u.replace(/^\/+/,""))}`; }
function bindCredentialActions(){
  $$('[data-reveal]').forEach(b=>b.onclick=()=>toggleReveal(b.dataset.reveal)); $$('[data-copy-pass]').forEach(b=>b.onclick=()=>copyPassword(b.dataset.copyPass)); $$('[data-copy-user]').forEach(b=>b.onclick=()=>copyUser(b.dataset.copyUser)); $$('[data-delete]').forEach(b=>b.onclick=()=>confirmDelete(b.dataset.delete));
}
function toggleReveal(id){ const c=state.data.credentials.find(x=>x.id===id); if(!c)return; if(state.visible.has(id)) state.visible.delete(id); else {state.visible.set(id,c.password); setTimeout(()=>{state.visible.delete(id); if(state.view==="passwords")renderPasswords();},10000);} renderPasswords(); }
async function copyText(text,message){ try{ await navigator.clipboard.writeText(text); toast(message); }catch{ toast("Não foi possível copiar automaticamente."); } }
function copyPassword(id){ const c=state.data.credentials.find(x=>x.id===id); if(c)copyText(c.password,"Senha copiada. A área de transferência não será limpa automaticamente."); }
function copyUser(id){ const c=state.data.credentials.find(x=>x.id===id); if(c)copyText(c.username,"Usuário copiado."); }

function renderCategories(){
  const counts=Object.fromEntries(state.data.categories.map(c=>[c,state.data.credentials.filter(x=>x.category===c).length]));
  $("#view-root").innerHTML=`${viewHead("ORGANIZAÇÃO","Categorias","Separe seus acessos para encontrar tudo com rapidez.",`<button class="btn btn-primary" id="add-category"><span data-icon="plus"></span>NOVA CATEGORIA</button>`)}<section class="category-grid">${state.data.categories.map(c=>`<article class="category-card"><div class="stat-icon"><span data-icon="tag"></span></div><div><b>${esc(c)}</b><small>${counts[c]} ${counts[c]===1?"credencial":"credenciais"}</small></div><button class="icon-btn" data-remove-category="${esc(c)}" aria-label="Remover ${esc(c)}"><span data-icon="trash"></span></button></article>`).join("")}</section>`;
  $("#add-category").onclick=openCategoryModal; $$('[data-remove-category]').forEach(b=>b.onclick=()=>removeCategory(b.dataset.removeCategory));
}
function openCategoryModal(){ openModal(`<h2 class="modal-title">Nova categoria</h2><p class="modal-subtitle">Crie uma categoria personalizada para o seu cofre.</p><form id="category-form"><div class="field"><label for="category-name">Nome</label><input class="input" id="category-name" required maxlength="40" placeholder="Ex.: Hospedagem"></div><div class="button-row"><button class="btn btn-primary" type="submit">CRIAR CATEGORIA</button><button class="btn btn-secondary" type="button" data-close-modal>CANCELAR</button></div></form>`); $("#category-form").onsubmit=async e=>{e.preventDefault(); const name=$("#category-name").value.trim(); if(!name)return; if(state.data.categories.some(c=>c.toLowerCase()===name.toLowerCase()))return toast("Essa categoria já existe."); state.data.categories.push(name); addActivity(`Categoria “${name}” criada`); await save(); closeModal(); renderCategories(); toast("Categoria criada.");}; }
async function removeCategory(name){ const used=state.data.credentials.some(c=>c.category===name); if(used){toast("Esta categoria está em uso e não pode ser removida.");return;} if(!confirm(`Remover a categoria “${name}”?`))return; state.data.categories=state.data.categories.filter(c=>c!==name); await save(); renderCategories(); toast("Categoria removida."); }

function renderGenerator(){
  $("#view-root").innerHTML=`${viewHead("FERRAMENTA","Gerador de senhas","Escolha exatamente como sua senha deve ser criada.")}<section class="generator-layout"><article class="panel" style="padding:24px"><div class="generator-result"><div class="generator-output" id="generated-password" aria-live="polite"></div><button class="icon-btn generator-copy" id="copy-generated" aria-label="Copiar senha"><span data-icon="copy"></span></button></div><div class="generator-strength"><div class="meter"><span id="generator-meter"></span></div><strong class="strength-label" id="generator-strength">—</strong></div><div class="generator-actions"><button class="btn btn-primary" id="generate-btn"><span data-icon="spark"></span>GERAR NOVA SENHA</button><button class="btn btn-secondary" id="use-generated">USAR EM NOVA CREDENCIAL</button></div><p class="field-note" style="margin-top:18px">Gerada somente neste dispositivo com <code>crypto.getRandomValues</code>.</p></article><article class="panel generator-controls"><div class="control-block"><div class="control-label"><label for="length-range">Tamanho da senha</label><output class="control-value" id="length-value">20</output></div><input class="range" id="length-range" type="range" min="8" max="64" value="20"><div class="range-scale"><span>8</span><span>20</span><span>32</span><span>48</span><span>64</span></div></div><div class="control-block"><div class="control-label"><span>Caracteres usados</span></div><div class="character-options"><label class="option-card"><input type="checkbox" id="gen-upper" checked><span><b>ABC</b><small>Maiúsculas</small></span></label><label class="option-card"><input type="checkbox" id="gen-lower" checked><span><b>abc</b><small>Minúsculas</small></span></label><label class="option-card"><input type="checkbox" id="gen-number" checked><span><b>123</b><small>Números</small></span></label><label class="option-card"><input type="checkbox" id="gen-symbol" checked><span><b>#$&</b><small>Símbolos</small></span></label></div><div class="quantity-row" id="number-row"><label for="number-count">Quantidade exata de números</label><input class="input" id="number-count" type="number" min="1" max="20" value="3"></div><div class="quantity-row" id="symbol-row"><label for="symbol-count">Quantidade exata de símbolos</label><input class="input" id="symbol-count" type="number" min="1" max="12" value="1"></div></div></article></section>`;
  const controls=["#length-range","#gen-upper","#gen-lower","#gen-number","#gen-symbol","#number-count","#symbol-count"];
  const generate=()=>{ try{const length=Number($("#length-range").value);const password=generatePassword(length,{upper:$("#gen-upper").checked,lower:$("#gen-lower").checked,number:$("#gen-number").checked,symbol:$("#gen-symbol").checked,numberCount:Number($("#number-count").value),symbolCount:Number($("#symbol-count").value)});$("#generated-password").textContent=password;const s=scorePassword(password);$("#generator-meter").style.width=`${s.pct}%`;$("#generator-meter").style.background=s.color;$("#generator-strength").textContent=s.label;}catch(e){toast(e.message);} };
  const sync=()=>{$("#length-value").textContent=$("#length-range").value;$("#number-row").hidden=!$("#gen-number").checked;$("#symbol-row").hidden=!$("#gen-symbol").checked;generate();};controls.forEach(id=>$(id).addEventListener("input",sync));$("#generate-btn").onclick=generate;$("#copy-generated").onclick=()=>copyText($("#generated-password").textContent,"Senha copiada.");$("#use-generated").onclick=()=>openCredentialModal(null,$("#generated-password").textContent);sync();
}
function randomIndex(max){ const maxValid=Math.floor(0x100000000/max)*max; const a=new Uint32Array(1); do{crypto.getRandomValues(a);}while(a[0]>=maxValid); return a[0]%max; }
function generatePassword(length,opts){const upper="ABCDEFGHJKLMNPQRSTUVWXYZ",lower="abcdefghijkmnopqrstuvwxyz",numbers="23456789",symbols="!@#$%&*+-_=?.";const enabled=[];if(opts.upper)enabled.push(upper);if(opts.lower)enabled.push(lower);if(opts.number)enabled.push(numbers);if(opts.symbol)enabled.push(symbols);if(!enabled.length)throw new Error("Selecione ao menos um tipo de caractere.");const exactNumbers=opts.number?Math.max(1,Number(opts.numberCount)||1):0;const exactSymbols=opts.symbol?Math.max(1,Number(opts.symbolCount)||1):0;if(exactNumbers+exactSymbols>length)throw new Error("A quantidade de números e símbolos ultrapassa o tamanho da senha.");const chars=[];for(let i=0;i<exactNumbers;i++)chars.push(numbers[randomIndex(numbers.length)]);for(let i=0;i<exactSymbols;i++)chars.push(symbols[randomIndex(symbols.length)]);let filler="";if(opts.upper)filler+=upper;if(opts.lower)filler+=lower;if(!filler){if(opts.number)filler+=numbers;if(opts.symbol)filler+=symbols;}while(chars.length<length)chars.push(filler[randomIndex(filler.length)]);for(let i=chars.length-1;i>0;i--){const j=randomIndex(i+1);[chars[i],chars[j]]=[chars[j],chars[i]];}return chars.join("");}

function renderSettings(){
  $("#view-root").innerHTML=`${viewHead("PREFERÊNCIAS","Configurações","Controle o acesso, o bloqueio e os backups do seu cofre.")}<div class="settings-grid"><section class="panel"><div class="panel-head"><h2>Segurança e sessão</h2></div><div class="settings-item"><h3>Autenticação em dois fatores <span class="tag" style="margin-left:8px">${state.mfaEnabled?"ATIVA":"DESATIVADA"}</span></h3><p>${state.mfaEnabled?"O código do aplicativo autenticador será exigido nos próximos logins.":"Adicione uma segunda camada de proteção usando Google Authenticator, Aegis, 2FAS ou equivalente."}</p>${state.mfaEnabled?`<button class="btn btn-secondary" disabled>2FA ATIVO</button>`:`<button class="btn btn-primary" id="enable-mfa">ATIVAR DOIS FATORES</button>`}</div><div class="settings-item"><h3>Bloqueio automático</h3><p>Depois deste período sem atividade, a chave é removida da memória e a senha principal é solicitada novamente.</p><select class="select" id="timeout-select"><option value="5">5 minutos</option><option value="10">10 minutos</option><option value="15">15 minutos</option><option value="30">30 minutos</option><option value="0">Nunca</option></select></div><div class="settings-item"><h3>Bloquear agora</h3><p>Encerra a sessão imediatamente sem apagar o conteúdo do cofre.</p><button class="btn btn-secondary" id="lock-now">BLOQUEAR COFRE</button></div></section><section class="panel"><div class="panel-head"><h2>Backup cifrado</h2></div><div class="settings-item"><h3>Exportar backup</h3><p>Baixe uma cópia cifrada. A senha principal continuará sendo necessária para abrir os dados.</p><button class="btn btn-primary" id="backup-btn">FAZER BACKUP</button></div><div class="settings-item"><h3>Restaurar backup</h3><p>A restauração substitui as credenciais atuais após validar o arquivo.</p><input type="file" id="restore-file" accept="application/json" hidden><button class="btn btn-secondary" id="restore-btn">SELECIONAR ARQUIVO</button></div></section></div><div class="notice" style="margin-top:18px"><strong>Proteção:</strong> senha processada com Argon2id, sessão segura e cofre cifrado com AES-256-GCM${state.mfaEnabled?", com autenticação em dois fatores ativa":""}.</div>`;
  const sel=$("#timeout-select");sel.value=String(state.data.settings.timeout);sel.onchange=async()=>{state.data.settings.timeout=Number(sel.value);await save();resetInactivity();toast("Tempo de bloqueio atualizado.");};$("#enable-mfa")?.addEventListener("click",openMfaSetup);$("#lock-now").onclick=lockVault;$("#backup-btn").onclick=backup;$("#restore-btn").onclick=()=>$("#restore-file").click();$("#restore-file").onchange=restoreBackup;
}
async function openMfaSetup(){try{const response=await api("/api/mfa/setup",{method:"POST",headers:{"X-CSRF-Token":state.csrf}});const result=await response.json();if(!response.ok)throw new Error(result.detail||"Não foi possível iniciar o 2FA");openModal(`<h2 class="modal-title">Ativar dois fatores</h2><p class="modal-subtitle">Escaneie o QR Code com seu aplicativo autenticador e confirme o primeiro código.</p><div style="text-align:center"><img src="${result.qr}" alt="QR Code do autenticador" style="width:220px;max-width:100%;background:white;padding:10px;border-radius:12px"></div><div class="field" style="margin-top:18px"><label for="enable-mfa-code">Código de 6 dígitos</label><input class="input" id="enable-mfa-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000 000"></div><details style="margin-top:16px"><summary>Chave manual e códigos de recuperação</summary><p class="reveal-box">${esc(result.secret)}</p><pre class="reveal-box" style="white-space:pre-wrap">${result.recovery_codes.map(esc).join("\n")}</pre></details><p class="field-note">Guarde os códigos de recuperação em local separado. Cada um funciona somente uma vez.</p><div class="button-row"><button class="btn btn-primary" id="confirm-mfa-enable">CONFIRMAR E ATIVAR</button><button class="btn btn-secondary" data-close-modal>CANCELAR</button></div>`);$("#confirm-mfa-enable").onclick=confirmMfaEnable;}catch(err){toast(err.message);}}
async function confirmMfaEnable(){const code=$("#enable-mfa-code").value.replace(/\s/g,"");if(code.length!==6)return toast("Digite o código de 6 dígitos.");try{const response=await api("/api/mfa/enable",{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":state.csrf},body:JSON.stringify({code})});const result=await response.json();if(!response.ok)throw new Error(result.detail||"Código inválido");state.mfaEnabled=true;closeModal();renderSettings();toast("Autenticação em dois fatores ativada.");}catch(err){toast(err.message);}}
async function backup(){const vault=await encryptData(state.key,state.data);const blob=new Blob([JSON.stringify({version:2,vault,exported_at:now()})],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=`cofre-local-backup-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);addActivity("Backup cifrado gerado");await save();toast("Backup cifrado gerado.");}
async function restoreBackup(e){const file=e.target.files[0];if(!file)return;try{const data=JSON.parse(await file.text());if(data.version!==2||!data.vault?.iv||!data.vault?.cipher)throw new Error();const restored=await decryptData(state.key,data.vault);if(!confirm("Restaurar este backup substituirá as credenciais atuais. Continuar?"))return;state.data=restored;addActivity("Backup cifrado restaurado");await save();renderSettings();toast("Backup restaurado com sucesso.");}catch{toast("Arquivo inválido ou criado com outra senha principal.");}}

function openCredentialModal(id=null,prefill=""){
  const c=id?state.data.credentials.find(x=>x.id===id):null; const title=c?"Editar credencial":"Nova credencial";
  openModal(`<h2 class="modal-title">${title}</h2><p class="modal-subtitle">${c?"Atualize os dados deste acesso.":"Salve um novo acesso no seu cofre cifrado."}</p><form id="credential-form"><div class="form-grid"><div class="field full"><label for="cred-title">Nome / Serviço *</label><input class="input" id="cred-title" required maxlength="80" value="${esc(c?.title||"")}" placeholder="Ex.: Servidor Issabel"></div><div class="field"><label for="cred-username">Usuário / Login</label><input class="input" id="cred-username" maxlength="120" value="${esc(c?.username||"")}" autocomplete="off" placeholder="root ou email@exemplo.com"></div><div class="field"><label for="cred-category">Categoria</label><select class="input" id="cred-category">${state.data.categories.map(x=>`<option ${x===(c?.category||"Outros")?"selected":""}>${esc(x)}</option>`).join("")}</select></div><div class="field full"><label for="cred-password">Senha *</label><div style="display:flex;gap:8px"><input class="input" id="cred-password" type="password" required value="${esc(c?.password||prefill)}" autocomplete="new-password" placeholder="Senha do serviço"><button class="icon-btn" type="button" id="toggle-field-pass" aria-label="Mostrar senha"><span data-icon="eye"></span></button><button class="btn btn-secondary" type="button" id="generate-field">GERAR</button></div><div class="meter"><span id="cred-meter"></span></div><div class="strength-label" id="cred-strength">Informe uma senha</div></div><div class="field full"><label for="cred-url">URL / IP</label><input class="input" id="cred-url" maxlength="300" value="${esc(c?.url||"")}" placeholder="https://servico.com ou 192.168.1.1"></div><div class="field full"><label for="cred-notes">Observações</label><textarea id="cred-notes" rows="3" maxlength="1000" placeholder="Informações úteis sobre este acesso">${esc(c?.notes||"")}</textarea></div></div><div class="button-row"><button class="btn btn-primary" type="submit">${c?"SALVAR ALTERAÇÕES":"CADASTRAR CREDENCIAL"}</button><button class="btn btn-secondary" type="button" data-close-modal>CANCELAR</button></div></form>`);
  hydrateIcons($("#modal-content")); const pass=$("#cred-password"); const update=()=>{const s=scorePassword(pass.value);$("#cred-meter").style.width=`${s.pct}%`;$("#cred-meter").style.background=s.color;$("#cred-strength").textContent=s.label;};pass.oninput=update;update();$("#toggle-field-pass").onclick=()=>{pass.type=pass.type==="password"?"text":"password";};$("#generate-field").onclick=()=>{pass.value=generatePassword(20,{upper:true,lower:true,number:true,symbol:true});update();};$("#credential-form").onsubmit=e=>saveCredential(e,id);
}
async function saveCredential(e,id){ e.preventDefault(); const existing=id?state.data.credentials.find(x=>x.id===id):null; const item={id:id||uid(),title:$("#cred-title").value.trim(),username:$("#cred-username").value.trim(),password:$("#cred-password").value,url:$("#cred-url").value.trim(),category:$("#cred-category").value,notes:$("#cred-notes").value.trim(),createdAt:existing?.createdAt||now(),updatedAt:now()}; if(existing)Object.assign(existing,item);else state.data.credentials.push(item);addActivity(`Credencial “${item.title}” ${existing?"atualizada":"criada"}`);await save();closeModal();navigate(state.view==="dashboard"?"dashboard":"passwords");toast(existing?"Credencial atualizada.":"Credencial protegida e salva."); }
function confirmDelete(id){ const c=state.data.credentials.find(x=>x.id===id);if(!c)return;openModal(`<h2 class="modal-title">Excluir credencial?</h2><p class="modal-subtitle">Esta ação removerá permanentemente <strong>${esc(c.title)}</strong> deste navegador.</p><div class="button-row"><button class="btn btn-danger" id="confirm-delete">EXCLUIR DEFINITIVAMENTE</button><button class="btn btn-secondary" data-close-modal>CANCELAR</button></div>`);$("#confirm-delete").onclick=async()=>{state.data.credentials=state.data.credentials.filter(x=>x.id!==id);state.visible.delete(id);addActivity(`Credencial “${c.title}” removida`);await save();closeModal();renderPasswords();toast("Credencial removida.");}; }
function addActivity(text){ state.data.activity.unshift({id:uid(),text,at:now()});state.data.activity=state.data.activity.slice(0,50); }
function scorePassword(p){ let score=0;if(p.length>=10)score++;if(p.length>=16)score++;if(/[a-z]/.test(p)&&/[A-Z]/.test(p))score++;if(/\d/.test(p))score++;if(/[^\w\s]/.test(p))score++;if(score<=1)return{pct:22,label:"Fraca",color:"#ff6b72"};if(score<=2)return{pct:48,label:"Média",color:"#f5bd60"};if(score<=4)return{pct:75,label:"Forte",color:"#61c9d8"};return{pct:100,label:"Muito forte",color:"#2bd19a"}; }
function openModal(html){$("#modal-content").innerHTML=html;$("#modal").hidden=false;hydrateIcons($("#modal-content"));setTimeout(()=>$("#modal input")?.focus(),40);}
function closeModal(){$("#modal").hidden=true;$("#modal-content").innerHTML="";}
function toast(message){const el=document.createElement("div");el.className="toast";el.textContent=message;$("#toast-region").append(el);setTimeout(()=>el.remove(),3800);}
function bindViewCommon(){ $$('[data-add]').forEach(b=>b.onclick=()=>openCredentialModal()); $$('[data-goto]').forEach(b=>b.onclick=()=>navigate(b.dataset.goto)); $$('[data-edit]').forEach(b=>b.onclick=()=>openCredentialModal(b.dataset.edit)); }

function registerWebMcp(){
  const mc=document.modelContext;if(!mc?.registerTool)return;
  const tool=(name,title,description,inputSchema,execute,readOnly=false)=>{try{mc.registerTool({name,title,description,inputSchema,annotations:{readOnlyHint:readOnly,untrustedContentHint:false},execute});}catch{}}
  tool("list_vault_credentials","Listar credenciais","Lista metadados de credenciais do cofre desbloqueado, sem retornar senhas.",{type:"object",properties:{query:{type:"string"}},additionalProperties:false},({query=""})=>{if(!state.data)throw new Error("Cofre bloqueado");const q=query.toLowerCase();return state.data.credentials.filter(c=>[c.title,c.username,c.category,c.url,c.notes].some(v=>(v||"").toLowerCase().includes(q))).map(({password,...safe})=>safe);},true);
  tool("start_credential_creation","Iniciar nova credencial","Abre o formulário visível para cadastrar uma nova credencial.",{type:"object",properties:{},additionalProperties:false},()=>{if(!state.data)throw new Error("Cofre bloqueado");openCredentialModal();return{status:"form_opened"};});
}

init(); registerWebMcp();
