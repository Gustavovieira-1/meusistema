/**
 * Lê o Supabase atual (REST + Auth admin) e grava JSON em infra/dumps/.
 * Não altera o banco de produção.
 *
 * Uso (na pasta infra):
 *   node --env-file=.env scripts/dump-supabase.mjs
 */
import { mkdirSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !KEY) {
  console.error('Faltam SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no infra/.env');
  process.exit(1);
}

const TABLES = [
  'restaurantes', 'usuarios', 'pagamentos', 'categorias', 'produtos', 'complementos',
  'configuracoes', 'taxas_entrega', 'horarios', 'integracoes', 'fidelidade_config',
  'fidelidade_clientes', 'whatsapp_config', 'abertura_manual', 'cupons', 'cupons_zira',
  'pedidos', 'historico_pedidos', 'tracking_config', 'tutoriais', 'leads_zira',
  'assistente_status'
];

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'dumps', new Date().toISOString().slice(0, 10));
mkdirSync(outDir, { recursive: true });

async function rest(path) {
  const r = await fetch(URL + path, {
    headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, Prefer: 'count=exact' }
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(path + ' ' + r.status + ' ' + txt.slice(0, 300));
  return txt ? JSON.parse(txt) : [];
}

async function dumpTable(table) {
  const page = 1000;
  let from = 0;
  const all = [];
  while (true) {
    const r = await fetch(URL + '/rest/v1/' + table + '?select=*&limit=' + page, {
      headers: {
        apikey: KEY,
        Authorization: 'Bearer ' + KEY,
        Range: from + '-' + (from + page - 1),
        Prefer: 'count=exact'
      }
    });
    const txt = await r.text();
    if (!r.ok) {
      console.warn('  skip', table, r.status, txt.slice(0, 120));
      return null;
    }
    const rows = txt ? JSON.parse(txt) : [];
    all.push(...rows);
    if (rows.length < page) break;
    from += page;
  }
  return all;
}

const manifest = { ts: new Date().toISOString(), source: URL, tables: {} };

for (const t of TABLES) {
  process.stdout.write('dump ' + t + '... ');
  try {
    const rows = await dumpTable(t);
    if (rows) {
      writeFileSync(join(outDir, t + '.json'), JSON.stringify(rows));
      manifest.tables[t] = rows.length;
      console.log(rows.length);
    } else {
      manifest.tables[t] = 'erro';
    }
  } catch (e) {
    console.log('ERRO', e.message);
    manifest.tables[t] = 'erro';
  }
}

process.stdout.write('dump auth users... ');
try {
  const users = await rest('/auth/v1/admin/users?per_page=1000');
  const list = users.users || users || [];
  writeFileSync(join(outDir, '_auth_users.json'), JSON.stringify(list, null, 2));
  manifest.auth_users = Array.isArray(list) ? list.length : 0;
  console.log(manifest.auth_users);
} catch (e) {
  console.log('ERRO', e.message);
  manifest.auth_users = 'erro';
}

writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('\nSalvo em', outDir);
console.log('As senhas do Auth do Supabase NÃO vêm no dump. O login novo usa usuarios.senha (já gravada no cadastro).');
