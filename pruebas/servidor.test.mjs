// Arranca el servidor de verdad contra una API de Claude simulada. No gasta nada.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

let api, base, pedidos = [], responder, hijos = [];
const texto = (t, stop = 'end_turn') => ({content: [{type: 'text', text: t}], stop});
function sse(res, {content, stop}) {
  res.writeHead(200, {'content-type': 'text/event-stream'}); const e = d => res.write(`event: ${d.type}\ndata: ${JSON.stringify(d)}\n\n`);
  e({type: 'message_start', message: {id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: {input_tokens: 10, output_tokens: 1}}});
  content.forEach((b, i) => { e({type: 'content_block_start', index: i, content_block: b.type === 'text' ? {type: 'text', text: ''} : b}); if (b.type === 'text') e({type: 'content_block_delta', index: i, delta: {type: 'text_delta', text: b.text}}); e({type: 'content_block_stop', index: i}) });
  e({type: 'message_delta', delta: {stop_reason: stop, stop_sequence: null}, usage: {output_tokens: 20}}); e({type: 'message_stop'}); res.end();
}
const error = (estado, type, message) => res => res.writeHead(estado, {'content-type': 'application/json', 'x-should-retry': 'false'}).end(JSON.stringify({type: 'error', error: {type, message}}));
async function arrancar(clave) {
  const env = {...process.env, PUERTO: '0', NO_ABRIR: '1', ANTHROPIC_BASE_URL: `http://127.0.0.1:${api.address().port}`, ANTHROPIC_API_KEY: clave, HOME: '/nonexistent', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1'};
  const h = spawn(process.execPath, ['servidor.mjs'], {cwd: new URL('..', import.meta.url), env}); hijos.push(h); let s = ''; h.stderr.on('data', d => s += d);
  return new Promise((ok, mal) => { h.stdout.on('data', d => { s += d; const m = s.match(/localhost:(\d+)/); if (m) ok(`http://127.0.0.1:${m[1]}`) }); h.on('exit', () => mal(new Error(s))) });
}
const pedir = async (cuerpo = {prompt: 'hola'}, url = base, headers = {}) => (await fetch(url + '/api/json', {method: 'POST', headers: {'content-type': 'application/json', ...headers}, body: JSON.stringify(cuerpo)}));

before(async () => {
  api = http.createServer(async (req, res) => { let b = ''; for await (const c of req) b += c; pedidos.push({clave: req.headers.authorization ?? req.headers['x-api-key'], ...JSON.parse(b)}); const r = responder(pedidos.length); typeof r === 'function' ? r(res) : sse(res, r) }).listen(0, '127.0.0.1');
  await once(api, 'listening'); base = await arrancar('clave-de-prueba');
});
after(() => { hijos.forEach(h => h.kill()); api.closeAllConnections(); api.close() });

test('entrega la página, pero no la clave ni el código del servidor', async () => {
  for (const f of ['/', '/js/app.js', '/js/conexion.js', '/instrumentos/' + (await import('node:fs')).readdirSync(new URL('../instrumentos', import.meta.url)).find(x => x.endsWith('.json'))]) assert.equal((await fetch(base + f)).status, 200, f);
  for (const f of ['/.env', '/.env.ejemplo', '/.git/config', '/servidor.mjs', '/package.json', '/js/%2e%2e/.env', '/js/..%2f.env', '/node_modules/x']) assert.equal((await fetch(base + f)).status, 404, f);
  const crudo = await new Promise(ok => http.get({port: new URL(base).port, host: '127.0.0.1', path: '/js/../.env'}, r => ok(r.statusCode))); assert.equal(crudo, 404);
});
test('compone y lee el JSON aunque venga envuelto', async () => {
  for (const t of ['{"a":1}', 'Aquí está:\n```json\n{"a":1}\n```', 'Claro: {"a":1} Listo.']) { responder = () => texto(t); assert.deepEqual(await (await pedir({prompt: 'p', modelTier: 'complex'})).json(), {ok: {a: 1}}) }
  const p = pedidos.at(-1); assert.match(p.clave, /clave-de-prueba$/); assert.equal(p.model, 'claude-opus-5-6'); assert.equal(p.output_config.effort, 'high'); assert.equal(p.tools, undefined);
});
test('busca en la web y reanuda una respuesta en pausa', async () => {
  let n = 0; responder = () => n++ ? texto('1}') : texto('{"a":', 'pause_turn'); assert.deepEqual(await (await pedir({prompt: 'p', webSearch: true})).json(), {ok: {a: 1}});
  const p = pedidos.at(-1); assert.equal(p.tools[0].name, 'web_search'); assert.equal(p.messages.length, 2); assert.equal(p.messages[1].role, 'assistant');
});
test('explica cada error', async () => {
  const casos = [[error(401, 'authentication_error', 'invalid x-api-key'), 'clave_mala'], [error(429, 'rate_limit_error', 'x'), 'rate_limited'], [error(400, 'invalid_request_error', 'Your credit balance is too low'), 'sin_saldo'], [error(400, 'invalid_request_error', 'prompt is too long: 9 tokens'), 'prompt_too_large'], [error(529, 'overloaded_error', 'x'), 'ocupada'], [texto('', 'refusal'), 'refusal'], [texto('{"a":', 'max_tokens'), 'incompleta'], [texto('no puedo'), 'invalid_json']];
  for (const [r, code] of casos) { responder = () => r; assert.equal((await (await pedir()).json()).error.code, code) }
});
test('avisa si falta la clave', async () => { const u = await arrancar(''); assert.equal((await (await pedir(undefined, u)).json()).error.code, 'sin_clave') });
test('no atiende a otras webs ni peticiones raras', async () => {
  const n = pedidos.length; assert.equal((await pedir(undefined, base, {origin: 'https://otra.example'})).status, 403); assert.equal((await pedir(undefined, base, {'content-type': 'text/plain'})).status, 415);
  assert.equal(await new Promise(ok => http.get({port: new URL(base).port, host: '127.0.0.1', path: '/', headers: {host: 'otra.example'}}, r => ok(r.statusCode))), 403);
  assert.equal((await pedir({})).status, 400); assert.equal((await pedir({prompt: 'x'.repeat(2_100_000)})).status, 400); assert.equal(pedidos.length, n);
});
