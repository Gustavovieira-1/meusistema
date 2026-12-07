import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import pg from 'pg';

const {
  DATABASE_URL,
  JWT_SECRET = 'dev-secret',
  PUBLIC_URL = 'http://localhost:8080',
  PUBLIC_CARDAPIO_BASE = 'http://localhost:8080/cardapio.html?r=',
  RESEND_API_KEY = '',
  RESEND_FROM = 'Zira <noreply@zirafood.com.br>'
} = process.env;

const pool = new pg.Pool({ connectionString: DATABASE_URL });
const app = express();
app.use(cors({ origin: true, credentials: false }));
app.use(express.json({ limit: '2mb' }));
app.use((req, res, next) => {
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

function signAccess(user) {
  return jwt.sign({
    aud: 'authenticated',
    role: 'authenticated',
    sub: user.id,
    email: user.email || '',
    restaurante_id: user.restaurante_id || null,
    user_metadata: { nome: user.nome || '', restaurante_id: user.restaurante_id || null }
  }, JWT_SECRET, { expiresIn: '3600s' });
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: 'authenticated',
    user_metadata: { nome: user.nome || '', restaurante_id: user.restaurante_id || null }
  };
}

function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : '';
}

function userFromToken(req) {
  const tok = bearer(req);
  if (!tok) return null;
  try { return jwt.verify(tok, JWT_SECRET); } catch { return null; }
}

async function senhaBate(salvo, informado) {
  if (!salvo || !informado) return false;
  if (String(salvo).startsWith('$2')) return bcrypt.compare(informado, salvo);
  return String(salvo) === String(informado);
}

function slugify(nome) {
  return String(nome || '')
    .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').trim();
}

function senhaAleatoria() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#!';
  return Array.from({ length: 12 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

async function emitirSessao(user) {
  const access_token = signAccess(user);
  const refresh_token = crypto.randomBytes(32).toString('hex');
  const expira = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await pool.query(
    'INSERT INTO refresh_tokens (token, user_id, expira_em) VALUES ($1,$2,$3)',
    [refresh_token, user.id, expira.toISOString()]
  );
  return {
    access_token,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token,
    user: publicUser(user)
  };
}

app.post('/auth/v1/token', async (req, res) => {
  try {
    const grant = req.query.grant_type;
    if (grant === 'refresh_token') {
      const rt = req.body.refresh_token;
      const row = await pool.query(
        'SELECT t.user_id, u.* FROM refresh_tokens t JOIN usuarios u ON u.id = t.user_id WHERE t.token = $1 AND t.expira_em > now()',
        [rt]
      );
      if (!row.rows[0]) return res.status(401).json({ msg: 'Refresh token inválido' });
      await pool.query('DELETE FROM refresh_tokens WHERE token = $1', [rt]);
      return res.json(await emitirSessao(row.rows[0]));
    }
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const q = await pool.query('SELECT * FROM usuarios WHERE lower(email) = $1 LIMIT 1', [email]);
    const user = q.rows[0];
    if (!user || user.ativo === false) return res.status(400).json({ error_description: 'Credenciais inválidas' });
    if (!(await senhaBate(user.senha, password))) return res.status(400).json({ error_description: 'Credenciais inválidas' });
    if (user.senha && !String(user.senha).startsWith('$2')) {
      const hash = await bcrypt.hash(password, 10);
      await pool.query('UPDATE usuarios SET senha = $1 WHERE id = $2', [hash, user.id]);
      user.senha = hash;
    }
    return res.json(await emitirSessao(user));
  } catch (e) {
    console.error(e);
    res.status(500).json({ msg: e.message });
  }
});

app.get('/auth/v1/user', async (req, res) => {
  const payload = userFromToken(req);
  if (!payload) return res.status(401).json({ msg: 'Não autenticado' });
  const q = await pool.query('SELECT * FROM usuarios WHERE id = $1', [payload.sub]);
  if (!q.rows[0]) return res.status(401).json({ msg: 'Usuário não encontrado' });
  res.json(publicUser(q.rows[0]));
});

app.post('/auth/v1/logout', async (req, res) => {
  const payload = userFromToken(req);
  if (payload) await pool.query('DELETE FROM refresh_tokens WHERE user_id = $1', [payload.sub]);
  res.json({});
});

app.patch('/auth/v1/user', async (req, res) => {
  const payload = userFromToken(req);
  if (!payload) return res.status(401).json({ msg: 'Não autenticado' });
  if (req.body.password) {
    const hash = await bcrypt.hash(String(req.body.password), 10);
    await pool.query('UPDATE usuarios SET senha = $1 WHERE id = $2', [hash, payload.sub]);
  }
  const q = await pool.query('SELECT * FROM usuarios WHERE id = $1', [payload.sub]);
  res.json(publicUser(q.rows[0]));
});

async function criarUsuarioAuth({ email, password, nome, restaurante_id, role = 'admin' }) {
  const id = crypto.randomUUID();
  const hash = await bcrypt.hash(password, 10);
  const ins = await pool.query(
    `INSERT INTO usuarios (id, restaurante_id, nome, email, role, ativo, senha)
     VALUES ($1,$2,$3,$4,$5,true,$6) RETURNING *`,
    [id, restaurante_id || null, nome || '', String(email).toLowerCase(), role, hash]
  );
  return ins.rows[0];
}

app.post('/auth/v1/signup', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || senhaAleatoria());
    const meta = req.body.data || req.body.user_metadata || {};
    const exists = await pool.query('SELECT id FROM usuarios WHERE lower(email) = $1', [email]);
    if (exists.rows[0]) return res.status(422).json({ msg: 'User already registered' });
    const user = await criarUsuarioAuth({
      email, password,
      nome: meta.nome || '',
      restaurante_id: meta.restaurante_id || null
    });
    res.json({ id: user.id, user: publicUser(user) });
  } catch (e) {
    res.status(400).json({ msg: e.message });
  }
});

app.post('/auth/v1/admin/users', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || senhaAleatoria());
    const meta = req.body.user_metadata || {};
    const exists = await pool.query('SELECT id FROM usuarios WHERE lower(email) = $1', [email]);
    if (exists.rows[0]) return res.status(422).json({ msg: 'User already registered' });
    const user = await criarUsuarioAuth({
      email, password,
      nome: meta.nome || '',
      restaurante_id: meta.restaurante_id || null
    });
    res.json({ id: user.id, email: user.email, user_metadata: { nome: user.nome, restaurante_id: user.restaurante_id } });
  } catch (e) {
    res.status(400).json({ msg: e.message });
  }
});

app.delete('/auth/v1/admin/users/:id', async (req, res) => {
  await pool.query('DELETE FROM usuarios WHERE id = $1', [req.params.id]);
  res.json({});
});

async function enviarEmail({ to, subject, html, from }) {
  if (!RESEND_API_KEY) {
    console.warn('[email] RESEND_API_KEY vazia — e-mail não enviado para', to);
    return { skipped: true };
  }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: from || RESEND_FROM, to, subject, html })
  });
  return r.json();
}

app.post('/functions/v1/resend-email', async (req, res) => {
  try {
    const data = await enviarEmail(req.body);
    res.json(data);
  } catch (e) {
    res.status(500).json({ msg: e.message });
  }
});

function detectarPlano(produto, valor) {
  const nome = String(produto || '').toLowerCase();
  const v = Number(valor) || 0;
  if (v >= 1000 || nome.includes('anual')) return { plano: 'anual', meses: 12 };
  if (v <= 50 || nome.includes('promo') || nome.includes('27')) return { plano: 'mensal', meses: 1 };
  if (nome.includes('trimestr')) return { plano: 'trimestral', meses: 3 };
  return { plano: 'mensal', meses: 1 };
}

app.post('/functions/v1/kiwify-webhook', async (req, res) => {
  try {
    const body = req.body || {};
    const status = body.order_status || body.order?.status;
    if (status !== 'paid') return res.json({ ok: true, ignored: true });
    const email = String(body.Customer?.email || body.customer?.email || '').toLowerCase();
    const nomePessoa = body.Customer?.full_name || body.customer?.name || '';
    const produto = body.Product?.product_name || body.product?.name || '';
    const valor = body.order?.value || body.Commissions?.charge_amount || 0;
    const orderId = String(body.order_id || body.order?.id || '');
    if (!email) return res.status(400).json({ msg: 'sem email' });

    const { plano, meses } = detectarPlano(produto, valor);
    const lead = await pool.query('SELECT * FROM leads_zira WHERE lower(email) = $1 ORDER BY criado_em DESC LIMIT 1', [email]);
    const nomeRest = (lead.rows[0] && lead.rows[0].nome_rest) || nomePessoa || 'Minha Loja';
    let slug = slugify(nomeRest) || 'loja';
    const slugOk = await pool.query('SELECT id FROM restaurantes WHERE slug = $1', [slug]);
    if (slugOk.rows[0]) slug = slug + '-' + Math.floor(Math.random() * 90 + 10);

    const rest = await pool.query(
      `INSERT INTO restaurantes (nome, slug, ativo, link_cardapio, obs)
       VALUES ($1,$2,true,$3,$4) RETURNING *`,
      [nomeRest, slug, PUBLIC_CARDAPIO_BASE + slug, 'Kiwify ' + orderId]
    );
    const restId = rest.rows[0].id;
    const senha = senhaAleatoria();
    const user = await criarUsuarioAuth({ email, password: senha, nome: nomePessoa, restaurante_id: restId });
    const venc = new Date();
    venc.setMonth(venc.getMonth() + meses);
    await pool.query(
      `INSERT INTO pagamentos (restaurante_id, plano, status_pgto, vencimento, valor, obs)
       VALUES ($1,$2,'pago',$3,$4,$5)`,
      [restId, plano, venc.toISOString().slice(0, 10), valor, 'Kiwify ' + orderId]
    );
    if (lead.rows[0]) {
      await pool.query(
        `UPDATE leads_zira SET status='ativo', kiwify_order_id=$1, rest_id=$2, plano=$3 WHERE id=$4`,
        [orderId, restId, plano, lead.rows[0].id]
      );
    }
    const urlCardapio = PUBLIC_CARDAPIO_BASE + slug;
    const urlAdmin = PUBLIC_URL.replace(/\/$/, '') + '/admin.html';
    await enviarEmail({
      to: [email],
      subject: 'Seus acessos estão prontos, ' + (nomePessoa.split(' ')[0] || nomeRest) + '!',
      html: `<p>Olá!</p><p>Restaurante: <b>${nomeRest}</b></p><p>E-mail: ${email}<br>Senha: <b>${senha}</b></p>
             <p><a href="${urlCardapio}">Cardápio</a> · <a href="${urlAdmin}">Painel</a></p>`
    });
    res.json({ ok: true, restaurante_id: restId, user_id: user.id });
  } catch (e) {
    console.error('[kiwify]', e);
    res.status(500).json({ msg: e.message });
  }
});

app.get('/health', (_req, res) => res.json({ ok: true }));

const port = process.env.PORT || 4000;
app.listen(port, () => console.log('[zira-api] :' + port));
