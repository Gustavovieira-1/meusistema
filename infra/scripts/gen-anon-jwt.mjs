import { createHmac } from 'crypto';
import { readFileSync, existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envPath = join(root, '.env');
let secret = process.env.JWT_SECRET || '';
if (!secret && existsSync(envPath)) {
  const txt = readFileSync(envPath, 'utf8');
  const m = txt.match(/^JWT_SECRET=(.*)$/m);
  secret = m ? m[1].trim() : '';
}
if (!secret) {
  console.error('Defina JWT_SECRET no infra/.env');
  process.exit(1);
}

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}
const header = b64url({ alg: 'HS256', typ: 'JWT' });
const now = Math.floor(Date.now() / 1000);
const payload = b64url({
  role: 'anon',
  iss: 'zira',
  aud: 'authenticated',
  iat: now,
  exp: now + 10 * 365 * 24 * 3600
});
const data = header + '.' + payload;
const sig = createHmac('sha256', secret).update(data).digest('base64url');
console.log(data + '.' + sig);
console.log('\nCole isso em infra/.env como ANON_KEY=...');
console.log('No cutover, o HTML usa essa chave no lugar da anon do Supabase.');
