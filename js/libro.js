// Lee un EPUB o un PDF dentro del navegador y lo reparte en capítulos. El archivo no se sube a ningún sitio.
(() => {
const cargarJS = src => new Promise((ok, no) => { if (document.querySelector(`script[src="${src}"]`)?.dataset.ok) return ok(); const s = document.createElement('script'); s.src = src; s.onload = () => { s.dataset.ok = 1; ok() }; s.onerror = () => no(Error('No se pudo abrir el lector de archivos.')); document.head.append(s) });
const PALABRAS = 'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte'.split(' '), ORD = ' primero segundo tercero cuarto quinto sexto septimo octavo noveno decimo'.split(' '), EN = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
const plano = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function romano(s) { const V = {i: 1, v: 5, x: 10, l: 50, c: 100}; if (!/^(?=[ivxlc])(c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/.test(s)) return null; return [...s].reduce((a, c, i) => a + (V[s[i + 1]] > V[c] ? -V[c] : V[c]), 0) }
function cifra(w) { if (!w) return null; w = plano(w).replace(/[^a-z0-9]/g, ''); if (/^\d{1,3}$/.test(w)) return +w; for (const L of [PALABRAS, ORD, EN]) { const i = L.indexOf(w); if (i > 0) return i } return romano(w) }
// número de capítulo de un rótulo: "Capítulo 5", "V. La cueva", "5", "Chapter Five"
function numero(s) { const p = plano(s).trim(), m = p.match(/^(?:.*?\b)?(?:capitulo|chapter|cap\.?)\s+([a-z0-9]+)/); if (m) return cifra(m[1]); const q = p.match(/^([0-9]{1,3}|[ivxlc]+)\s*(?:[.:)\-–—]|$)/); return q ? cifra(q[1]) : null }
const TIT = /^\s*(?:cap[ií]tulo|chapter|cap\.)\s+([\wáéíóú]+)\b.{0,90}$/i;

// Sin índice: busca rótulos de capítulo o una serie 1, 2, 3… sola en su línea
function porRotulos(t) {
  const L = []; let o = 0; for (const l of t.split('\n')) { L.push({o, l: l.trim()}); o += l.length + 1 }
  const cortar = c => c.map((x, i) => ({...x, fin: c[i + 1]?.ini ?? t.length}));
  let c = L.filter(x => TIT.test(x.l) && cifra(x.l.match(TIT)[1]) != null).map(x => ({nombre: x.l.replace(/[\s.·…]+\d*$/, m => /^\s\d+$/.test(m) ? m : ''), n: cifra(x.l.match(TIT)[1]), ini: x.o}));
  c = cortar(c); c = c.filter((x, i) => x.fin - x.ini > 500 || !c.some((y, j) => j !== i && y.n === x.n && y.fin - y.ini > x.fin - x.ini)); // fuera las líneas del índice
  if (c.length >= 2) return cortar(c);
  const solos = L.map(x => ({ini: x.o, n: /^[0-9]{1,3}\.?$|^[IVXLC]+\.?$/.test(x.l) ? cifra(x.l) : null})).filter(x => x.n);
  let mejor = []; for (const s of solos.filter(x => x.n === 1)) { const serie = [s]; for (const x of solos) if (x.ini > serie.at(-1).ini + 1500 && x.n === serie.length + 1) serie.push(x); if (serie.length > mejor.length) mejor = serie }
  return mejor.length >= 3 ? cortar(mejor.map(x => ({...x, nombre: 'Capítulo ' + x.n}))) : [];
}

const BLOQUE = /^(p|div|h[1-6]|li|section|article|blockquote|tr|br|hr|dt|dd|pre|figcaption|header|footer|aside)$/;
async function epub(buf) {
  await cargarJS('lib/jszip.min.js'); let z; try { z = await JSZip.loadAsync(buf) } catch { throw Error('Este archivo no se deja abrir como EPUB. Puede estar dañado.') }
  const lee = async p => { const f = z.file(p) || z.file(decodeURIComponent(p)); return f ? f.async('string') : null }, xml = s => new DOMParser().parseFromString(s, 'application/xml'), tags = (d, n) => [...d.getElementsByTagNameNS('*', n)];
  const une = (base, h) => { const r = []; for (const x of (base.replace(/[^/]*$/, '') + h).split('/')) x === '..' ? r.pop() : x !== '.' && x && r.push(x); return r.join('/') };
  const cont = await lee('META-INF/container.xml'), opf = cont && tags(xml(cont), 'rootfile')[0]?.getAttribute('full-path'); if (!opf) throw Error('Al EPUB le falta su índice interno, así que no puedo leerlo.');
  const D = xml(await lee(opf) || ''), it = Object.fromEntries(tags(D, 'item').map(i => [i.getAttribute('id'), {h: une(opf, decodeURIComponent(i.getAttribute('href') || '')), p: i.getAttribute('properties') || '', m: i.getAttribute('media-type')}]));
  const enc = await lee('META-INF/encryption.xml'), cifrado = new Set(enc ? tags(xml(enc), 'CipherReference').map(x => decodeURIComponent(x.getAttribute('URI'))) : []);
  let t = ''; const pos = {}; let protegido = 0;
  for (const r of tags(D, 'itemref')) { const i = it[r.getAttribute('idref')]; if (!i) continue; if (cifrado.has(i.h)) { protegido++; continue } const s = await lee(i.h); if (!s) continue;
    let d = new DOMParser().parseFromString(s, 'application/xhtml+xml'); if (d.getElementsByTagName('parsererror').length) d = new DOMParser().parseFromString(s, 'text/html');
    pos[i.h] = t.length; const b = tags(d, 'body')[0]; if (!b) continue;
    (function anda(n) { if (n.nodeType === 3) { const x = n.nodeValue.replace(/\s+/g, ' '); if (x !== ' ' || !/\s$/.test(t)) t += x; return } if (n.nodeType !== 1) return; const g = n.localName.toLowerCase(); if (/^(script|style|svg|math|rt)$/.test(g)) return; const bl = BLOQUE.test(g); if (bl && !t.endsWith('\n')) t += '\n'; const id = n.getAttribute('id') || n.getAttribute('name'); if (id) pos[i.h + '#' + id] = t.length; n.childNodes.forEach(anda); if (bl && !t.endsWith('\n')) t += '\n' })(b);
    t += '\n' }
  if (t.trim().length < 400) throw Error(protegido ? 'Este EPUB tiene protección anticopia (DRM) y el navegador no puede leerlo. Sigue valiendo escribir título y capítulo.' : 'No he encontrado texto dentro de este EPUB.');
  let e = []; const nav = Object.values(it).find(i => /\bnav\b/.test(i.p)), ncx = Object.values(it).find(i => i.m === 'application/x-dtbncx+xml');
  if (nav) { const d = xml(await lee(nav.h) || ''), N = tags(d, 'nav'), n = N.find(x => /toc/.test(x.getAttribute('epub:type') || x.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || '')) || N[0];
    if (n) for (const a of tags(n, 'a')) { let k = 0; for (let q = a.parentNode; q && q !== n; q = q.parentNode) if (q.localName === 'ol') k++; e.push([a.textContent, une(nav.h, decodeURIComponent(a.getAttribute('href') || '')), k]) } }
  if (!e.length && ncx) for (const p of tags(xml(await lee(ncx.h) || ''), 'navPoint')) { let k = 0; for (let q = p; q; q = q.parentNode) if (q.localName === 'navPoint') k++; e.push([tags(p, 'text')[0]?.textContent || '', une(ncx.h, decodeURIComponent(tags(p, 'content')[0]?.getAttribute('src') || '')), k]) }
  let c = e.map(([nombre, h, nivel]) => ({nombre: nombre.replace(/\s+/g, ' ').trim(), nivel, ini: pos[h] ?? pos[h.split('#')[0]]})).filter(x => x.nombre && x.ini != null);
  c = c.map((x, i) => ({...x, n: numero(x.nombre), fin: c.slice(i + 1).find(y => y.ini > x.ini && y.nivel <= x.nivel)?.ini ?? t.length})).filter(x => x.fin - x.ini > 150);
  if (c.filter(x => x.n).length < 2) { const r = porRotulos(t); if (r.length > c.length || (r.length >= 3 && !c.some(x => x.n))) c = r }
  const meta = n => tags(D, n)[0]?.textContent.trim() || '';
  return {titulo: meta('title'), autor: tags(D, 'creator').map(x => x.textContent.trim()).join(', '), texto: t, capitulos: c};
}

async function pdf(buf, progreso) {
  await cargarJS('lib/pdf.min.js'); pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
  let d; try { d = await pdfjsLib.getDocument({data: buf, isEvalSupported: false}).promise } catch (e) { throw Error(e?.name === 'PasswordException' ? 'Este PDF pide contraseña, así que no puedo leerlo.' : 'Este archivo no se deja abrir como PDF. Puede estar dañado.') }
  const pag = [];
  for (let i = 1; i <= d.numPages; i++) { const p = await d.getPage(i), c = await p.getTextContent(); let s = ''; for (const x of c.items) s += x.str + (x.hasEOL ? '\n' : ''); pag.push(s.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean)); p.cleanup(); if (i % 10 === 0) progreso?.(i, d.numPages) }
  // cabeceras, pies y números de página
  const firma = l => plano(l).replace(/\d+/g, '#'), vez = {}, des = {}; pag.forEach((L, i) => { new Set([L[0], L[1], L.at(-1), L.at(-2)].filter(Boolean).map(firma)).forEach(f => vez[f] = (vez[f] || 0) + 1); new Set([L[0], L[1], L.at(-1), L.at(-2)]).forEach(l => { if (/^\d{1,4}$/.test(l || '')) des[l - i] = (des[l - i] || 0) + 1 }) });
  const salto = Object.entries(des).sort((a, b) => b[1] - a[1])[0], ps = [];
  let t = ''; pag.forEach((L, i) => { ps.push(t.length); const u = L.length; const M = L.filter((l, j) => { const borde = j < 2 || j >= u - 2; if (!borde) return true; if (salto?.[1] > 2 && /^\d{1,4}$/.test(l) && l - i === +salto[0]) return false; return !(pag.length > 7 && firma(l) !== '#' && !TIT.test(l) && vez[firma(l)] > pag.length * .25) }); t += M.join('\n') + '\n' });
  if (t.replace(/\s/g, '').length < 60 * Math.min(pag.length, 10)) throw Error('Este PDF parece escaneado: son imágenes, sin texto que leer. Prueba con el EPUB o escribe título y capítulo.');
  let c = []; const out = await d.getOutline().catch(() => null);
  if (out) { const anda = async (l, k) => { for (const o of l) { try { const x = typeof o.dest === 'string' ? await d.getDestination(o.dest) : o.dest; if (x) { const q = typeof x[0] === 'object' ? await d.getPageIndex(x[0]) : x[0]; let ini = ps[q]; const j = t.slice(ini, ps[q + 1] ?? t.length).indexOf(o.title.trim()); if (j > 0) ini += j; c.push({nombre: o.title.replace(/\s+/g, ' ').trim(), nivel: k, ini}) } } catch {} await anda(o.items || [], k + 1) } }; await anda(out, 1);
    c = c.map((x, i) => ({...x, n: numero(x.nombre), fin: c.slice(i + 1).find(y => y.ini > x.ini && y.nivel <= x.nivel)?.ini ?? t.length})).filter(x => x.nombre && x.fin - x.ini > 150) }
  if (c.filter(x => x.n).length < 2) { const r = porRotulos(t); if (r.length > c.length || (r.length >= 3 && !c.some(x => x.n))) c = r }
  const m = (await d.getMetadata().catch(() => null))?.info || {}, malo = /^(microsoft word|untitled|sin t[ií]tulo|documento?\d*)|\.(docx?|indd|qxd|pdf)$/i;
  return {titulo: m.Title && !malo.test(m.Title) ? m.Title.trim() : '', autor: /^(anonymous|unknown|user|usuario|admin)$/i.test(m.Author || '') ? '' : (m.Author || '').trim(), texto: t, capitulos: c, paginas: ps};
}

async function abrir(f, progreso) {
  const buf = await f.arrayBuffer(), b = new Uint8Array(buf, 0, Math.min(1024, buf.byteLength)), cab = String.fromCharCode(...b); let l;
  if (cab.includes('%PDF-')) l = await pdf(buf, progreso); else if (cab.startsWith('PK')) l = await epub(buf); else throw Error('Ese archivo no es un EPUB ni un PDF. Los de Kindle (AZW, MOBI) no se pueden leer aquí.');
  l.titulo ||= f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  l.capitulos.forEach(c => { if (/^[\divxlc]+\.?$/i.test(c.nombre) && c.n) c.nombre = 'Capítulo ' + c.n });
  return l;
}

// Localiza una cita ignorando espacios, guiones de corte, tildes y puntuación. Devuelve su posición en el texto, o -1.
function indice(t) { let s = ''; const m = []; for (let i = 0; i < t.length; i++) { const c = plano(t[i]).replace(/[^a-z0-9]/g, ''); if (c) { for (const x of c) { s += x; m.push(i) } } } return {s, m} }
function situar(ix, cita, desde = 0) { const q = indice(cita).s; if (q.length < 12) return -1; let j = ix.s.indexOf(q, desde); if (j < 0) j = ix.s.indexOf(q); return j < 0 ? -1 : ix.m[j] }
window.LIBRO = {abrir, indice, situar, numero};
})();
