{
const $ = i => document.getElementById(i), esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const plano = s => ML.limpio(s).replace(/_/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(), clave = s => plano(s).replace(/\b(capitulo|cap|chapter|ch|c)\b/g, ' ').replace(/\s+/g, ' ').trim();
const guarda = {leer(k, d) { try { return JSON.parse(localStorage.getItem('ml.' + k)) ?? d } catch { return d } }, poner(k, v) { try { localStorage.setItem('ml.' + k, JSON.stringify(v)) } catch {} }};
// Los libros se guardan en este navegador (IndexedDB) para no tener que añadirlos otra vez
const estante = {
  db: new Promise(ok => { try { const r = indexedDB.open('musicland', 1); r.onupgradeneeded = () => r.result.createObjectStore('libros', {keyPath: 'id'}); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => ok(null) } catch { ok(null) } }),
  async haz(modo, fn) { const d = await this.db; if (!d) return null; return new Promise(ok => { try { const r = fn(d.transaction('libros', modo).objectStore('libros')); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null) } catch { ok(null) } }) },
  todos() { return this.haz('readonly', s => s.getAll()).then(l => (l || []).sort((a, b) => b.visto - a.visto)) }, poner(l) { return this.haz('readwrite', s => s.put(l)) }, quitar(id) { return this.haz('readwrite', s => s.delete(id)) }
};
let P = null, S = 0, motor, pista, sonando = false, avance = 0, ultimo = 0, vistas = 0, turno = 0, notas = [], cambio = 0, libro = null, cap = null, MAX = 170000;
let sample = null; const conIA = conectarIA().then(s => sample = s).catch(() => null);
const cielo = new Escenario($('cielo'));

// ---------- pantallas ----------
let vista = 'portada';
function ver(p) {
  vista = p; document.body.dataset.p = p; for (const s of ['portada', 'indice', 'componiendo', 'escena']) $(s).hidden = s !== p; $('barra').hidden = p !== 'escena'; $('bdet').hidden = p !== 'escena'; $('bcap').hidden = !libro || p === 'indice' || p === 'componiendo'; panel(false); oscuro(false);
  cielo.trabaja = p === 'componiendo'; cielo.poner(p, p === 'escena' ? P.escenas[S] : null); if (p === 'escena') { document.documentElement.style.setProperty('--h', P.escenas[S].tono) } moverse();
  document.querySelector('main').scrollTop = 0; if (p === 'portada') { pintarEstante(); ideas() }
}
function panel(v) { $('panel').hidden = !v; $('bdet').setAttribute('aria-expanded', !!v); if (v) { pauta(); $('cierra').focus() } }
const oscuro = v => { document.body.classList.toggle('oscuro', v); cielo.oscuro = v ? 1 : 0; $('leer').setAttribute('aria-pressed', v); $('leer').textContent = v ? 'Encender' : 'Leer a oscuras' };
let reloj; function moverse() { document.body.classList.remove('quieto'); clearTimeout(reloj); reloj = setTimeout(() => { if (vista === 'escena' && sonando && $('panel').hidden && $('aviso').hidden && !document.querySelector('#barra :focus-visible,header :focus-visible')) document.body.classList.add('quieto') }, 6000) }
for (const e of ['pointermove', 'pointerdown', 'keydown']) addEventListener(e, moverse, {passive: true});
function aviso(t, botones = []) {
  const a = $('aviso'); a.hidden = !t; a.querySelector('p').textContent = t || ''; if (!t) return; moverse();
  a.querySelector('div').replaceChildren(...[...botones, ['Cerrar', null]].map(([txt, fn]) => { const b = document.createElement('button'); b.textContent = txt; b.onclick = () => { aviso(''); fn?.() }; return b }));
}
const fallo = (e, otra) => aviso(e?.code === 'rate_limited' ? 'La IA ha llegado a su límite por ahora. Prueba dentro de un rato.' : e?.code === 'not_granted' ? 'Para componer, la página necesita tu permiso para usar Claude.' : e?.code === 'prompt_too_large' ? 'Ese capítulo es demasiado largo para leerlo de una vez.' : 'No he podido terminar la banda sonora. ' + (e?.message || ''), [['Volver a intentarlo', otra]]);
const SIN_IA = (window.claude ? 'Aquí no hay conexión con la IA. Abre la página con tu sesión de Claude para componer' : 'Aquí no hay conexión con la IA. Abre Musicland con «npm start», como explica el README') + '; mientras, puedes escuchar los capítulos ya preparados.';

// ---------- libro ----------
async function adjuntar(f) {
  if (!f) return; const yo = ++turno; $('ccap').textContent = f.name; $('cpaso').textContent = 'Abriendo el libro'; ver('componiendo');
  try { const l = await LIBRO.abrir(f, (i, n) => { if (yo === turno) $('cpaso').textContent = `Leyendo la página ${i} de ${n}` }); if (yo !== turno) return; l.id = plano(l.titulo) + ' ' + l.texto.length; l.visto = Date.now(); estante.poner(l); abrirLibro(l) }
  catch (e) { if (yo === turno) { ver(libro ? 'indice' : 'portada'); aviso(e?.message || 'No he podido abrir ese archivo.') } }
}
function abrirLibro(l) { libro = l; l.visto = Date.now(); $('ltit').textContent = l.titulo; $('laut').textContent = l.autor; $('busca').value = ''; const c = l.capitulos.length; $('busca').hidden = c < 2; $('pags').hidden = !!c || !l.paginas;
  $('lnota').textContent = c ? '' : l.paginas ? 'No he encontrado los capítulos. Dime de qué página a qué página del PDF va el tuyo.' : 'No he encontrado los capítulos en este EPUB, así que lo ofrezco entero.'; ver('indice'); pintarIndice() }
const kCap = i => { const c = libro.capitulos[i]; return 'archivo ' + clave(`${libro.titulo} ${c.nombre} ${c.fin - c.ini}`) };
function pintarIndice() {
  const q = plano($('busca').value), C = libro.capitulos, hechas = new Set(guarda.leer('hechas', []).map(x => x.k[1])), ult = guarda.leer('libros', {})[libro.id], mx = Math.max(...C.map(c => c.n || C.length < 40 ? c.fin - c.ini : 0), 1), num = C.filter(c => c.n).length > 2;
  const fila = i => { const c = C[i], m = Math.max(1, Math.round((c.fin - c.ini) / 1300)), ya = hechas.has(kCap(i)); return `<li><button data-i="${i}" class="${ya ? 'ya ' : ''}${ult === i ? 'ult' : ''}"><span>${esc(c.nombre)}</span><small>${ya ? 'Ya tiene música' : ult === i ? 'El último que abriste' : m + ' min'}</small><i style="--w:${Math.min(100, (c.fin - c.ini) / mx * 100)}%"></i></button></li>` };
  const v = C.map((c, i) => i).filter(i => !q || (/^\d+$/.test(q) ? String(C[i].n).startsWith(q) : plano(C[i].nombre).includes(q) || C[i].n && C[i].n === LIBRO.numero('capitulo ' + clave(q)))), A = v.filter(i => !num || C[i].n), B = v.filter(i => num && !C[i].n);
  $('caps').innerHTML = !C.length ? (libro.paginas ? '' : '<li><button data-i="-1"><span>Todo el texto</span></button></li>') : A.map(fila).join('') + (B.length ? '<li><h2>Otros apartados</h2></li>' + B.map(fila).join('') : '') || '<li class="nota">Ningún capítulo coincide con esa búsqueda.</li>';
  if (!q) $('caps').querySelector('.ult')?.scrollIntoView({block: 'center'});
}
function elegir(i, denuevo) {
  const c = libro.capitulos[i]; if (!c) return leerTrozo(libro.texto, 'Texto completo', 'archivo ' + clave(libro.titulo) + ' entero', denuevo, null);
  const g = guarda.leer('libros', {}); g[libro.id] = i; guarda.poner('libros', g); leerTrozo(libro.texto.slice(c.ini, c.fin), c.nombre, kCap(i), denuevo, i);
}
async function leerTrozo(texto, nombre, k, denuevo, i) {
  if (texto.trim().length < 300) return aviso('Ese apartado casi no tiene texto. Elige el capítulo que hay dentro.');
  if (texto.length > MAX) return aviso('Ese apartado es demasiado largo para leerlo de una vez. Elige un capítulo más corto.');
  const l = libro, yo = ++turno; iniciarAudio(); const hecho = !denuevo && guarda.leer('hechas', []).find(x => x.k[1] === k); if (hecho) { cap = i; cargar(hecho); return tocar() }
  callar(); $('ccap').textContent = nombre; $('cpaso').textContent = 'Preparando'; ver('componiendo'); const otra = () => leerTrozo(texto, nombre, k, true, i);
  try { await Promise.race([conIA, new Promise(r => setTimeout(r, 8000))]); if (yo !== turno) return; if (!sample) { ver('indice'); pintarIndice(); return aviso(SIN_IA) }
    const p = await componer({titulo: l.titulo, autor: l.autor || 'autor no indicado', capitulo: nombre, texto, denuevo, k}, clave(`${l.titulo} ${nombre}`), yo, {}, otra, () => cap = i); if (yo === turno && !p) { ver('indice'); pintarIndice() }
  } catch (e) { if (yo === turno) { ver('indice'); pintarIndice(); fallo(e, otra) } }
}

// ---------- sin archivo: título y capítulo ----------
const pedir = t => { $('pide').value = t; buscar(t) };
async function buscar(t) {
  t = t.trim(); if (!t) return $('pide').focus(); const yo = ++turno, k = clave(t); iniciarAudio(); libro = null; cap = null;
  const hecho = guarda.leer('hechas', []).find(x => x.k.includes(k)) || EJEMPLOS.find(x => x.pide.some(p => clave(p) === k)); if (hecho) { cargar(hecho); return tocar() }
  callar(); $('ccap').textContent = t; $('cpaso').textContent = 'Reconociendo el libro'; ver('componiendo'); const vuelve = (m, b) => { ver('portada'); $('sin').open = true; aviso(m, b) };
  try {
    await Promise.race([conIA, new Promise(r => setTimeout(r, 8000))]); if (yo !== turno) return; if (!sample) return vuelve(SIN_IA);
    const web = !!(await sample.limits?.().catch(() => null))?.webSearch, r = await sample.json(IA.RECONOCER(t), {modelTier: 'default'}); if (yo !== turno) return;
    if (r.estado === 'falta_capitulo') return vuelve(`${r.titulo}, de ${r.autor}. ¿Por qué capítulo vas?`, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => [String(n), () => pedir(`${r.titulo}, capítulo ${n}`)]));
    if (r.estado !== 'ok') return vuelve(r.mensaje || 'No reconozco ese libro. Prueba con el título completo y el autor.', (r.opciones || []).slice(0, 4).map(o => [String(o), () => pedir(String(o))]));
    $('ccap').textContent = `${r.titulo}, ${r.capitulo}`; const p = await componer(r, k, yo, web ? {webSearch: true} : {}, () => buscar(t)); if (yo === turno && !p) { ver('portada'); $('sin').open = true }
  } catch (e) { if (yo === turno) { ver('portada'); $('sin').open = true; fallo(e, () => buscar(t)) } }
}

// ---------- componer y comprobar ----------
async function componer(r, k, yo, op, otra, listo) {
  $('cpaso').textContent = r.texto ? 'Leyendo el capítulo entero y componiendo' : 'Repasando qué ocurre y componiendo';
  const j = await sample.json(IA.COMPONER(r), {modelTier: 'complex', ...op, ...(r.denuevo ? {cache: false} : {})}); if (yo !== turno) return true;
  if (!j || j.conozco === false) { aviso(r.texto ? `No he podido componer con ese texto. ${j?.motivo || ''}` : `Reconozco ${r.titulo}, pero no conozco ese capítulo lo bastante bien como para ponerle música sin inventar. Con el EPUB o el PDF sí podría. ${j?.motivo || ''}`); return false }
  const p = {...ML.validar(j), minutos: Math.min(90, Math.max(3, +j.minutos || 20)), fuentes: (Array.isArray(j.fuentes) ? j.fuentes : []).filter(f => /^https:\/\//.test(f?.url)).slice(0, 4), k: [k, r.k || clave(`${r.titulo} ${r.capitulo}`)], comprobando: true};
  if (r.texto) { p.obra.titulo ||= r.titulo; p.obra.capitulo = r.capitulo; p.fuentes = []; if (!IA.ubicar(p, r.texto)) { aviso('Las escenas que ha propuesto la IA no aparecen en el texto del capítulo, así que no las voy a poner.', [['Volver a intentarlo', otra]]); return false } }
  listo?.(); cargar(p); tocar(); comprobar(p, r, op, otra); return true;
}
async function comprobar(p, r, op, otra) {
  try {
    const v = await sample.json(r.texto ? IA.COMPROBAR_TEXTO(p, r.texto) : IA.COMPROBAR(p), {modelTier: 'default', ...op}), act = P === p ? p.escenas[S] : null, bien = r.texto ? IA.juzgarTexto(p, v) : IA.juzgar(p, v);
    if (!bien) { p.comprobando = false; if (P !== p) return; pausar(); S = Math.max(0, p.escenas.indexOf(act)); pintar(); const nada = p.escenas.every(e => e.v === 'falso'), c = p.escenas.filter(e => e.v === 'confirmado').length;
      return aviso(nada ? 'He parado la música: al comprobarlo, nada de lo que había compuesto ocurre en este capítulo.' : `He parado la música: sólo he podido confirmar ${c} de las escenas de este capítulo, menos de la mitad. ${r.texto ? '' : 'Añadir el archivo del libro suele resolverlo.'}`, [['Volver a intentarlo', otra], ...(nada ? [] : [['Escucharla igualmente', () => P === p && tocar()]])]) }
    if (P === p) { const n = p.escenas.indexOf(act); if (n >= 0) { S = n; vistas = Math.max(vistas, S) } else ir(Math.min(S, p.escenas.length - 1)) }
  } catch { p.sinComprobar = true }
  p.comprobando = false; const {comprobando, ...q} = p; guarda.poner('hechas', [q, ...guarda.leer('hechas', []).filter(x => x.k[1] !== q.k[1])].slice(0, 16)); if (P === p) pintar();
}

// ---------- reproducción ----------
function iniciarAudio() { if (!motor) { motor = new ML.Motor(new (window.AudioContext || webkitAudioContext)({latencyHint: 'playback'})); volumen() } motor.ctx.resume() }
function volumen() { if (!motor) return; motor.musica.gain.value = ($('vm').value / 85) ** 1.6; motor.fondo.gain.value = .33 * ($('va').value / 60) ** 1.6 }
async function abrirEscena() {
  const n = ++cambio, e = P.escenas[S]; decir('Afinando');
  try { await motor.cargar(e) } catch { decir('No se han podido cargar los instrumentos'); return }
  if (n !== cambio || !sonando) return; const t = motor.ctx.currentTime; if (pista) motor.cerrar(pista, t); pista = motor.abrir(e, t + .1, S + 1); notas = pista.eventos; decir(); const s = P.escenas[S + 1]; if (s) motor.cargar(s).catch(() => {});
}
async function tocar() { iniciarAudio(); if (sonando && pista?.e === P.escenas[S]) return; sonando = true; cielo.an = motor.oido; boton(); if (!pista || pista.e !== P.escenas[S]) await abrirEscena(); try { await navigator.wakeLock?.request('screen') } catch {} }
function pausar() { sonando = false; cielo.an = null; motor?.ctx.suspend(); boton(); decir(); moverse() }
function callar() { cambio++; if (pista && motor) { motor.cerrar(pista, motor.ctx.currentTime, 2); pista = null } sonando = false; cielo.an = null; boton() }
function ir(n) { S = Math.max(0, Math.min(P.escenas.length - 1, n)); vistas = Math.max(vistas, S); avance = 0; recordar(); pintar(); if (sonando) abrirEscena() }
const hayMas = () => libro && cap != null && (() => { const C = libro.capitulos, num = C.filter(c => c.n).length > 2; for (let i = cap + 1; i < C.length; i++) if ((!num || C[i].n) && C[i].fin - C[i].ini > 800) return i; return null })();
function siguiente() { if (S < P.escenas.length - 1) return ir(S + 1); const n = hayMas(); if (n != null && n !== false) elegir(n) }
function recordar() { const l = guarda.leer('sitio', {}); l[P.obra.titulo + P.obra.capitulo] = {S, vistas}; guarda.poner('sitio', l) }
const dura = () => $('min').value * 60 * P.escenas[S].peso / P.escenas.reduce((a, e) => a + e.peso, 0);
setInterval(() => {
  const ya = performance.now(), dt = (ya - ultimo) / 1000; ultimo = ya; if (!motor) return;
  if (motor.ctx.state === 'running' && (sonando || motor.pistas.length)) { motor.avanzar(motor.ctx.currentTime + (document.hidden ? 4 : 1.4)); if (sonando) avance += Math.min(dt, 5) }
  if (!sonando || !P) return; if ($('auto').checked && avance > dura() && S < P.escenas.length - 1) ir(S + 1); decir(); tiraAvance();
}, 250);

// ---------- pintar ----------
const ICONO = {play: 'M7 4v16l14-8z', pausa: 'M6 4h4v16H6zM14 4h4v16h-4z'};
function boton() { $('play').querySelector('path').setAttribute('d', sonando ? ICONO.pausa : ICONO.play); $('play').setAttribute('aria-label', sonando ? 'Pausa' : 'Reproducir') }
let dicho = ''; function decir(x) { if (!P) return; const r = Math.round((dura() - avance) / 60), t = x || (!sonando ? 'En pausa' : S === P.escenas.length - 1 ? 'Última escena, sigue sonando' : !$('auto').checked ? 'Avanza cuando tú quieras' : r > 0 ? `Cambia en unos ${r} min` : 'Cambia enseguida'); if (t !== dicho) $('dice').textContent = dicho = t }
const oculta = i => i > vistas && !$('ver').checked, tiraAvance = () => $('tira').children[S]?.firstChild.style.setProperty('--a', Math.min(100, avance / dura() * 100) + '%');
function cargar(j) {
  P = j.comprobando ? j : Array.isArray(j.escenas[0].tema) ? {...j} : {...ML.validar(j), minutos: j.minutos, fuentes: j.fuentes, preparada: true};
  const s = guarda.leer('sitio', {})[P.obra.titulo + P.obra.capitulo] || {}; S = Math.min(s.S | 0, P.escenas.length - 1); vistas = Math.max(S, s.vistas | 0); avance = 0; $('min').value = P.minutos; $('minv').textContent = $('min').value; aviso(''); recordar(); ver('escena'); pintar();
}
function pintar() {
  const e = P.escenas[S], ult = S === P.escenas.length - 1, mas = ult ? hayMas() : null; document.documentElement.style.setProperty('--h', e.tono); if (vista === 'escena') cielo.poner('escena', e);
  $('obra').textContent = `${P.obra.titulo}. ${P.obra.capitulo}`; $('lugar').textContent = e.lugar; if ($('titulo').textContent !== e.titulo) { $('titulo').textContent = e.titulo; if (!cielo.quieto) $('escena').animate([{opacity: 0, transform: 'translateY(12px)'}, {opacity: 1, transform: 'none'}], {duration: 1400, easing: 'ease-out'}) } $('hecho').textContent = e.hecho; $('porque').textContent = e.porque;
  $('sig').textContent = ult ? 'Siguiente capítulo' : 'Siguiente escena'; $('sig').hidden = ult && (mas == null || mas === false);
  $('tnombre').textContent = 'Tema: ' + e.temaNombre; $('tidea').textContent = e.temaIdea;
  const N = {violin: 'violín', organo: 'órgano'}, M = {jonico: 'mayor', eolico: 'menor', dorico: 'dórico', menor_armonica: 'menor armónico', frigio_dominante: 'frigio español'}, ton = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'][e.escrita.l] + ['♭', '', '♯'][e.escrita.a + 1];
  $('datos').textContent = `${ton} ${M[e.modo] || e.modo}, ${Math.round(e.tempo)} pulsos por minuto. Suenan ${[...new Set([e.melodia, e.contracanto, e.armonia, e.bajo].filter(Boolean))].map(i => N[i] || i).join(', ')}.`;
  $('tira').innerHTML = P.escenas.map((x, i) => `<button data-i="${i}" style="flex:${+x.peso} 1 0;--c:${+x.tono}" aria-label="${oculta(i) ? 'Escena ' + (i + 1) : esc(x.titulo)}" ${oculta(i) ? '' : `title="${esc(x.titulo)}"`} ${i === S ? 'aria-current="step"' : ''}><i style="height:${8 + x.tension * 3.6}px;--a:${i < S ? 100 : 0}%"></i></button>`).join('');
  $('lista').innerHTML = P.escenas.map((x, i) => `<li><button data-i="${i}" ${i === S ? 'aria-current="step"' : ''}><i style="background:oklch(.75 .13 ${+x.tono})"></i><span>${oculta(i) ? 'Escena ' + (i + 1) : esc(x.titulo)}</span>${oculta(i) || !x.v ? '' : `<small>${x.v === 'confirmado' ? 'confirmada' : 'sin confirmar'}</small>`}</button></li>`).join('');
  const c = P.escenas.filter(x => x.v === 'confirmado').length, dud = P.escenas.filter((x, i) => x.v === 'dudoso' && x.nota && !oculta(i)), q = P.quitadas, dt = P.deTexto;
  $('fidelidad').innerHTML = `<p>${P.preparada ? '<strong>Capítulo preparado a mano</strong> y contrastado con esta fuente:' : P.comprobando ? (dt ? '<strong>Todas las escenas están situadas en tu libro.</strong> Repasando que los hechos se cuenten bien.' : '<strong>Comprobando los hechos</strong> con una segunda lectura independiente.') : P.sinComprobar ? (dt ? '<strong>Escenas situadas en tu libro</strong>, pero la segunda lectura no ha terminado.' : '<strong>Sin comprobar:</strong> la segunda lectura no ha terminado.') : `<strong>${c} de ${P.escenas.length} escenas confirmadas</strong> ${dt ? 'contra el texto de tu libro' : 'por una segunda lectura independiente'}${q ? `; ${q} descartada${q > 1 ? 's' : ''} por no ser de este capítulo` : ''}${P.reordenado ? '; orden corregido' : ''}.`}</p>${P.fuentes?.length ? `<ul>${P.fuentes.map(f => `<li><a href="${esc(f.url)}">${esc(f.titulo || f.url)}</a></li>`).join('')}</ul>` : ''}${dud.length ? `<ul>${dud.map(x => `<li>${esc(x.titulo)}: ${esc(x.nota)}</li>`).join('')}</ul>` : ''}<p>${esc(P.sonido)}</p>`;
  $('fuente').innerHTML = e.pos >= 0 ? `Empieza donde dice: «${esc(e.cita.replace(/[\s.,;:]+$/, ''))}»` : e.fuente ? `<a href="${esc(e.fuente)}">Dónde lo he comprobado</a>` : ''; $('nopasa').hidden = P.comprobando || P.escenas.length < 2;
  if (!$('panel').hidden) pauta(); decir(); tiraAvance();
}
function pauta() {
  const s = $('pauta'), W = s.clientWidth || 370, e = P.escenas[S], T = e.tema, y0 = 86, g = 9, tot = T.reduce((a, n) => a + n.d + .7, 0), X0 = 44, dx = (W - X0 - 8) / tot, nat = [0, 2, 4, 5, 7, 9, 11], son = T.filter(n => n.g != null); let x = X0 + 8, o = '';
  s.setAttribute('viewBox', `0 0 ${W} 132`); s.setAttribute('aria-label', 'Partitura de ' + e.temaNombre);
  const reg = 12 * Math.round((70 - son.reduce((a, n) => a + ML.nota(e, n.g), 0) / son.length) / 12), M = 'font-family="Noto Music" fill="currentColor"';
  for (let i = 0; i < 5; i++) o += `<path d="M0 ${y0 - i * g}H${W}" stroke="currentColor" stroke-opacity=".45"/>`; o += `<text x="4" y="${y0 - 1}" ${M} font-size="36">𝄞</text>`;
  T.forEach((n, i) => { const w = (n.d + .7) * dx, cx = x + Math.min(12, w * .3); x += w; if (n.g == null) return o += `<text x="${cx}" y="${y0 - 6}" text-anchor="middle" ${M} font-size="30">𝄽</text>`;
    const m = ML.nota(e, n.g) + reg, li = (e.escrita.l + ((n.g - 1) % 7 + 7) % 7) % 7, oc = Math.round((m - nat[li]) / 12), ac = m - 12 * oc - nat[li], y = y0 - ((oc - 5) * 7 + li - 2) * g / 2, up = y > y0 - 2 * g, px = up ? cx + 5.4 : cx - 5.4, fy = up ? y - 30 : y + 30;
    for (let l = y0 + g; l <= y + 1; l += g) o += `<path d="M${cx - 11} ${l}h22" stroke="currentColor"/>`; for (let l = y0 - 5 * g; l >= y - 1; l -= g) o += `<path d="M${cx - 11} ${l}h22" stroke="currentColor"/>`;
    o += `<g data-n="${i}" fill="currentColor" stroke="currentColor"><ellipse cx="${cx}" cy="${y}" rx="6" ry="4.3" transform="rotate(-18 ${cx} ${y})" ${n.d >= 2 ? 'fill="none"' : ''} stroke-width="1.6"/>${n.d < 4 ? `<path d="M${px} ${y}V${fy}" stroke-width="1.5"/>` : ''}${n.d < 1 ? `<path d="M${px} ${fy}q2 ${up ? 8 : -8} 8 ${up ? 13 : -13}" fill="none" stroke-width="2"/>` : ''}${[1.5, 3, .75, 6].includes(n.d) ? `<circle cx="${cx + 11}" cy="${y - 3}" r="1.6"/>` : ''}${ac ? `<text x="${cx - 18}" y="${y + 6}" font-size="18" stroke="none">${ac > 0 ? '♯' : '♭'}</text>` : ''}</g>` });
  s.innerHTML = o;
}
setInterval(() => { if (!motor || !sonando) return; notas.sort((a, b) => a.t - b.t); const t = motor.ctx.currentTime - .05; while (notas.length && notas[0].t <= t) { const n = notas.shift(); if (n.t + .6 < t) continue; if (!document.hidden) cielo.nota(n.g, n.d, n.i >= 0); const el = n.i >= 0 && $('pauta').querySelector(`[data-n="${n.i}"]`); if (el) { el.style.color = 'var(--hot)'; setTimeout(() => el.style.color = '', n.d * 1000) } } }, 40);
async function pintarEstante() { const l = await estante.todos(); $('estante').replaceChildren(...l.slice(0, 6).map(x => { const b = document.createElement('button'), s = document.createElement('small'); b.textContent = x.titulo; const c = x.capitulos[guarda.leer('libros', {})[x.id]]; s.textContent = c ? 'Ibas por: ' + c.nombre : x.capitulos.length + ' apartados'; b.append(s); b.onclick = () => { estante.poner({...x, visto: Date.now()}); abrirLibro(x) }; return b })) }
function ideas() { const h = guarda.leer('hechas', []).filter(x => !x.deTexto).slice(0, 4), l = [...h, ...EJEMPLOS]; $('ideas').replaceChildren('Listos para sonar:', ...l.map(x => { const b = document.createElement('button'); b.type = 'button'; b.textContent = `${x.obra.titulo}, ${x.obra.capitulo.replace('Primera parte, c', 'c').replace('C', 'c')}`; b.onclick = () => { turno++; libro = null; cap = null; iniciarAudio(); cargar(x); tocar() }; return b })) }

// ---------- mandos ----------
const alterna = () => sonando ? pausar() : tocar();
$('adj').onclick = () => $('arch').click(); $('arch').onchange = e => { adjuntar(e.target.files[0]); e.target.value = '' };
let dentro; addEventListener('dragover', e => { if ([...e.dataTransfer?.types || []].includes('Files')) { e.preventDefault(); $('soltar').hidden = false; clearTimeout(dentro); dentro = setTimeout(() => $('soltar').hidden = true, 400) } });
addEventListener('drop', e => { const f = e.dataTransfer?.files[0]; $('soltar').hidden = true; if (f) { e.preventDefault(); adjuntar(f) } });
$('busca').oninput = pintarIndice; $('busca').onkeydown = e => { if (e.key === 'Enter') $('caps').querySelector('[data-i]')?.click() }; $('caps').onclick = e => { const b = e.target.closest('[data-i]'); if (b) elegir(+b.dataset.i) };
$('pags').onsubmit = e => { e.preventDefault(); const a = +$('p1').value, b = +$('p2').value, l = libro; if (!(a >= 1 && b >= a && b <= l.paginas.length)) return aviso(`Escribe dos páginas entre 1 y ${l.paginas.length}.`); leerTrozo(l.texto.slice(l.paginas[a - 1], l.paginas[b] ?? l.texto.length), `Páginas ${a} a ${b}`, 'archivo ' + clave(`${l.titulo} ${a} ${b}`), false, null) };
$('quitar').onclick = () => { const l = libro; estante.quitar(l.id).then(pintarEstante); libro = null; ver('portada'); aviso(`He quitado ${l.titulo} de este navegador.`, [['Deshacer', () => { estante.poner(l); abrirLibro(l) }]]) };
$('cancela').onclick = () => { turno++; if (libro) { ver('indice'); pintarIndice() } else ver('portada') };
$('marca').onclick = () => { turno++; callar(); ver('portada') }; $('bcap').onclick = () => { ver('indice'); pintarIndice() };
$('f').onsubmit = e => { e.preventDefault(); $('pide').blur(); buscar($('pide').value) };
$('bdet').onclick = () => panel($('panel').hidden); $('cierra').onclick = () => { panel(false); $('bdet').focus() }; $('leer').onclick = () => oscuro(!document.body.classList.contains('oscuro'));
$('play').onclick = alterna; $('sig').onclick = siguiente; $('ant').onclick = () => ir(S - 1);
for (const id of ['lista', 'tira']) $(id).onclick = e => { const b = e.target.closest('[data-i]'); if (b) ir(+b.dataset.i) };
$('ver').onchange = pintar; $('vm').oninput = $('va').oninput = volumen; $('min').oninput = () => { $('minv').textContent = $('min').value; decir(); tiraAvance() }; $('auto').onchange = () => decir();
$('nopasa').onclick = () => { // el lector tiene el libro delante: su palabra manda
  const [x] = P.escenas.splice(S, 1), p = P, i = S, guardar = () => { if (p.k) guarda.poner('hechas', guarda.leer('hechas', []).map(y => y.k[1] === p.k[1] ? {...p} : y)) }; guardar();
  aviso(`Quitada: ${x.titulo}.`, [['Deshacer', () => { p.escenas.splice(i, 0, x); guardar(); if (P === p) ir(i) }]]); ir(Math.min(S, P.escenas.length - 1)); };
addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('panel').hidden) return panel(false); return oscuro(false) } if (vista !== 'escena' || /INPUT|BUTTON|SUMMARY/.test(e.target.tagName)) return; if (e.key === ' ') { e.preventDefault(); alterna() } if (e.key === 'ArrowRight') siguiente(); if (e.key === 'ArrowLeft') ir(S - 1); if (e.key === 'o') oscuro(!document.body.classList.contains('oscuro')) });
document.addEventListener('visibilitychange', () => { if (document.hidden && sonando) motor?.avanzar(motor.ctx.currentTime + 4) });

const inicio = d => { ver('portada'); if (d?.t) { $('pide').value = d.t; $('sin').open = true } const x = d?.u && [...guarda.leer('hechas', []), ...EJEMPLOS].find(x => x.obra.titulo + x.obra.capitulo === d.u); if (x) cargar(x) };
window.claude?.hot?.snapshot?.(() => ({t: $('pide').value, u: vista === 'escena' ? P.obra.titulo + P.obra.capitulo : ''}));
if (window.claude?.hot?.ready) window.claude.hot.ready(inicio); else inicio(window.claude?.hot?.data);
}
