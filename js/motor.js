// Motor musical de MUSICLAND: convierte una "partitura" (JSON) en sonido con Web Audio.
// No decide nada sobre el libro: toca lo que la partitura dice, escena por escena.
(() => {
const MUESTRAS = {cello:[36,40,44,48,52,56,60,64,68,72],violin:[55,60,64,69,76,81,88,93],contrabass:[31,36,40,44,49],harp:[35,41,45,52,59,65,69,76,83],'guitar-nylon':[38,42,47,52,57,61,66,71,76],'french-horn':[33,39,43,50,57,74],flute:[60,64,69,76,81,88,93],organ:[30,36,42,48,54,60,66,72,78],piano:[28,32,36,40,44,48,52,56,60,64,68,72,76,80,84,88],clarinet:[50,58,62,70,74,82,86],harmonium:[38,42,46,50,54,58,62,67,71],bassoon:[43,48,55,60,64,69],trumpet:[53,57,63,67,74,81]};
// c = centro del registro cómodo; s = sostenido (arco, aire); v = volumen relativo
const INSTRUMENTOS = {
  violonchelo:{m:'cello',c:52,s:1,v:.9}, violin:{m:'violin',c:74,s:1,v:.62}, contrabajo:{m:'contrabass',c:38,s:1,v:1},
  arpa:{m:'harp',c:66,v:.9}, guitarra:{m:'guitar-nylon',c:58,v:.95}, piano:{m:'piano',c:62,v:.85},
  trompa:{m:'french-horn',c:55,s:1,v:.75}, trompeta:{m:'trumpet',c:68,s:1,v:.5}, flauta:{m:'flute',c:77,s:1,v:.6},
  clarinete:{m:'clarinet',c:66,s:1,v:.65}, fagot:{m:'bassoon',c:53,s:1,v:.75}, organo:{m:'organ',c:58,s:1,v:.55},
  armonio:{m:'harmonium',c:58,s:1,v:.55}, coro:{c:62,s:1,v:.5}, campanas:{c:69,v:.4}, sintetizador:{c:56,s:1,v:.4}
};
const ESCALAS = {jonico:[0,2,4,5,7,9,11],dorico:[0,2,3,5,7,9,10],frigio:[0,1,3,5,7,8,10],lidio:[0,2,4,6,7,9,11],mixolidio:[0,2,4,5,7,9,10],eolico:[0,2,3,5,7,8,10],locrio:[0,1,3,5,6,8,10],menor_armonica:[0,2,3,5,7,8,11],frigio_dominante:[0,1,4,5,7,8,10]};
const AMBIENTES = ['viento','lluvia','tormenta','mar','rio','fuego','grillos','pajaros','multitud','tren','reloj','campanas','cascos','lobos','molino','maquinas','pasos'];
const PERCUSION = ['ninguna','latido','timbales','marcha','galope','danza','golpes'];
const TEXTURAS = ['sostenida','arpegio','ostinato','tremolo','coral','pizzicato'];

const azar = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 };
const nota = (e, g) => { const i = g - 1, o = Math.floor(i / 7); return e.tonica + ESCALAS[e.modo][i - o * 7] + 12 * o };
const hz = m => 440 * 2 ** ((m - 69) / 12);

class Motor {
  constructor(ctx, base = 'instrumentos/') {
    this.ctx = ctx; this.base = base; this.buf = {}; this.pedidos = {}; this.pistas = [];
    this.vivo = !(ctx instanceof OfflineAudioContext);
    this.salida = ctx.createGain(); this.salida.gain.value = 1.6;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = .01; comp.release.value = .3;
    const tope = ctx.createGain(); tope.gain.value = .72; this.salida.connect(comp).connect(tope).connect(ctx.destination); this.oido = ctx.createAnalyser(); this.oido.fftSize = 1024; tope.connect(this.oido);
    this.musica = ctx.createGain(); this.fondo = ctx.createGain();
    this.musica.connect(this.salida); this.fondo.connect(this.salida); this.fondo.gain.value = .33;
    const r = azar(7), n = ctx.sampleRate * 3.2, ir = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let l = 0; for (let i = 0; i < n; i++) { const t = i / n; l += (r() * 2 - 1 - l) * (1 - .75 * t); d[i] = l * (1 - t) ** 3.2 } }
    this.sala = ctx.createConvolver(); this.sala.buffer = ir; const w = ctx.createGain(); w.gain.value = .55; this.sala.connect(w).connect(this.musica);
    const N = ctx.sampleRate * 7; this.ruido = ctx.createBuffer(1, N, ctx.sampleRate); const d = this.ruido.getChannelData(0);
    let a = 0, b = 0, c = 0; for (let i = 0; i < N; i++) { const x = r() * 2 - 1; a = .997 * a + x * .03; b = .96 * b + x * .06; c = .6 * c + x * .2; d[i] = (a + b + c) * .8 }
    for (let i = 0; i < 4000; i++) { const k = i / 4000; d[N - 4000 + i] = d[N - 4000 + i] * (1 - k) + d[i] * k } // bucle sin clic
  }
  async cargar(e) {
    const m = [...new Set([e.melodia, e.contracanto, e.armonia, e.bajo].map(i => INSTRUMENTOS[i]?.m).filter(Boolean))];
    await Promise.all(m.map(i => this.pedidos[i] ||= (async () => {
      const r = await fetch(this.base + i + '.json'); if (!r.ok) throw Error('No se pudo cargar ' + i);
      await Promise.all(Object.entries(await r.json()).map(async ([k, b]) => { this.buf[i + '-' + k] = await this.ctx.decodeAudioData(Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer) }));
    })().catch(e => { delete this.pedidos[i]; throw e })));
  }
  // --- voces -------------------------------------------------------------
  tocar(p, inst, m, t, dur, vel, {pan = 0, seco = 0, ataque} = {}) {
    const I = INSTRUMENTOS[inst], c = this.ctx; if (!I) return;
    t = Math.max(t, c.currentTime);
    const g = c.createGain(), P = c.createStereoPanner(); P.pan.value = pan;
    g.connect(P).connect(p.bus); if (!seco) { const s = c.createGain(); s.gain.value = I.s ? .5 : .4; P.connect(s).connect(p.sala) }
    const v = vel * I.v, A = ataque ?? (I.s ? Math.min(.18, dur * .25) : .004), R = I.s ? .45 : .9;
    if (I.m) {
      let k = MUESTRAS[I.m][0]; for (const q of MUESTRAS[I.m]) if (Math.abs(q - m) < Math.abs(k - m)) k = q;
      const b = this.buf[I.m + '-' + k]; if (!b) return;
      const rate = 2 ** ((m - k) / 12), largo = b.duration / rate;
      if (I.s && dur > largo - .5) { // vuelve a pasar el arco en notas más largas que la muestra
        const paso = Math.max(.8, largo - .9); let x = 0;
        while (x < dur) { const d = Math.min(paso + .45, dur - x); if (d < .25 && x) break; this.tocar(p, inst, m, t + x, Math.min(d, largo - .5), vel * (x ? .92 : 1), {pan, seco, ataque: x ? .4 : A}); x += paso }
        return;
      }
      const s = c.createBufferSource(); s.buffer = b; s.playbackRate.value = rate;
      s.connect(g); s.start(t); s.stop(t + dur + R + .05);
    } else if (inst === 'campanas') {
      for (const [f, a, q] of [[.5, .3, 5], [1, 1, 4], [1.19, .5, 2.6], [1.56, .3, 2], [2, .4, 1.8], [2.74, .22, 1.1]]) { const o = c.createOscillator(), h = c.createGain(); o.frequency.value = hz(m) * f; h.gain.setValueAtTime(a * .4, t); h.gain.exponentialRampToValueAtTime(.0004, t + q); o.connect(h).connect(g); o.start(t); o.stop(t + q) }
      g.gain.setValueAtTime(v, t); return;
    } else {
      const coro = inst === 'coro', F = coro ? [[600, 7, 1], [1040, 9, .5], [2300, 10, .18]] : [[Math.min(2400, hz(m) * 4), .8, .7]], mix = c.createGain(); mix.gain.value = coro ? .5 : .22;
      for (const d of [-9, 0, 8]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = d; if (coro) { const l = c.createOscillator(), h = c.createGain(); l.frequency.value = 4.6 + d * .05; h.gain.value = 11; l.connect(h).connect(o.detune); l.start(t); l.stop(t + dur + R) } o.connect(mix); o.start(t); o.stop(t + dur + R) }
      for (const [f, q, a] of F) { const b = c.createBiquadFilter(), h = c.createGain(); b.type = coro ? 'bandpass' : 'lowpass'; b.frequency.value = f; b.Q.value = q; h.gain.value = a; mix.connect(b).connect(h).connect(g) }
    }
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + A);
    g.gain.setValueAtTime(v, t + Math.max(A, dur)); g.gain.exponentialRampToValueAtTime(.0001, t + Math.max(A, dur) + R);
  }
  golpe(bus, t, {f = 60, f2 = f * .7, d = .5, v = .5, ruido = 0, q = 1, tono = 1}) {
    const c = this.ctx; t = Math.max(t, c.currentTime);
    if (tono) { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .005); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(bus); o.start(t); o.stop(t + d) }
    if (ruido) { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.ruido; b.type = 'bandpass'; b.frequency.value = ruido; b.Q.value = q; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + Math.min(d, .4)); s.connect(b).connect(g).connect(bus); s.start(t, Math.random() * 5); s.stop(t + d) }
  }
  // --- composición: cada escena es una pista con su propio pulso -----------
  abrir(e, t0, semilla = 1) {
    const c = this.ctx, p = {e, r: azar(semilla), bus: c.createGain(), amb: c.createGain(), sala: c.createGain(), t: t0 + .15, n: 0, ta: t0, vivos: [], eventos: []};
    for (const g of [p.bus, p.amb, p.sala]) { g.gain.setValueAtTime(.0001, t0); g.gain.linearRampToValueAtTime(1, t0 + 3) }
    p.bus.connect(this.musica); p.sala.connect(this.sala); p.amb.connect(this.fondo);
    this.preparar(p); this.ambientar(p, t0); this.pistas.push(p); return p;
  }
  cerrar(p, t, f = 4) {
    p.fin = t + f; for (const g of [p.bus, p.amb, p.sala]) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(Math.max(.0001, this.vivo ? g.gain.value : 1), t); g.gain.linearRampToValueAtTime(.0001, t + f) }
    if (this.vivo) setTimeout(() => { p.vivos.forEach(o => { try { o.stop() } catch {} }); p.bus.disconnect(); p.amb.disconnect(); p.sala.disconnect(); this.pistas = this.pistas.filter(x => x !== p) }, (f + 1) * 1000);
  }
  preparar(p) {
    const e = p.e, c = e.compas, T = e.tema, notas = [], poner = (beat0, trans, esc, quien, id) => { let b = beat0; T.forEach((x, i) => { const d = x.d * esc; if (x.g != null) notas.push({b, d, g: x.g + trans, quien, i: id ? i : -1}); b += d }); return Math.ceil((b - .001) / c) };
    const k = {completo: 1, fragmentado: 1, lento: 2, agitado: .5}[e.tratamiento] ?? 1;
    // frase: tema, respiro, respuesta en otro instrumento, tránsito sólo de textura
    let bar = 1; const aire = e.tension > 6 ? 1 : 2;
    bar = poner(bar * c, 0, k, 'melodia', 1) + (e.tratamiento === 'fragmentado' ? 2 : 1);
    bar = poner(bar * c, e.tension > 6 ? 1 : (e.luz > 5 ? 2 : -2), k, 'contracanto', 0) + aire;
    if (e.tratamiento === 'fragmentado') { const n = notas.filter((x, i) => i % T.length < Math.ceil(T.length / 2) || x.quien === 'melodia' && x.d >= 2); p.notas = n } else p.notas = notas;
    p.ciclo = Math.max(4, bar);
    // armonía: donde suena el tema, el acorde de la progresión se conserva salvo que choque con la melodía
    p.acordes = Array.from({length: p.ciclo}, (_, i) => {
      const base = e.progresion[i % e.progresion.length], aqui = p.notas.filter(x => x.b >= i * c && x.b < (i + 1) * c && x.d >= .5);
      if (!aqui.length) return base;
      const peso = g => aqui.reduce((s, x) => s + ([0, 2, 4].includes((((x.g - g) % 7) + 7) % 7) ? x.d * (x.b % c === 0 ? 1.6 : 1) : -x.d * .7), 0) + (g === base ? 1.2 : 0);
      return [base, 1, 4, 5, 6, 3, 2, 7].reduce((a, g) => peso(g) > peso(a) + .01 ? g : a);
    });
  }
  registro(e, gs, inst) { const m = gs.reduce((s, g) => s + nota(e, g), 0) / gs.length; return 12 * Math.round((INSTRUMENTOS[inst].c - m) / 12) }
  compas(p) {
    const {e, r} = p, c = e.compas, q = 60 / e.tempo, t0 = p.t, i = p.n % p.ciclo, vuelta = Math.floor(p.n / p.ciclo), f = .28 + e.intensidad * .055, hum = () => (r() - .5) * .018;
    const g = p.acordes[i], ac = [0, 2, 4].map(x => nota(e, g + x));
    if (e.tension >= 8) ac.push(nota(e, g + 1)); else if (e.tension >= 5) ac.push(nota(e, g + 6)); else if (e.tension <= 2 && e.luz < 4) ac.splice(1, 1);
    // armonía
    const A = e.armonia, IA = INSTRUMENTOS[A], centro = IA.c + (IA.c > 68 ? -7 : 0), voz = ac.map(m => m + 12 * Math.round((centro - m) / 12)).sort((a, b) => a - b), L = c * q, tx = e.textura;
    const ent = p.n === 0 ? .7 : 1;
    if (tx === 'sostenida' || tx === 'coral') {
      const cortes = tx === 'coral' && c >= 4 ? [0, c / 2] : [0];
      cortes.forEach((b, z) => voz.forEach((m, j) => { this.tocar(p, A, m, t0 + b * q + hum(), L / cortes.length + .15, f * .42 * ent, {pan: (j - 1) * .35}); if (IA.s && e.intensidad > 6) this.tocar(p, A, m + 12 > 90 ? m : m + 12, t0 + b * q + .02, L / cortes.length, f * .16, {pan: (1 - j) * .4}) }));
    } else if (tx === 'tremolo') {
      const n = Math.round(c * (e.tempo > 100 ? 2 : 4)); for (let k = 0; k < n; k++) voz.forEach((m, j) => this.tocar(p, A, m, t0 + k * L / n + hum() * .5, L / n * .8, f * (.26 + .16 * k / n) * ent, {pan: (j - 1) * .35, ataque: .012}));
    } else {
      const div = tx === 'pizzicato' ? 1 : 2, n = Math.round(c * div), orden = tx === 'arpegio' ? [...voz, voz[0] + 12, ...voz.slice(1).reverse()] : [voz[0], voz.at(-1), voz[0], voz[1] ?? voz[0]];
      for (let k = 0; k < n; k++) { if (tx === 'pizzicato' && k === 0 && r() < .5) continue; const m = orden[k % orden.length]; this.tocar(p, A, m, t0 + k * q / div + hum(), IA.s ? q / div * (tx === 'arpegio' ? 1.1 : .55) : q * 1.6, f * (k % div || k === 0 ? .5 : .42) * (k === 0 ? 1.25 : 1) * ent, {pan: Math.sin(k) * .3, ataque: IA.s ? .02 : undefined}) }
    }
    // bajo
    const B = e.bajo; if (B) { let m = nota(e, g); m += 12 * Math.round((INSTRUMENTOS[B].c - 4 - m) / 12); const s = INSTRUMENTOS[B].s; if (e.intensidad > 6 && c >= 3) { const n = c % 3 === 0 ? c / 3 : c / 2; for (let k = 0; k < n; k++) this.tocar(p, B, m, t0 + k * L / n, L / n * .9, f * .75) } else this.tocar(p, B, m, t0 + hum(), s ? L : q * 2, f * .62) }
    // melodía (el tema del personaje) y su respuesta
    for (const x of p.notas) if (x.b >= i * c && x.b < (i + 1) * c) {
      const quien = x.quien === 'melodia' || !e.contracanto ? e.melodia : e.contracanto, reg = this.registro(e, e.tema.filter(y => y.g != null).map(y => y.g), quien) + (vuelta % 3 === 2 && x.quien === 'melodia' && INSTRUMENTOS[quien].c < 70 ? 12 : 0);
      const t = t0 + (x.b - i * c) * q + hum(), arco = 1 + .18 * Math.sin(Math.PI * (x.b % (c * 2)) / (c * 2)), d = x.d * q;
      this.tocar(p, quien, nota(e, x.g) + reg, t, INSTRUMENTOS[quien].s ? d * .98 : Math.max(d, 1.2), f * .95 * arco * (x.quien === 'melodia' ? 1 : .7), {pan: x.quien === 'melodia' ? -.08 : .28});
      p.eventos.push({t, d, i: x.i, g: x.g});
    }
    // percusión
    const G = (b, o) => this.golpe(p.bus, t0 + b * q, {...o, v: (o.v ?? .5) * (.35 + e.intensidad * .065)}), P = e.percusion;
    if (P === 'latido') for (let b = 0; b < c; b += 2) { G(b, {f: 58, d: .28, v: .7}); G(b + .33, {f: 50, d: .25, v: .45}) }
    if (P === 'timbales') { const m = hz(nota(e, 1) % 12 + 36); G(0, {f: m, f2: m * .96, d: 1.4, v: .7, ruido: 180}); if (e.tension > 5) for (let k = 0; k < 6; k++) G(c - 1 + k / 6, {f: m, f2: m * .97, d: .5, v: .15 + k * .06}) }
    if (P === 'marcha') for (let b = 0; b < c; b += 1) { G(b, {f: 80, d: .22, v: b % 2 ? .25 : .5}); G(b + .5, {tono: 0, ruido: 1900, d: .12, v: .3}); if (b % 2) for (const z of [.0, .25]) G(b + z, {tono: 0, ruido: 2100, d: .1, v: .34}) }
    if (P === 'galope') for (let b = 0; b < c; b++) for (const [z, v] of [[0, .6], [.33, .3], [.66, .42]]) G(b + z, {f: 95, f2: 60, d: .13, v, ruido: 420})
    if (P === 'danza') for (let b = 0; b < c; b += .5) G(b, {tono: b % c === 0 ? 1 : 0, f: 95, d: .2, ruido: b % 1 ? 3600 : 2400, q: 3, v: b % 1 ? .16 : .32});
    if (P === 'golpes' && i % 2 === 0) G(0, {f: 48, f2: 34, d: 2, v: .85, ruido: 110});
    p.t += L; p.n++;
  }
  // --- ambiente: el lugar donde ocurre la escena ---------------------------
  ambientar(p, t0) {
    const c = this.ctx, capa = (tipo, f, q, v, lfo = 0, prof = 0, rate = 1) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.ruido; s.loop = true; s.playbackRate.value = rate; b.type = tipo; b.frequency.value = f; b.Q.value = q; g.gain.value = v; if (lfo) { const o = c.createOscillator(), h = c.createGain(), k = c.createGain(); o.frequency.value = lfo; h.gain.value = v * prof; k.gain.value = f * prof * .4; o.connect(h).connect(g.gain); o.connect(k).connect(b.frequency); o.start(t0); p.vivos.push(o) } s.connect(b).connect(g).connect(p.amb); s.start(t0, p.r() * 5); p.vivos.push(s) };
    for (const {tipo, nivel} of p.e.ambiente) { const v = nivel / 10;
      if (tipo === 'viento') { capa('bandpass', 420, 1.6, v * 1.1, .09, .6); capa('bandpass', 900, 5, v * .5, .057, .8) }
      if (tipo === 'lluvia' || tipo === 'tormenta') { capa('highpass', 1800, .5, v * 1.3); capa('bandpass', 600, .6, v * .3, .11, .3) }
      if (tipo === 'mar') { capa('lowpass', 700, .4, v * .9, .1, .75); capa('highpass', 2200, .4, v * .35, .1, .9) }
      if (tipo === 'rio') { capa('bandpass', 1100, .8, v * .7, .7, .2); capa('bandpass', 420, 2, v * .5, 1.3, .3) }
      if (tipo === 'fuego') capa('lowpass', 260, .5, v * .7, .4, .3);
      if (tipo === 'multitud') { capa('bandpass', 480, 1.6, v * .8, .5, .35); capa('bandpass', 1150, 2.5, v * .4, .83, .5) }
      if (tipo === 'tren' || tipo === 'maquinas') capa('lowpass', 170, .8, v * .6, .3, .15);
    }
  }
  sucesos(p, a, b) { // sonidos sueltos: truenos, lobos, pasos...
    const r = p.r, c = this.ctx, cada = (seg, fn) => { if (r() < (b - a) / seg) fn(a + r() * (b - a)) }, fijo = (per, fn) => { for (let k = Math.ceil(a / per); k * per < b; k++) fn(k * per, k) };
    const silbo = (t, pts, d, v, tipo = 'sine') => { const o = c.createOscillator(), g = c.createGain(), P = c.createStereoPanner(); P.pan.value = r() * 1.6 - .8; o.type = tipo; o.frequency.setValueAtTime(pts[0], t); pts.slice(1).forEach((f, i) => o.frequency.linearRampToValueAtTime(f, t + d * (i + 1) / (pts.length - 1))); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + d * .25); g.gain.linearRampToValueAtTime(.0001, t + d); o.connect(g).connect(P).connect(p.amb); const s = c.createGain(); s.gain.value = .8; P.connect(s).connect(p.sala); o.start(t); o.stop(t + d + .02) };
    for (const {tipo, nivel} of p.e.ambiente) { const v = nivel / 10, G = (t, o) => this.golpe(p.amb, t, {...o, v: o.v * v});
      if (tipo === 'tormenta') cada(14, t => { G(t, {f: 46, f2: 26, d: 4, v: 1, ruido: 90}); for (let i = 1; i < 6; i++) G(t + i * .35 * r(), {tono: 0, ruido: 140, d: 1.5, v: .9}) });
      if (tipo === 'fuego') cada(.25, t => G(t, {tono: 0, ruido: 1500 + r() * 3000, d: .05, v: .5 * r(), q: 2}));
      if (tipo === 'grillos') cada(1.3, t => { const f = 4100 + r() * 500; for (let i = 0; i < 4; i++) silbo(t + i * .055, [f, f], .04, v * .07) });
      if (tipo === 'pajaros') cada(2.2, t => { const f = 2300 + r() * 1800; for (let i = 0; i < 2 + r() * 4; i++) silbo(t + i * .13, [f, f * (1.1 + r() * .3), f * .95], .1, v * .08) });
      if (tipo === 'lobos') cada(11, t => { const f = 330 + r() * 110; silbo(t, [f * .7, f, f * 1.04, f, f * .72], 3 + r(), v * .16, 'triangle') });
      if (tipo === 'campanas') cada(9, t => this.tocar({bus: p.amb, sala: p.sala}, 'campanas', 57, t, 3, v * .9));
      if (tipo === 'reloj') fijo(1, (t, k) => G(t, {tono: 0, ruido: k % 2 ? 2100 : 2700, d: .04, v: .7, q: 5}));
      if (tipo === 'pasos') fijo(.62, (t, k) => k % 14 < 9 && G(t, {f: 90, d: .09, v: .3, ruido: 700}));
      if (tipo === 'cascos') fijo(.36, (t, k) => k % 4 !== 3 && G(t, {f: 150, f2: 90, d: .07, v: .35, ruido: 900, q: 2}));
      if (tipo === 'tren') fijo(1.1, t => { for (const z of [0, .16]) G(t + z, {f: 75, d: .12, v: .6, ruido: 500}) });
      if (tipo === 'maquinas') fijo(.8, (t, k) => G(t, {f: k % 2 ? 110 : 85, d: .15, v: .4, ruido: 1300, q: 4}));
      if (tipo === 'molino') { fijo(2.4, t => G(t, {tono: 0, ruido: 260, d: .4, v: 1.1, q: 1.2})); cada(4, t => silbo(t, [210, 260, 225], .5, v * .05, 'sawtooth')) }
    }
  }
  avanzar(hasta) { for (const p of this.pistas) { const h = p.fin ? Math.min(hasta, p.fin) : hasta; while (p.t < h) this.compas(p); if (p.ta < h) { this.sucesos(p, p.ta, h); p.ta = h } } }
}

// --- validación: nada de lo que escriba la IA llega al motor sin pasar por aquí
const limpio = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[\s-]+/g, '_');
const uno = (x, l, d) => { const k = limpio(x); return l.includes(k) ? k : d };
const num = (x, a, b, d) => Number.isFinite(+x) && x !== null && x !== '' ? Math.min(b, Math.max(a, +x)) : d;
const LETRAS = {do: 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11, c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11};
function tonica(s) { const m = limpio(s).replace(/_/g, '').match(/^(sol|do|re|mi|fa|la|si|[a-g])(#|sostenido|bemol|b|♭|♯)?/); if (!m) return {n: 2, a: 0, l: 1}; const n = LETRAS[m[1]], a = !m[2] ? 0 : /^(#|s|♯)/.test(m[2]) ? 1 : -1; return {n: n + a, a, l: [0, 2, 4, 5, 7, 9, 11].indexOf(n)} }
function tema(t) {
  const x = (Array.isArray(t) ? t : []).slice(0, 16).map(n => ({g: n?.g === null || n?.g === undefined || n?.g === 0 ? null : Math.round(num(n.g, -6, 15, 1)), d: Math.round(num(n?.d, .25, 6, 1) * 4) / 4}));
  return x.filter(n => n.g != null).length >= 3 ? x : null;
}
function validar(j) {
  const I = Object.keys(INSTRUMENTOS), txt = (s, n) => String(s ?? '').slice(0, n);
  const temas = (j.temas || []).map(t => ({id: txt(t.id, 40), nombre: txt(t.nombre, 80), idea: txt(t.idea, 300), notas: tema(t.notas)})).filter(t => t.notas).slice(0, 5);
  if (!temas.length) throw Error('La partitura llegó sin melodías utilizables.');
  const escenas = (j.escenas || []).slice(0, 8).map(e => {
    const T = temas.find(t => limpio(t.id) === limpio(e.tema)) || temas[0], k = tonica(e.tonica), m = e.musica || e, prog = (Array.isArray(m.progresion) ? m.progresion : []).map(x => Math.round(num(x, 1, 7, 1))).slice(0, 8);
    return {titulo: txt(e.titulo, 90), hecho: txt(e.hecho, 500), cita: txt(e.cita, 240), porque: txt(e.porque, 500), lugar: txt(e.lugar, 90), peso: num(e.peso, 1, 10, 3), tono: num(e.tono, 0, 360, 200), temaNombre: T.nombre, temaIdea: T.idea, tema: T.notas,
      tonica: 48 + k.n, escrita: k, modo: uno(e.modo, Object.keys(ESCALAS), 'eolico'), tempo: num(e.tempo, 40, 168, 72), compas: Math.round(num(e.compas, 2, 7, 4)), tension: num(e.tension, 0, 10, 4), intensidad: num(e.intensidad, 1, 10, 4), luz: num(e.luz, 0, 10, 4),
      progresion: prog.length >= 2 ? prog : [1, 6, 4, 5], textura: uno(e.textura, TEXTURAS, 'sostenida'), tratamiento: uno(e.tratamiento, ['completo', 'fragmentado', 'lento', 'agitado'], 'completo'),
      melodia: uno(e.melodia, I, 'violonchelo'), contracanto: uno(e.contracanto, I, null), armonia: uno(e.armonia, I, 'violin'), bajo: uno(e.bajo, I, null), percusion: uno(e.percusion, PERCUSION, 'ninguna'),
      ambiente: (Array.isArray(e.ambiente) ? e.ambiente : []).map(a => ({tipo: uno(a?.tipo, AMBIENTES, ''), nivel: num(a?.nivel, 0, 10, 4)})).filter(a => a.tipo).slice(0, 3)};
  }).filter(e => e.hecho);
  if (!escenas.length) throw Error('La partitura llegó sin escenas.');
  const o = j.obra || {};
  return {obra: {titulo: txt(o.titulo, 160), autor: txt(o.autor, 120), capitulo: txt(o.capitulo, 160), epoca: txt(o.epoca, 160)}, sonido: txt(j.sonido, 500), temas, escenas};
}
window.ML = {Motor, validar, nota, ESCALAS, INSTRUMENTOS, AMBIENTES, PERCUSION, TEXTURAS, limpio};
})();
