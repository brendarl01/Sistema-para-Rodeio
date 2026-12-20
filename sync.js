'use strict';
/* Login, permissões e sincronização com o Supabase. Carregar DEPOIS de app.js e sumulas.js.
   O sistema continua offline-first: tudo grava no navegador e a fila (DB.fila) é enviada quando há internet. */
(function () {
  const SUPABASE_URL = 'https://iwnaooeaaxevjkizsbjm.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_9WzGswNfDyyBbpScJQmLlA_TBS1jWRq';
  const LISTA = ['rodeios', 'competidores', 'categorias', 'inscricoes', 'duplas', 'lancamentos', 'despesas', 'receitas', 'usuarios'];
  const FIN = ['lancamentos', 'despesas', 'receitas'];
  const CID = Math.random().toString(36).slice(2);
  const PK = 'secretaria-perfil';
  const sb = window.supabase && SUPABASE_KEY.indexOf('COLE') < 0 ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;
  let U = null, ultimo = '', erro = '', ocupado = false, rt = null, ag = null, canal = null;

  /* ---------- permissões ---------- */
  const pode = m => { const r = U && U.role; if (r === 'admin') return true; if (r === 'secretaria') return m !== 'usuarios'; if (r === 'financeiro') return FIN.includes(m); return false; };
  const NEGA = 'Seu perfil não permite alterar este módulo.';
  const _ins = inserir, _upd = atualizar, _exc = excluir, _save = save, _aud = audit, _sh = window.sumulasHtml;
  inserir = (m, r) => {
    if (!pode(m)) return NEGA;
    if (m === 'rodeios') {
      const n = String(r.nome || '').trim().toLowerCase();
      if (DB.rodeios.some(x => String(x.nome || '').trim().toLowerCase() === n)) return 'Já existe um rodeio com esse nome. Escolha-o na lista do topo em vez de criar outro.';
    }
    return _ins(m, r);
  };
  atualizar = (m, i, k, v) => (pode(m) ? _upd(m, i, k, v) : toast(NEGA, true));
  excluir = (m, i) => (U && U.role === 'admin' ? _exc(m, i) : toast('Somente o administrador exclui registros. Nas inscrições use a situação "Cancelada".', true));
  save = function () { _save(); agenda(); };
  audit = function (...a) { _aud(...a); if (U && DB.auditoria[0]) DB.auditoria[0].usuario = U.nome; };
  window.sumulasHtml = function () {
    const h = _sh();
    return pode('sumulas') ? h : h.replace(/<input /g, '<input readonly ').replace(/id="sm-(nova|limpa)"/g, 'disabled id="sm-$1-x"');
  };

  /* ---------- aviso de sincronização que não engana ---------- */
  const _st = status;
  status = function () {
    _st();
    const s = $('#sync'); if (!s || !U) return;
    const n = DB.fila.length;
    if (erro) { s.textContent = 'ERRO ao sincronizar - ' + n + ' alteração(ões) NÃO enviada(s)'; s.className = 'sync off'; }
    else if (!pode('rodeios') && !pode('lancamentos')) s.textContent = 'Somente leitura' + (ultimo ? ' - atualizado às ' + ultimo : '');
    else if (navigator.onLine && !n) s.textContent = 'Sincronizado' + (ultimo ? ' às ' + ultimo : '');
  };

  /* ---------- render sem atrapalhar quem está digitando ---------- */
  const emEdicao = () => { const a = document.activeElement; return !!a && /INPUT|SELECT|TEXTAREA/.test(a.tagName) && $('#conteudo').contains(a); };
  function renderSeguro() { clearTimeout(rt); if (emEdicao()) rt = setTimeout(renderSeguro, 1500); else render(); }

  /* ---------- aplicar dados vindos do servidor ---------- */
  function aplica(r) {
    if (r.origem === CID) return false;
    const chave = r.tabela === 'sumulas' ? r.id.slice(4) : r.id;
    if (DB.fila.some(f => f.mod === r.tabela && f.id === chave)) return false; // alteração local pendente vence
    if (r.tabela === 'sumulas') { if (!r.excluido) { DB.sumulas = DB.sumulas || {}; DB.sumulas[chave] = r.dados; } return true; }
    if (!LISTA.includes(r.tabela)) return false;
    const a = DB[r.tabela], i = a.findIndex(x => x.id === r.id);
    if (r.excluido) { if (i >= 0) a.splice(i, 1); }
    else if (i >= 0) a[i] = r.dados; else a.push(r.dados);
    return true;
  }

  /* ---------- envio e recebimento ---------- */
  async function idsRemotos() {
    const ids = new Set();
    for (let i = 0; ; i += 1000) {
      const { data, error } = await sb.from('registros').select('id').order('id').range(i, i + 999);
      if (error) throw error;
      data.forEach(x => ids.add(x.id));
      if (data.length < 1000) break;
    }
    return ids;
  }
  // Primeira sincronização deste computador: o servidor vence nos registros que já existem lá
  // e só sobe o que o servidor ainda não tem. Uma cópia dos dados locais fica guardada antes.
  async function primeiraSync(w) {
    try { localStorage.setItem('secretaria-pre-sync', JSON.stringify(DB)); } catch (e) {}
    DB.fila = [];
    await receber();
    if (w) {
      const tem = await idsRemotos(), t = Date.now();
      LISTA.forEach(m => DB[m].forEach(r => { if (!tem.has(r.id)) DB.fila.push({ ts: t, op: 'Inclusão', mod: m, id: r.id }); }));
      Object.keys(DB.sumulas || {}).forEach(k => { if (!tem.has('sum|' + k)) DB.fila.push({ ts: t, op: 'Alteração', mod: 'sumulas', id: k }); });
    }
    DB.cfg.sincronizado = 1;
  }
  function enfileiraTudo() {
    const t = Date.now();
    LISTA.forEach(m => DB[m].forEach(r => DB.fila.push({ ts: t, op: 'Inclusão', mod: m, id: r.id })));
    Object.keys(DB.sumulas || {}).forEach(k => DB.fila.push({ ts: t, op: 'Alteração', mod: 'sumulas', id: k }));
    DB.cfg.sincronizado = 1;
  }
  async function enviar() {
    const t0 = Date.now(), itens = new Map(), rows = [];
    DB.fila.forEach(f => { if (f.ts <= t0) itens.set(f.mod + '#' + f.id, f); });
    for (const f of itens.values()) {
      if (!pode(f.mod === 'sumulas' ? 'sumulas' : f.mod)) continue;
      if (f.mod === 'sumulas') { const d = DB.sumulas && DB.sumulas[f.id]; if (d) rows.push({ id: 'sum|' + f.id, tabela: 'sumulas', rodeio_id: f.id.split('|')[0], dados: d, excluido: false, origem: CID }); }
      else if (LISTA.includes(f.mod)) { const r = by(f.mod, f.id); rows.push({ id: f.id, tabela: f.mod, rodeio_id: (r && r.rodeioId) || null, dados: r || {}, excluido: !r, origem: CID }); }
    }
    for (let i = 0; i < rows.length; i += 200) { const { error } = await sb.from('registros').upsert(rows.slice(i, i + 200)); if (error) throw error; }
    DB.fila = DB.fila.filter(f => f.ts > t0);
  }
  async function receber() {
    let desde = DB.cfg.pull || '1970-01-01T00:00:00Z', mudou = false;
    for (;;) {
      const { data, error } = await sb.from('registros').select('*').gte('atualizado_em', desde).order('atualizado_em').limit(1000);
      if (error) throw error;
      data.forEach(r => { if (aplica(r)) mudou = true; });
      const ult = data.length ? data[data.length - 1].atualizado_em : desde;
      if (data.length < 1000 || ult === desde) { desde = ult; break; }
      desde = ult;
    }
    DB.cfg.pull = desde; return mudou;
  }
  sincronizar = async function () {
    if (!sb || !U || ocupado || !navigator.onLine) return;
    ocupado = true;
    try {
      const w = ['admin', 'secretaria', 'financeiro'].includes(U.role);
      if (!DB.cfg.sincronizado) await primeiraSync(w);
      if (w) await enviar();
      if (await receber()) renderSeguro();
      ultimo = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); erro = ''; _save(); sincronizar.err = 0;
    } catch (e) { console.error(e); erro = e.message || String(e); _save(); if (!sincronizar.err) { sincronizar.err = 1; toast('Falha ao sincronizar: ' + erro, true); } }
    finally { ocupado = false; }
  };
  function agenda() { clearTimeout(ag); ag = setTimeout(() => sincronizar(), 1500); }
  function tempoReal() {
    if (canal || !sb) return;
    canal = sb.channel('registros').on('postgres_changes', { event: '*', schema: 'public', table: 'registros' }, p => {
      if (p.new && aplica(p.new)) { _save(); renderSeguro(); }
    }).subscribe();
  }
  if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  setInterval(() => sincronizar(), 30000);
  window.addEventListener('online', () => { if (!sb && U) location.reload(); });

  /* ---------- login ---------- */
  function telaLogin(msg) {
    let o = document.getElementById('lg');
    if (!o) { o = document.createElement('div'); o.id = 'lg'; o.className = 'modal'; document.body.append(o); }
    o.classList.remove('hidden');
    o.innerHTML = `<div class="box"><h3>Entrar - Secretaria de Rodeio</h3><div class="form" style="grid-template-columns:1fr">
      <label>E-mail<input id="lg-e" type="email"></label><label>Senha<input id="lg-s" type="password"></label></div>
      <div class="erro" id="lg-m">${esc(msg || '')}</div><div class="acoes"><button class="btn" id="lg-b">Entrar</button></div></div>`;
    o.onkeydown = e => { if (e.key === 'Enter') $('#lg-b').click(); };
    $('#lg-b').onclick = async () => {
      if (!sb) { $('#lg-m').textContent = 'Sem conexão ou chave do Supabase não configurada em sync.js.'; return; }
      const { data, error } = await sb.auth.signInWithPassword({ email: $('#lg-e').value.trim(), password: $('#lg-s').value });
      if (error) { $('#lg-m').textContent = 'E-mail ou senha incorretos.'; return; }
      iniciar(data.user);
    };
  }
  function ui() {
    $('.user').innerHTML = `${esc(U.nome)} (${esc(U.role)}) <button class="btn sec mini" id="sair">Sair</button>`;
    $('#sair').onclick = async () => { try { if (sb) await sb.auth.signOut(); } catch (e) {} localStorage.removeItem(PK); location.reload(); };
  }
  async function iniciar(user) {
    try {
      const { data, error } = await sb.from('profiles').select('*').eq('id', user.id).single();
      if (error) throw error;
      U = data; localStorage.setItem(PK, JSON.stringify(U));
    } catch (e) {
      const s = JSON.parse(localStorage.getItem(PK) || 'null');
      if (!s || s.id !== user.id) { telaLogin('Não foi possível carregar seu perfil.'); return; }
      U = s;
    }
    const o = document.getElementById('lg'); if (o) o.classList.add('hidden');
    ui(); render(); tempoReal(); sincronizar();
  }
  (async function boot() {
    const salvo = JSON.parse(localStorage.getItem(PK) || 'null');
    if (sb) {
      try { const { data: { session } } = await sb.auth.getSession(); if (session) { iniciar(session.user); return; } } catch (e) {}
    }
    if (salvo && (!sb || !navigator.onLine)) { U = salvo; ui(); render(); return; }
    telaLogin(sb ? '' : 'Primeiro acesso precisa de internet e da chave configurada em sync.js.');
  })();
})();
