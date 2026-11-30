require('dotenv').config();
const express = require('express'), mongoose = require('mongoose'), jwt = require('jsonwebtoken'),
  bcrypt = require('bcryptjs'), path = require('path');
const { MONGODB_URI, JWT_SECRET, ADMIN_USER, ADMIN_PASS, PORT = 3000 } = process.env;
if (!MONGODB_URI || !JWT_SECRET || !ADMIN_USER || !ADMIN_PASS) {
  console.error('Defina MONGODB_URI, JWT_SECRET, ADMIN_USER e ADMIN_PASS nas variáveis de ambiente.');
  process.exit(1);
}

const S = mongoose.Schema, ID = S.Types.ObjectId;
const Category = mongoose.model('Category', new S({
  name: { type: String, required: true, trim: true },
  order: { type: Number, default: 0 },
  active: { type: Boolean, default: true }
}));
const Product = mongoose.model('Product', new S({
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  image: { type: String, default: '' },
  category: { type: ID, ref: 'Category', required: true },
  price: { type: Number, default: 0 },
  variants: [{ _id: false, label: String, price: Number }],
  available: { type: Boolean, default: true }
}));
const Order = mongoose.model('Order', new S({
  code: String,
  customer: { name: String, phone: String },
  type: { type: String, enum: ['entrega', 'retirada'] },
  address: String, payment: String, change: String, notes: String,
  items: [{ _id: false, name: String, variant: String, price: Number, qty: Number, note: String }],
  subtotal: Number, deliveryFee: Number, total: Number,
  status: { type: String, enum: ['novo', 'preparando', 'saiu', 'entregue', 'cancelado'], default: 'novo' }
}, { timestamps: true }));
const Settings = mongoose.model('Settings', new S({
  _id: String,
  deliveryFee: { type: Number, default: 6 },
  minOrder: { type: Number, default: 0 },
  whatsapp: { type: String, default: '' },
  open: { type: Boolean, default: true }
}));
const getSettings = () => Settings.findByIdAndUpdate('main', {}, { upsert: true, new: true, setDefaultsOnInsert: true });

const app = express();
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));
const w = fn => (req, res, next) => fn(req, res, next).catch(next);
const hash = bcrypt.hashSync(ADMIN_PASS, 10);
const auth = (req, res, next) => {
  try { jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Não autorizado' }); }
};

app.post('/api/login', (req, res) => {
  const { user, pass } = req.body || {};
  if (user === ADMIN_USER && bcrypt.compareSync(String(pass || ''), hash))
    return res.json({ token: jwt.sign({ admin: true }, JWT_SECRET, { expiresIn: '12h' }) });
  res.status(401).json({ error: 'Usuário ou senha incorretos' });
});

// ---------- público ----------
app.get('/api/menu', w(async (req, res) => {
  const [s, categories, products] = await Promise.all([
    getSettings(),
    Category.find({ active: true }).sort({ order: 1, name: 1 }).lean(),
    Product.find({ available: true }).sort({ name: 1 }).lean()
  ]);
  res.json({ settings: { deliveryFee: s.deliveryFee, minOrder: s.minOrder, whatsapp: s.whatsapp, open: s.open }, categories, products });
}));

app.post('/api/orders', w(async (req, res) => {
  const s = await getSettings();
  if (!s.open) return res.status(403).json({ error: 'A loja está fechada no momento.' });
  const { items, customer, type, address, payment, change, notes } = req.body || {};
  if (!Array.isArray(items) || !items.length || items.length > 50) return res.status(400).json({ error: 'Carrinho vazio.' });
  if (!customer?.name || !customer?.phone) return res.status(400).json({ error: 'Informe nome e telefone.' });
  if (!['entrega', 'retirada'].includes(type)) return res.status(400).json({ error: 'Escolha entrega ou retirada.' });
  if (type === 'entrega' && !address) return res.status(400).json({ error: 'Informe o endereço de entrega.' });

  const prods = await Product.find({ _id: { $in: items.map(i => i.id) }, available: true }).lean();
  const lines = [];
  for (const i of items) {
    const p = prods.find(x => String(x._id) === String(i.id));
    if (!p) return res.status(400).json({ error: 'Um item não está mais disponível. Atualize a página.' });
    let price = p.price, variant = '';
    if (p.variants?.length) {
      const v = p.variants.find(v => v.label === i.variant);
      if (!v) return res.status(400).json({ error: `Escolha o tamanho de ${p.name}.` });
      price = v.price; variant = v.label;
    }
    lines.push({ name: p.name, variant, price, qty: Math.min(Math.max(parseInt(i.qty) || 1, 1), 50), note: String(i.note || '').slice(0, 200) });
  }
  const subtotal = lines.reduce((a, l) => a + l.price * l.qty, 0);
  if (subtotal < s.minOrder) return res.status(400).json({ error: `Pedido mínimo: R$ ${s.minOrder.toFixed(2).replace('.', ',')}` });
  const deliveryFee = type === 'entrega' ? s.deliveryFee : 0;
  const o = await Order.create({
    code: String(Date.now()).slice(-6),
    customer: { name: String(customer.name).slice(0, 80), phone: String(customer.phone).slice(0, 30) },
    type, address: String(address || '').slice(0, 300), payment: String(payment || '').slice(0, 30),
    change: String(change || '').slice(0, 20), notes: String(notes || '').slice(0, 300),
    items: lines, subtotal, deliveryFee, total: subtotal + deliveryFee
  });
  res.status(201).json({ code: o.code, total: o.total });
}));

// ---------- admin ----------
const crud = (p, M, sort) => {
  const b = `/api/admin/${p}`;
  app.get(b, auth, w(async (q, r) => r.json(await M.find().sort(sort).lean())));
  app.post(b, auth, w(async (q, r) => r.status(201).json(await M.create(q.body))));
  app.put(b + '/:id', auth, w(async (q, r) => {
    const d = await M.findByIdAndUpdate(q.params.id, q.body, { new: true, runValidators: true });
    d ? r.json(d) : r.status(404).json({ error: 'Não encontrado' });
  }));
  app.delete(b + '/:id', auth, w(async (q, r) => {
    if (M === Category && await Product.exists({ category: q.params.id }))
      return r.status(400).json({ error: 'Mova ou exclua os produtos desta categoria antes.' });
    await M.findByIdAndDelete(q.params.id);
    r.json({ ok: true });
  }));
};
crud('categories', Category, { order: 1, name: 1 });
crud('products', Product, { name: 1 });

app.get('/api/admin/orders', auth, w(async (q, r) => r.json(await Order.find().sort({ createdAt: -1 }).limit(200).lean())));
app.patch('/api/admin/orders/:id', auth, w(async (q, r) => {
  const d = await Order.findByIdAndUpdate(q.params.id, { status: q.body.status }, { new: true, runValidators: true });
  d ? r.json(d) : r.status(404).json({ error: 'Pedido não encontrado' });
}));
app.get('/api/admin/settings', auth, w(async (q, r) => r.json(await getSettings())));
app.put('/api/admin/settings', auth, w(async (q, r) => {
  const { deliveryFee, minOrder, whatsapp, open } = q.body;
  r.json(await Settings.findByIdAndUpdate('main', { deliveryFee, minOrder, whatsapp, open }, { upsert: true, new: true }));
}));

app.use((e, req, res, next) => {
  console.error(e);
  res.status(e.name === 'ValidationError' ? 400 : 500).json({ error: e.name === 'ValidationError' ? e.message : 'Erro interno' });
});

async function seed() {
  if (await Category.countDocuments()) return;
  const [pz, bb] = await Category.create([{ name: 'Pizzas', order: 1 }, { name: 'Bebidas', order: 2 }]);
  await Product.create([
    { name: 'Margherita', description: 'Molho, mussarela e manjericão', price: 39.9, category: pz._id },
    { name: 'Calabresa Especial', description: 'Molho, calabresa, cebola e queijo', price: 44.9, category: pz._id },
    { name: 'Quatro Queijos', description: 'Molho, mussarela, provolone, parmesão e gorgonzola', price: 49.9, category: pz._id },
    { name: 'Frango Supremo', description: 'Molho, frango, catupiry e milho', price: 49.9, category: pz._id },
    { name: 'Portuguesa', description: 'Molho, presunto, ovo, cebola e azeitona', price: 47.9, category: pz._id },
    { name: 'Quarteto Especial', description: 'Molho, calabresa, frango, bacon e catupiry', price: 54.9, category: pz._id },
    { name: 'Refrigerante 2L', description: 'Coca-Cola, Guaraná ou Fanta', price: 12, category: bb._id }
  ]);
}

mongoose.connect(MONGODB_URI)
  .then(seed)
  .then(() => app.listen(PORT, () => console.log(`Quarteto Pizzas rodando na porta ${PORT}`)))
  .catch(e => { console.error('Falha ao conectar no MongoDB:', e.message); process.exit(1); });
