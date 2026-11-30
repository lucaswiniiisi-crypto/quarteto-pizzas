const $ = s => document.querySelector(s);
const brl = v => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let token = localStorage.getItem('qp_token'), tab = 'pedidos', cats = [], prods = [], orders = [], filter = 'ativos', seen = null, timer, actx, img = '';
const TABS = { pedidos: 'Pedidos', cardapio: 'Cardápio', categorias: 'Categorias', config: 'Configurações' };
const ST = { novo: 'Novo', preparando: 'Em preparo', saiu: 'Saiu', entregue: 'Entregue', cancelado: 'Cancelado' };
const ACTIVE = ['novo', 'preparando', 'saiu'];

function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 2600); }
function beep() {
  try {
    actx = actx || new AudioContext(); const o = actx.createOscillator(), g = actx.createGain();
    o.connect(g); g.connect(actx.destination); o.frequency.value = 880; g.gain.value = .2; o.start(); o.stop(actx.currentTime + .45);
  } catch {}
}
async function api(p, o = {}) {
  const r = await fetch('/api' + p, { ...o, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: o.body ? JSON.stringify(o.body) : undefined });
  if (r.status === 401) { logout(); throw Error('Sessão expirada. Entre novamente.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(d.error || 'Erro inesperado');
  return d;
}
function logout() { token = null; localStorage.removeItem('qp_token'); clearInterval(timer); $('#app').hidden = true; $('#login').hidden = false; }

$('#lf').addEventListener('submit', async e => {
  e.preventDefault(); $('#le').textContent = '';
  try {
    const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: $('#u').value, pass: $('#p').value }) });
    const d = await r.json(); if (!r.ok) throw Error(d.error);
    token = d.token; localStorage.setItem('qp_token', token); $('#p').value = ''; enter();
  } catch (err) { $('#le').textContent = err.message; }
});
$('#out').onclick = logout;

async function enter() {
  $('#login').hidden = true; $('#app').hidden = false;
  try {
    [cats, prods] = await Promise.all([api('/admin/categories'), api('/admin/products')]);
    await loadOrders(); show('pedidos');
    clearInterval(timer); timer = setInterval(() => loadOrders().catch(() => {}), 15000);
  } catch (e) { toast(e.message); }
}

function drawTabs() {
  const n = orders.filter(o => o.status === 'novo').length;
  $('#tabs').innerHTML = Object.entries(TABS).map(([k, v]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${v}${k === 'pedidos' && n ? `<i>${n}</i>` : ''}</button>`).join('');
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) show(b.dataset.tab); });
function show(t) { tab = t; drawTabs(); ({ pedidos: vOrders, cardapio: vMenu, categorias: vCats, config: vConfig })[tab](); }

// ---------- pedidos ----------
async function loadOrders() {
  orders = await api('/admin/orders');
  const n = orders.filter(o => o.status === 'novo').length;
  if (seen !== null && n > seen) { beep(); toast('Novo pedido recebido'); }
  seen = n; document.title = (n ? `(${n}) ` : '') + 'Painel | Quarteto Pizzas';
  drawTabs(); if (tab === 'pedidos') vOrders();
}
function oc(o) {
  const nxt = { novo: ['preparando', 'Aceitar pedido'], preparando: ['saiu', o.type === 'entrega' ? 'Saiu para entrega' : 'Pronto para retirada'], saiu: ['entregue', 'Marcar entregue'] }[o.status];
  const hr = new Date(o.createdAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return `<article class="oc s-${o.status}">
    <div class="row sp"><b>Pedido #${esc(o.code)}</b><span class="tag">${ST[o.status]}</span></div>
    <span class="mut">${hr}</span>
    <div><b>${esc(o.customer.name)}</b> <a href="tel:${esc(o.customer.phone)}">${esc(o.customer.phone)}</a></div>
    <div class="mut">${o.type === 'entrega' ? esc(o.address) : 'Retirada no balcão'}</div>
    <ul>${o.items.map(i => `<li>${i.qty}x ${esc(i.name)}${i.variant ? ' (' + esc(i.variant) + ')' : ''}${i.note ? `<br><span class="mut">${esc(i.note)}</span>` : ''}</li>`).join('')}</ul>
    <div class="mut">Pagamento: ${esc(o.payment)}${o.change ? ', troco para ' + esc(o.change) : ''}${o.notes ? `<br>Obs.: ${esc(o.notes)}` : ''}</div>
    <div class="row sp"><b>${brl(o.total)}</b><span class="row">
      ${nxt ? `<button class="btn gold sm" data-act="st" data-id="${o._id}" data-s="${nxt[0]}">${nxt[1]}</button>` : ''}
      ${ACTIVE.includes(o.status) ? `<button class="btn ghost sm" data-act="st" data-id="${o._id}" data-s="cancelado">Cancelar</button>` : ''}</span></div></article>`;
}
function vOrders() {
  const l = orders.filter(o => filter === 'todos' || ACTIVE.includes(o.status));
  $('#view').innerHTML = `<div class="row sp"><h2>Pedidos</h2><div class="row">
    <button class="btn sm ${filter === 'ativos' ? 'gold' : 'ghost'}" data-f="ativos">Em andamento</button>
    <button class="btn sm ${filter === 'todos' ? 'gold' : 'ghost'}" data-f="todos">Todos</button></div></div>
    <div class="orders">${l.map(oc).join('') || '<p class="mut">Nenhum pedido em andamento. Os novos aparecem aqui automaticamente.</p>'}</div>`;
}

// ---------- cardápio ----------
function vMenu() {
  const g = cats.map(c => ({ c, l: prods.filter(p => p.category === c._id) }));
  $('#view').innerHTML = `<div class="row sp"><h2>Cardápio</h2><button class="btn gold" data-act="newp">Novo produto</button></div>
  ${cats.length ? g.map(x => `<h3 style="margin:22px 0 10px">${esc(x.c.name)}</h3>${x.l.map(p => `
    <div class="item ${p.available ? '' : 'off'}">${p.image ? `<img src="${p.image}" alt="">` : '<div class="ph"></div>'}
      <div class="grow"><b>${esc(p.name)}</b><div class="mut">${p.variants?.length ? p.variants.map(v => esc(v.label) + ' ' + brl(v.price)).join(', ') : brl(p.price)}</div></div>
      <button class="btn ghost sm" data-act="togp" data-id="${p._id}">${p.available ? 'Pausar' : 'Ativar'}</button>
      <button class="btn ghost sm" data-act="editp" data-id="${p._id}">Editar</button>
      <button class="btn red sm" data-act="delp" data-id="${p._id}">Excluir</button></div>`).join('') || '<p class="mut">Nenhum produto nesta categoria.</p>'}`).join('')
    : '<p class="mut">Crie uma categoria antes de adicionar produtos.</p>'}`;
}
const vrow = (v = {}) => `<div class="vr"><input placeholder="Tamanho (ex.: Grande)" value="${esc(v.label || '')}"><input type="number" step="0.01" min="0" placeholder="Preço" value="${v.price ?? ''}"><button type="button" class="btn ghost sm" data-rm>Remover</button></div>`;
function openProd(p) {
  img = p?.image || '';
  $('#dlg').innerHTML = `<form id="pf" class="pad"><h2 style="margin:0">${p ? 'Editar produto' : 'Novo produto'}</h2>
  <label>Nome<input name="name" required value="${esc(p?.name)}"></label>
  <label>Descrição<textarea name="description" rows="2">${esc(p?.description)}</textarea></label>
  <div class="two"><label>Categoria<select name="category">${cats.map(c => `<option value="${c._id}" ${p?.category === c._id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
  <label>Preço base (R$)<input name="price" type="number" step="0.01" min="0" value="${p?.price ?? ''}"></label></div>
  <fieldset><legend>Tamanhos (opcional, substituem o preço base)</legend><div id="vs">${(p?.variants || []).map(vrow).join('')}</div>
  <button type="button" class="btn ghost sm" id="addv">Adicionar tamanho</button></fieldset>
  <label>Foto<input type="file" id="file" accept="image/*"></label><img id="prev" alt="" ${img ? `src="${img}"` : 'hidden'}>
  <label class="chk"><input type="checkbox" name="available" ${p?.available !== false ? 'checked' : ''}> Disponível no cardápio</label>
  <p id="pe" class="err" role="alert"></p>
  <div class="row"><button type="button" class="btn ghost" id="cx">Cancelar</button><button class="btn gold grow">Salvar</button></div></form>`;
  const f = $('#pf'); f.dataset.id = p?._id || ''; $('#dlg').showModal();
}
const fit = f => new Promise(res => {
  const r = new FileReader();
  r.onload = () => { const i = new Image(); i.onload = () => { const k = Math.min(1, 800 / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = i.width * k; c.height = i.height * k; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', .8)); }; i.src = r.result; };
  r.readAsDataURL(f);
});
$('#dlg').addEventListener('click', async e => {
  if (e.target.id === 'cx') $('#dlg').close();
  if (e.target.id === 'addv') $('#vs').insertAdjacentHTML('beforeend', vrow());
  if (e.target.matches('[data-rm]')) e.target.closest('.vr').remove();
});
$('#dlg').addEventListener('change', async e => {
  if (e.target.id === 'file' && e.target.files[0]) { img = await fit(e.target.files[0]); $('#prev').src = img; $('#prev').hidden = false; }
});
$('#dlg').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, id = f.dataset.id;
  const variants = [...f.querySelectorAll('.vr')].map(r => { const [a, b] = r.querySelectorAll('input'); return { label: a.value.trim(), price: parseFloat(b.value) }; }).filter(v => v.label && v.price >= 0);
  const price = variants.length ? Math.min(...variants.map(v => v.price)) : parseFloat(f.price.value);
  if (!(price >= 0)) { $('#pe').textContent = 'Informe o preço ou ao menos um tamanho.'; return; }
  const body = { name: f.name.value.trim(), description: f.description.value.trim(), category: f.category.value, price, variants, image: img, available: f.available.checked };
  try { await api('/admin/products' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body }); prods = await api('/admin/products'); $('#dlg').close(); vMenu(); toast('Produto salvo'); }
  catch (err) { $('#pe').textContent = err.message; }
});

// ---------- categorias ----------
function vCats() {
  $('#view').innerHTML = `<h2>Categorias</h2>
  <form id="cf" class="row" style="margin-bottom:16px"><input name="name" placeholder="Nome da categoria" required style="max-width:260px"><input name="order" type="number" placeholder="Ordem" style="max-width:100px"><button class="btn gold">Adicionar categoria</button></form>
  ${cats.map(c => `<div class="item" data-cid="${c._id}"><input data-k="name" value="${esc(c.name)}"><input data-k="order" type="number" value="${c.order}" style="max-width:90px" aria-label="Ordem">
  <label class="chk"><input type="checkbox" data-k="active" ${c.active ? 'checked' : ''}>Visível</label><button class="btn red sm" data-act="delc" data-id="${c._id}">Excluir</button></div>`).join('')}`;
}

// ---------- configurações ----------
async function vConfig() {
  const s = await api('/admin/settings');
  $('#view').innerHTML = `<h2>Configurações</h2><form id="sf" class="stack" style="max-width:420px">
  <label class="chk"><input type="checkbox" name="open" ${s.open ? 'checked' : ''}> Loja aberta (recebendo pedidos)</label>
  <label>Taxa de entrega (R$)<input name="deliveryFee" type="number" step="0.01" min="0" value="${s.deliveryFee}"></label>
  <label>Pedido mínimo (R$)<input name="minOrder" type="number" step="0.01" min="0" value="${s.minOrder}"></label>
  <label>WhatsApp da pizzaria<input name="whatsapp" placeholder="94900000000" value="${esc(s.whatsapp)}"></label>
  <button class="btn gold">Salvar configurações</button></form>`;
}

// ---------- eventos da área principal ----------
$('#view').addEventListener('click', async e => {
  const b = e.target.closest('[data-act],[data-f]'); if (!b) return;
  if (b.dataset.f) { filter = b.dataset.f; return vOrders(); }
  const a = b.dataset.act, id = b.dataset.id;
  try {
    if (a === 'st') { await api('/admin/orders/' + id, { method: 'PATCH', body: { status: b.dataset.s } }); await loadOrders(); }
    if (a === 'newp') { if (!cats.length) return toast('Crie uma categoria primeiro'); openProd(); }
    if (a === 'editp') openProd(prods.find(p => p._id === id));
    if (a === 'togp') { const p = prods.find(p => p._id === id); await api('/admin/products/' + id, { method: 'PUT', body: { available: !p.available } }); p.available = !p.available; vMenu(); }
    if (a === 'delp' && confirm('Excluir este produto?')) { await api('/admin/products/' + id, { method: 'DELETE' }); prods = prods.filter(p => p._id !== id); vMenu(); toast('Produto excluído'); }
    if (a === 'delc' && confirm('Excluir esta categoria?')) { await api('/admin/categories/' + id, { method: 'DELETE' }); cats = cats.filter(c => c._id !== id); vCats(); toast('Categoria excluída'); }
  } catch (err) { toast(err.message); }
});
$('#view').addEventListener('change', async e => {
  const row = e.target.closest('[data-cid]'); if (!row) return;
  const [n, o, a] = row.querySelectorAll('[data-k]');
  try { await api('/admin/categories/' + row.dataset.cid, { method: 'PUT', body: { name: n.value.trim(), order: +o.value || 0, active: a.checked } }); cats = await api('/admin/categories'); toast('Categoria salva'); }
  catch (err) { toast(err.message); }
});
$('#view').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target;
  try {
    if (f.id === 'cf') { await api('/admin/categories', { method: 'POST', body: { name: f.name.value.trim(), order: +f.order.value || 0 } }); cats = await api('/admin/categories'); vCats(); toast('Categoria criada'); }
    if (f.id === 'sf') { await api('/admin/settings', { method: 'PUT', body: { open: f.open.checked, deliveryFee: +f.deliveryFee.value || 0, minOrder: +f.minOrder.value || 0, whatsapp: f.whatsapp.value.trim() } }); toast('Configurações salvas'); }
  } catch (err) { toast(err.message); }
});

if (token) enter();
