/**
 * Importa JSON de infra/dumps/<data> para o Postgres local.
 * Uso:
 *   DUMP_DIR=infra/dumps/2026-12-07 DATABASE_URL=postgres://zira:senha@localhost:5432/zira node infra/scripts/import-dump.mjs
 */
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import pg from 'pg';

const dir = process.env.DUMP_DIR;
const url = process.env.DATABASE_URL;
if (!dir || !url) {
  console.error('Defina DUMP_DIR e DATABASE_URL');
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: url });
const files = readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('_') && f !== 'manifest.json');

function quoteIdent(s) {
  return '"' + String(s).replace(/"/g, '""') + '"';
}

const order = [
  'restaurantes', 'usuarios', 'pagamentos', 'categorias', 'produtos', 'complementos',
  'configuracoes', 'taxas_entrega', 'horarios', 'integracoes', 'fidelidade_config',
  'fidelidade_clientes', 'whatsapp_config', 'abertura_manual', 'cupons', 'cupons_zira',
  'pedidos', 'historico_pedidos', 'tracking_config', 'tutoriais', 'leads_zira',
  'assistente_status'
];

async function colsOf(table) {
  const r = await pool.query(
    `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1`,
    [table]
  );
  return new Set(r.rows.map((x) => x.column_name));
}

async function importTable(table) {
  const path = join(dir, table + '.json');
  let rows;
  try { rows = JSON.parse(readFileSync(path, 'utf8')); } catch { return 0; }
  if (!Array.isArray(rows) || !rows.length) return 0;
  const allowed = await colsOf(table);
  let n = 0;
  for (const row of rows) {
    const keys = Object.keys(row).filter((k) => allowed.has(k) && row[k] !== undefined);
    if (!keys.length) continue;
    const pk = allowed.has('id') ? 'id' : (allowed.has('restaurante_id') ? 'restaurante_id' : keys[0]);
    const cols = keys.map(quoteIdent).join(',');
    const vals = keys.map((_, i) => '$' + (i + 1)).join(',');
    const upd = keys.filter((k) => k !== pk).map((k) => quoteIdent(k) + '=EXCLUDED.' + quoteIdent(k)).join(',');
    const sql = `INSERT INTO ${quoteIdent(table)} (${cols}) VALUES (${vals})
      ON CONFLICT (${quoteIdent(pk)}) DO UPDATE SET ${upd || quoteIdent(keys[0]) + '=EXCLUDED.' + quoteIdent(keys[0])}`;
    try {
      await pool.query(sql, keys.map((k) => {
        const v = row[k];
        if (v && typeof v === 'object') return JSON.stringify(v);
        return v;
      }));
      n++;
    } catch (e) {
      console.warn(table, row.id || '', e.message);
    }
  }
  return n;
}

await pool.query('BEGIN');
try {
  for (const t of order) {
    if (!files.includes(t + '.json')) continue;
    const n = await importTable(t);
    console.log(t, n);
  }
  await pool.query('COMMIT');
} catch (e) {
  await pool.query('ROLLBACK');
  throw e;
}
await pool.end();
console.log('Import ok');
