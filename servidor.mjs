// Servidor local de Musicland: entrega la página y habla con la API de Claude, para que la clave nunca llegue al navegador.
// Sólo atiende a este computador. Arranque: npm start
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import Anthropic from '@anthropic-ai/sdk';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(path.join(AQUI, '.env')) } catch (e) { if (e.code !== 'ENOENT') console.error('No he podido leer el archivo .env:', e.message) }
if (!process.env.ANTHROPIC_API_KEY?.trim()) delete process.env.ANTHROPIC_API_KEY;

const PUERTO = Number(process.env.PUERTO ?? 3000), MODELO = 'claude-opus-5-6';
const PRECIO = {entrada: 4, salida: 20, busqueda: .01}; // dólares por millón de tokens y por búsqueda; sólo para la estimación de la terminal
const MAX_CUERPO = 2_000_000, MAX_REANUDAR = 5, LATIDO = 10_000;
const cliente = new Anthropic();

class Fallo extends Error { constructor(code, message) { super(message); this.code = code } }

// ---------- Claude ----------
// La respuesta debería ser JSON puro, pero a veces llega dentro de un bloque de código o con una frase delante.
function leerJSON(t) {
  const trozos = [t, t.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1], t.slice(t.search(/[{[]/), Math.max(t.lastIndexOf('}'), t.lastIndexOf(']')) + 1)];
  for (const x of trozos) try { if (x) return JSON.parse(x) } catch {}
  throw new Fallo('invalid_json', 'La IA ha contestado algo que no se puede leer como partitura.');
}

async function preguntar({prompt, modelTier, webSearch}, signal) {
  const messages = [{role: 'user', content: prompt}], uso = {entrada: 0, salida: 0, busquedas: 0}, t0 = Date.now();
  let r, container, texto = '';
  try {
    for (let i = 0; ; i++) {
      r = await cliente.beta.messages.stream({
        model: MODELO, max_tokens: 64000, thinking: {type: 'adaptive'}, output_config: {effort: modelTier === 'complex' ? 'high' : 'medium'},
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', messages, ...(container ? {container} : {}),
        ...(webSearch ? {tools: [{type: 'web_search_20260318', name: 'web_search', max_uses: 6}]} : {}),
      }, {signal}).finalMessage();
      uso.entrada += r.usage.input_tokens + (r.usage.cache_creation_input_tokens ?? 0) + (r.usage.cache_read_input_tokens ?? 0);
      uso.salida += r.usage.output_tokens; uso.busquedas += r.usage.server_tool_use?.web_search_requests ?? 0; container = r.container?.id ?? container;
      // Si otro modelo ha tomado el relevo, lo anterior al relevo no cuenta.
      const relevo = r.content.findLastIndex(b => b.type === 'fallback'); if (relevo >= 0) texto = '';
      texto += r.content.slice(relevo + 1).filter(b => b.type === 'text').map(b => b.text).join('');
      if (r.stop_reason !== 'pause_turn') break;
      if (i === MAX_REANUDAR) throw new Fallo('pausada', 'La búsqueda se ha alargado demasiado.');
      messages.push({role: 'assistant', content: r.content});
    }
  } finally {
    if (uso.salida) console.log(`  ${Math.round((Date.now() - t0) / 1000)} s · ${uso.entrada} tokens leídos, ${uso.salida} escritos${uso.busquedas ? `, ${uso.busquedas} búsquedas` : ''} · unos ${((uso.entrada * PRECIO.entrada + uso.salida * PRECIO.salida) / 1e6 + uso.busquedas * PRECIO.busqueda).toFixed(2)} USD`);
  }
  if (r.stop_reason === 'refusal') throw new Fallo('refusal', 'La IA ha preferido no trabajar con este capítulo.');
  if (r.stop_reason !== 'end_turn') throw new Fallo('incompleta', 'La respuesta de la IA ha llegado incompleta.');
  return leerJSON(texto);
}

function explicar(e) {
  if (e instanceof Fallo) return {code: e.code, message: e.message};
  const f = (code, message) => ({code, message});
  if (e instanceof Anthropic.AuthenticationError) return f('clave_mala', 'La clave de Claude no es válida. Revísala en el archivo .env y vuelve a ejecutar npm start.');
  if (e?.name === 'CredentialsError' || /resolve authentication method/i.test(e?.message)) return f('sin_clave', 'Falta tu clave de Claude. Ponla en el archivo .env y vuelve a ejecutar npm start.');
  if (e?.type === 'billing_error' || /credit balance/i.test(e?.message)) return f('sin_saldo', 'Tu cuenta de la API de Claude no tiene saldo. Puedes añadirlo en platform.claude.com.');
  if (e instanceof Anthropic.RateLimitError || e?.type === 'rate_limit_error') return f('rate_limited', 'Límite alcanzado.');
  if (e?.type === 'overloaded_error') return f('ocupada', 'La IA está saturada ahora mismo. Prueba en unos minutos.');
  if (e?.status === 413 || /prompt is too long/i.test(e?.message)) return f('prompt_too_large', 'Capítulo demasiado largo.');
  if (e instanceof Anthropic.APIConnectionError) return f('sin_red', 'No he podido conectar con Claude. Revisa tu conexión a internet.');
  return f('error', 'Claude ha devuelto un error; el detalle está en la terminal.');
}

// ---------- página ----------
const TIPOS = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8'};
// Sólo se entrega lo que forma la página: ni .env, ni .git, ni este archivo.
const PUBLICO = /^\/(?:index\.html|estilo\.css|(?:js|lib|instrumentos)\/[\w-][\w.-]*)$/;
const enviar = (res, estado, tipo, cuerpo) => res.writeHead(estado, {'Content-Type': tipo, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff'}).end(cuerpo);
const json = (res, estado, x) => enviar(res, estado, TIPOS['.json'], JSON.stringify(x));

async function cuerpo(req) {
  const l = []; let n = 0;
  for await (const c of req) { if ((n += c.length) > MAX_CUERPO) throw new Fallo('prompt_too_large', 'Capítulo demasiado largo.'); l.push(c) }
  let d; try { d = JSON.parse(Buffer.concat(l).toString('utf8')) } catch {}
  if (typeof d?.prompt !== 'string' || !d.prompt.trim()) throw new Fallo('peticion', 'Petición no válida.');
  return {prompt: d.prompt, modelTier: d.modelTier, webSearch: d.webSearch === true};
}

const servidor = http.createServer(async (req, res) => {
  const {port} = servidor.address(), casas = [`localhost:${port}`, `127.0.0.1:${port}`], ruta = req.url.split('?')[0];
  // Otra web abierta en el mismo navegador no debe poder gastar la clave.
  if (!casas.includes(req.headers.host) || (req.headers.origin && !casas.some(c => req.headers.origin === `http://${c}`))) return enviar(res, 403, TIPOS['.txt'], 'No permitido');
  if (ruta === '/api/estado' && req.method === 'GET') return json(res, 200, {musicland: true, webSearch: true});
  if (ruta === '/api/json' && req.method === 'POST') {
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) return json(res, 415, {error: {code: 'peticion', message: 'Petición no válida.'}});
    let d; try { d = await cuerpo(req) } catch (e) { return json(res, 400, {error: explicar(e)}) }
    // Componer tarda minutos: un espacio cada poco mantiene viva la conexión, y el JSON admite espacios delante.
    res.writeHead(200, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}); res.write(' ');
    const corte = new AbortController(), pulso = setInterval(() => res.write(' '), LATIDO); res.on('close', () => { clearInterval(pulso); corte.abort() }); // si se cierra la página, no se sigue pagando
    console.log(d.modelTier === 'complex' ? 'Componiendo…' : 'Consultando a la IA…');
    let r; try { r = {ok: await preguntar(d, corte.signal)} } catch (e) { if (corte.signal.aborted) return console.log('  Cancelado: se ha cerrado la página.'); r = {error: explicar(e)}; console.error('  Error:', e.message) }
    clearInterval(pulso); return res.end(JSON.stringify(r));
  }
  const f = ruta === '/' ? '/index.html' : ruta;
  if (!['GET', 'HEAD'].includes(req.method) || !PUBLICO.test(f)) return enviar(res, 404, TIPOS['.txt'], 'No existe');
  try { enviar(res, 200, TIPOS[path.extname(f)] ?? 'application/octet-stream', await readFile(path.join(AQUI, f))) } catch { enviar(res, 404, TIPOS['.txt'], 'No existe') }
});
servidor.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `El puerto ${PUERTO} está ocupado. Quizá Musicland ya está abierto en otra terminal; si no, prueba: PUERTO=3001 npm start` : e.message); process.exit(1) });
servidor.listen(PUERTO, '127.0.0.1', () => {
  const url = `http://localhost:${servidor.address().port}`;
  console.log(`\nMusicland está en ${url}\nPara cerrarlo: Ctrl + C\n`);
  if (!process.env.ANTHROPIC_API_KEY) console.log('No hay clave en el archivo .env. Los capítulos preparados suenan igual; para componer otros, sigue los pasos del README.\n');
  if (process.platform === 'darwin' && !process.env.NO_ABRIR) spawn('open', [url], {stdio: 'ignore'}).on('error', () => {});
});
