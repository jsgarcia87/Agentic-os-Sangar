import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

let localReply = null;
let apiReply = null;
const seen = { local: [], api: [] };
const srv = http.createServer((req, res) => {
  let b = '';
  req.on('data', (c) => (b += c)).on('end', () => {
    const api = req.url === '/v1/messages';
    seen[api ? 'api' : 'local'].push(b);
    const r = api ? apiReply : localReply;
    res.writeHead(r === null ? 500 : 200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(api ? { content: [{ type: 'text', text: r }] } : { choices: [{ message: { content: r } }] }));
  });
});
await new Promise((r) => srv.listen(0, r));
const base = `http://127.0.0.1:${srv.address().port}`;
Object.assign(process.env, { LLM_URL: `${base}/v1x`, MEDICO_API_URL: base, MEDICO_API_KEY: 'clave-de-prueba' });
const { config } = await import('../server/config.js');
const { redact } = await import('../server/redact.js');
const { diagnose, matchRule, prepareLogs, apiAllowed } = await import('../server/medico.js');
const { problemsOf } = await import('../server/guardian.js');
test.after(() => srv.close());

const incident = { house: 'web', city: 'x', image: 'php', kind: 'down', detail: 'Está parado', dockerStatus: 'Exited (1)' };
const good = JSON.stringify({ causa: 'La base no responde', arreglo: 'Arranca la base', accion: 'reiniciar', confianza: 'alta' });

test('redact tapa secretos y conserva lo útil', () => {
  for (const [text, secret] of [
    ['DB_PASSWORD=hunter22', 'hunter22'],
    ['{"password":"mi clave, larga","user":"a"}', 'clave, larga'],
    ['MYSQL_ROOT_PASSWORD: s3cr3t', 's3cr3t'],
    ['mysql://root:abc123@db:3306/x', 'abc123'],
    ['redis://:abc123@redis:6379', 'abc123'],
    ['Authorization: Basic dXNlcjpwYXNz', 'dXNlcjpwYXNz'],
    ['Cookie: a=1; PHPSESSID=zzz999', 'zzz999'],
    ['GET /x?token=qwerty99&y=1', 'qwerty99'],
    ['curl --password qwerty99', 'qwerty99'],
    ['usuario ana@example.com entra', 'ana@example.com'],
    ['desde 83.45.12.9', '83.45.12.9'],
    ['-----BEGIN PRIVATE KEY-----\nMIIabc\n-----END PRIVATE KEY-----', 'MIIabc'],
  ]) assert.ok(!redact(text).includes(secret), redact(text));
  assert.equal(redact('ECONNREFUSED 172.18.0.2:3306'), 'ECONNREFUSED 172.18.0.2:3306');
  assert.match(redact('Access denied for user root (using password: YES)'), /Access denied for user root/);
});

test('prepareLogs junta repetidas, respeta el tope y conserva errores antiguos', () => {
  const lines = ['2026-12-30T08:00:00.1Z FATAL inicial', ...Array.from({ length: 900 }, (_, i) => `2026-12-30T08:00:01.1Z linea ${i}`), 'fin', 'fin'];
  const out = prepareLogs(lines, 4500);
  assert.equal(out[0], 'FATAL inicial');
  assert.equal(out.at(-1), 'fin (×2)');
  assert.ok(out.join('\n').length <= 4500);
});

test('reglas', () => {
  assert.equal(matchRule(['connect ECONNREFUSED 172.18.0.2:3306']).id, 'net');
  assert.equal(matchRule([], 'Exited (137) 2 days ago').id, 'oom');
  assert.equal(matchRule(['todo bien']), null);
});

test('por defecto usa el modelo local aunque haya clave de API', async () => {
  localReply = good;
  const d = await diagnose(incident, ['DB_PASSWORD=hunter22', 'algo raro'], {});
  assert.equal(d.engine, 'local');
  assert.equal(d.confidence, 'baja'); // aunque el modelo diga «alta»
  assert.equal(seen.api.length, 0);
  assert.ok(!seen.local.at(-1).includes('hunter22'));
});

test('una parada limpia no pregunta al modelo', async () => {
  const before = seen.local.length;
  const d = await diagnose({ ...incident, dockerStatus: 'Exited (0) 3 days ago' }, ['worker process 21 exited with code 0', 'exit'], {});
  assert.equal(d.engine, 'reglas');
  assert.match(d.cause, /ordenada/);
  assert.equal(seen.local.length, before);
});

test('modelo con basura: no se rompe; las reglas mandan sobre el modelo local', async () => {
  localReply = 'no sé qué decir';
  assert.match((await diagnose(incident, ['algo raro'], {})).cause, /no dejan clara/);
  const d = await diagnose(incident, ['no space left on device'], {});
  assert.equal(d.engine, 'reglas');
  assert.match(d.cause, /disco/);
});

test('API: se usa si está activada, cae a local si falla y respeta el tope', async () => {
  config.medico.engine = 'api';
  apiReply = good;
  const usage = {};
  assert.equal((await diagnose(incident, ['token=abc', 'boom'], usage)).engine, 'api');
  assert.equal(usage.calls, 1);
  assert.ok(!seen.api.at(-1).includes('token=abc'));
  apiReply = null;
  localReply = good;
  const d = await diagnose(incident, ['boom'], usage);
  assert.equal(d.engine, 'local');
  assert.match(d.notes[0], /500/);
  usage.calls = config.medico.apiMaxPerDay;
  assert.equal(apiAllowed(usage), false);
  config.medico.engine = 'local';
});

test('vigía: distingue parado, bucle, salud y disco', () => {
  const h = (x) => ({ id: x.container, name: x.container, image: 'i', state: 'running', status: 'Up 4 days', condition: 'ok', ...x });
  const w = {
    cities: [{ id: 'c', houses: [h({ container: 'bien' }), h({ container: 'caido', state: 'exited', status: 'Exited (1)', condition: 'down' }), h({ container: 'bucle', state: 'restarting', condition: 'restarting' }), h({ container: 'bucle2', status: 'Up 3 seconds' }), h({ container: 'enfermo', condition: 'warn' })] }],
    storages: [{ id: 'nas', active: true, used: 95, total: 100 }],
    errors: ['Docker: no responde'],
  };
  assert.deepEqual(problemsOf(w).map((p) => p.kind), ['down', 'loop', 'loop', 'unhealthy', 'disk', 'api']);
});
