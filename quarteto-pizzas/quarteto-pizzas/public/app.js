const $ = s => document.querySelector(s);
const brl = v => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let M = { settings: {}, categories: [], products: [] }, cart = [], cur = null, qty = 1;
try { cart = JSON.parse(localStorage.getItem('qp_cart') || '[]'); } catch {}

const minP = p => p.variants?.length ? Math.min(...p.variants.map(v => v.price)) : p.price;
const card = p => `<button class="card" data-id="${p._id}">${p.image ? `<img src="${p.image}" alt="" loading="lazy">` : ''}
  <div><h3>${esc(p.name)}</h3><p>${esc(p.description)}</p><b>${p.variants?.length ? 'a partir de ' : ''}${brl(minP(p))}</b></div></button>`;

async function load() {
  try { M = await (await fetch('/api/menu')).json(); }
  catch { $('#menu').innerHTML = '<p class="err">Não foi possível carregar o cardápio. Recarregue a página.</p>'; return; }
  const s = M.settings;
  $('#status').textContent = s.open ? 'Aberto agora' : 'Fechado no momento';
  $('#status').className = 'pill ' + (s.open ? 'on' : 'off');
  const secs = M.categories.map(c => ({ c, l: M.products.filter(p => p.category === c._id) })).filter(x => x.l.length);
  $('#cats').innerHTML = secs.map(x => `<a href="#c${x.c._id}">${esc(x.c.name)}</a>`).join('');
  $('#menu').innerHTML = secs.map(x => `<section id="c${x.c._id}"><h2>${esc(x.c.name)}</h2><div class="grid">${x.l.map(card).join('')}</div></section>`).join('')
    || '<p class="mut">Cardápio em breve.</p>';
  renderCart();
}

$('#menu').addEventListener('click', e => { const b = e.target.closest('.card'); if (b) openProd(b.dataset.id); });

const unit = () => { const r = $('#pd input[name=v]:checked'); return r ? cur.variants.find(v => v.label === r.value).price : cur.price; };
const upd = () => { $('#add').textContent = 'Adicionar ' + brl(unit() * qty); $('#qv').textContent = qty; };

function openProd(id) {
  cur = M.products.find(p => p._id === id); qty = 1;
  const p = cur;
  $('#pd').innerHTML = `${p.image ? `<img class="pimg" src="${p.image}" alt="">` : ''}
  <div class="pad"><h2 style="margin:0">${esc(p.name)}</h2><p class="mut">${esc(p.description)}</p>
  ${p.variants?.length ? `<div class="opts">${p.variants.map((v, i) => `<label class="opt"><input type="radio" name="v" value="${esc(v.label)}" ${i ? '' : 'checked'}><span>${esc(v.label)}</span><b>${brl(v.price)}</b></label>`).join('')}</div>` : ''}
  <input id="pn" placeholder="Observação (ex.: sem cebola)" maxlength="200">
  <div class="row"><div class="qty"><button type="button" data-q="-1">−</button><span id="qv">1</span><button type="button" data-q="1">+</button></div>
  <button class="btn gold grow" id="add"></button></div>
  <button class="btn ghost" id="cl">Cancelar</button></div>`;
  upd(); $('#prodDlg').showModal();
}
$('#pd').addEventListener('click', e => {
  const q = e.target.closest('[data-q]');
  if (q) { qty = Math.max(1, Math.min(50, qty + +q.dataset.q)); upd(); }
  if (e.target.id === 'cl') $('#prodDlg').close();
  if (e.target.id === 'add') {
    const r = $('#pd input[name=v]:checked'), variant = r ? r.value : '', note = $('#pn').value.trim();
    const hit = cart.find(i => i.id === cur._id && i.variant === variant && i.note === note);
    hit ? hit.qty += qty : cart.push({ id: cur._id, name: cur.name, variant, price: unit(), qty, note });
    renderCart(); $('#prodDlg').close(); openCart();
  }
});
$('#pd').addEventListener('change', upd);

function renderCart() {
  try { localStorage.setItem('qp_cart', JSON.stringify(cart)); } catch {}
  $('#cartCount').textContent = cart.reduce((a, i) => a + i.qty, 0);
  $('#ci').innerHTML = cart.length ? cart.map((i, x) => `<div class="ci"><div><b>${esc(i.name)}</b>${i.variant ? ` <span class="mut">${esc(i.variant)}</span>` : ''}${i.note ? `<p class="mut">${esc(i.note)}</p>` : ''}</div>
    <div class="qty"><button type="button" data-i="${x}" data-d="-1">−</button><span>${i.qty}</span><button type="button" data-i="${x}" data-d="1">+</button></div><b>${brl(i.price * i.qty)}</b></div>`).join('')
    : '<p class="mut">Seu carrinho está vazio. Escolha uma pizza no cardápio.</p>';
  const f = $('#of').elements, entrega = f.type.value === 'entrega';
  const sub = cart.reduce((a, i) => a + i.price * i.qty, 0), fee = entrega ? M.settings.deliveryFee || 0 : 0;
  $('#of').hidden = !cart.length; $('#tot').hidden = !cart.length;
  $('#tot').innerHTML = `<div><span>Subtotal</span><span>${brl(sub)}</span></div>${entrega ? `<div><span>Taxa de entrega</span><span>${brl(fee)}</span></div>` : ''}<div class="t"><span>Total</span><span>${brl(sub + fee)}</span></div>`;
  $('#addrL').hidden = !entrega; f.address.required = entrega;
  $('#chL').hidden = f.payment.value !== 'Dinheiro';
}
$('#ci').addEventListener('click', e => {
  const b = e.target.closest('[data-i]'); if (!b) return;
  const i = cart[+b.dataset.i]; i.qty += +b.dataset.d;
  if (i.qty < 1) cart.splice(+b.dataset.i, 1);
  renderCart();
});
$('#of').addEventListener('change', renderCart);
function openCart() { $('#cartBody').hidden = false; $('#done').hidden = true; renderCart(); $('#cartDlg').showModal(); }
$('#cartBtn').onclick = openCart;
$('#closeCart').onclick = () => $('#cartDlg').close();
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));

$('#of').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target.elements, b = $('#sb'); b.disabled = true; $('#oe').textContent = '';
  try {
    const r = await fetch('/api/orders', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: cart.map(i => ({ id: i.id, variant: i.variant, qty: i.qty, note: i.note })),
        customer: { name: f.cname.value, phone: f.phone.value }, type: f.type.value,
        address: f.address.value, payment: f.payment.value, change: f.change.value, notes: f.notes.value
      })
    });
    const d = await r.json();
    if (!r.ok) throw Error(d.error || 'Não foi possível enviar o pedido.');
    cart = []; e.target.reset(); renderCart();
    let wa = (M.settings.whatsapp || '').replace(/\D/g, ''); if (wa && wa.length <= 11) wa = '55' + wa;
    $('#cartBody').hidden = true; $('#done').hidden = false;
    $('#done').innerHTML = `<div class="stack"><h2 style="margin:0">Pedido #${esc(d.code)} recebido</h2>
      <p class="mut">Total de ${brl(d.total)}. Já estamos preparando tudo por aqui.</p>
      ${wa ? `<a class="btn gold" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent('Olá! Fiz o pedido #' + d.code + ' no site.')}">Falar no WhatsApp</a>` : ''}
      <button class="btn ghost" onclick="$('#cartDlg').close()">Fechar</button></div>`;
  } catch (err) { $('#oe').textContent = err.message; }
  finally { b.disabled = false; }
});

load();
