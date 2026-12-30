// El espectáculo: un paisaje que respira con la música. La melodía se dibuja sola en el cielo.
(() => {
const mezcla = (a, b, k) => a + (b - a) * k, giro = (a, b, k) => a + ((((b - a) % 360) + 540) % 360 - 180) * k;
class Escenario {
  constructor(cv) {
    this.cv = cv; this.x = cv.getContext('2d', {alpha: false}); this.quieto = matchMedia('(prefers-reduced-motion:reduce)').matches;
    this.v = {h: 250, luz: 3, tension: 2, fuerza: 2, ox: .5, oy: .4, or: .15, tierra: 0, brillo: 1}; this.m = {...this.v}; this.modo = 'portada'; this.oscuro = 0; this.osc = 0;
    this.nivel = 0; this.grave = 0; this.t = 0; this.luces = []; this.ondas = []; this.polvo = Array.from({length: 90}, (_, i) => ({x: Math.random(), y: Math.random(), z: .3 + Math.random() * .7, f: Math.random() * 6.3})); this.amb = {}; this.trabaja = false;
    this.ro = new ResizeObserver(() => this.medir()); this.ro.observe(cv); this.medir(); let u = 0;
    const paso = t => { const dt = Math.min(.05, (t - u) / 1000); if (!document.hidden && (!this.quieto || t - u > 400) && t - u > 14) { this.pintar(dt); u = t } requestAnimationFrame(paso) }; requestAnimationFrame(paso);
  }
  medir() { const d = Math.min(1.5, devicePixelRatio || 1); this.W = this.cv.clientWidth || 800; this.H = this.cv.clientHeight || 600; this.cv.width = this.W * d; this.cv.height = this.H * d; this.d = d; this.colocar() }
  poner(modo, e) { this.modo = modo; if (e) { Object.assign(this.m, {h: e.tono, luz: e.luz, tension: e.tension, fuerza: e.intensidad}); this.amb = Object.fromEntries(e.ambiente.map(a => [a.tipo, a.nivel / 10])); const g = e.tema.filter(n => n.g != null).map(n => n.g); this.gm = [Math.min(...g) - 1, Math.max(...g) + 1] } else { this.amb = {}; this.luces = []; this.ondas = []; Object.assign(this.m, {luz: 3, tension: 2, fuerza: 2}) } this.colocar() }
  colocar() { const alto = this.H > this.W * 1.05, k = this.modo; Object.assign(this.m, k === 'escena' ? {ox: alto ? .7 : .74, oy: alto ? .27 : .36, or: alto ? .13 : .15, tierra: 1} : k === 'componiendo' ? {ox: .5, oy: alto ? .34 : .36, or: .15, tierra: 0} : k === 'indice' ? {ox: alto ? .86 : .88, oy: alto ? .1 : .2, or: alto ? .07 : .1, tierra: .35} : {ox: alto ? .5 : .72, oy: alto ? .24 : .42, or: alto ? .15 : .24, tierra: .5}) }
  oir(an) { if (!an) { this.nivel *= .92; this.grave *= .92; return } this.b ||= new Float32Array(an.fftSize); this.q ||= new Uint8Array(an.frequencyBinCount); an.getFloatTimeDomainData(this.b); an.getByteFrequencyData(this.q); let s = 0; for (const v of this.b) s += v * v; const n = Math.min(1, Math.sqrt(s / this.b.length) * 5.5); this.nivel = mezcla(this.nivel, n, n > this.nivel ? .35 : .06); const g = (this.q[1] + this.q[2] + this.q[3]) / 765; this.grave = mezcla(this.grave, g, .2) }
  nota(g, d, principal) { const [a, b] = this.gm || [0, 9]; this.luces.push({x: this.W * (this.W > 700 ? .62 : .8), y: this.H * mezcla(.62, .16, (g - a) / (b - a || 1)), r: 3 + Math.min(4, d * 2.4), n: 0, p: principal}); if (this.luces.length > 60) this.luces.shift(); if (principal) this.ondas.push(0); if (this.ondas.length > 6) this.ondas.shift() }
  pintar(dt) {
    const {x, v, m, W, H} = this, k = Math.min(1, dt * 1.1); this.t += dt * (this.quieto ? 0 : 1); const t = this.t;
    for (const c in v) v[c] = c === 'h' ? giro(v.h, m.h, k) : mezcla(v[c], m[c], k); this.osc = mezcla(this.osc, this.oscuro, Math.min(1, dt * 2)); this.oir(this.an);
    const o = 1 - this.osc * .72, L = v.luz / 10, h = v.h, col = (l, c, dh = 0, a = 1) => `oklch(${(l * o).toFixed(3)} ${(c * (1 - this.osc * .45)).toFixed(3)} ${(((h + dh) % 360) + 360) % 360} / ${a})`;
    x.setTransform(this.d, 0, 0, this.d, 0, 0);
    let g = x.createLinearGradient(0, 0, 0, H * .9); g.addColorStop(0, col(.14 + L * .1, .05)); g.addColorStop(.55, col(.22 + L * .16, .085, 14)); g.addColorStop(1, col(.34 + L * .24, .12, 34)); x.fillStyle = g; x.fillRect(0, 0, W, H);
    if (v.luz < 6) { x.fillStyle = col(.95, .03); for (const p of this.polvo) { x.globalAlpha = (1 - L * 1.5) * p.z * (.35 + .3 * Math.sin(t * p.z + p.f)) * (1 - this.osc * .5); if (x.globalAlpha > .02) x.fillRect(p.x * W, p.y * H * .55, p.z * 1.9, p.z * 1.9) } x.globalAlpha = 1 }
    // astro
    const R = Math.min(W, H * 1.3) * v.or, r = R * (1 + this.nivel * .22 + (this.trabaja ? .09 * Math.sin(t * 2.2) : .02 * Math.sin(t * .8))), ox = W * v.ox, oy = H * v.oy;
    g = x.createRadialGradient(ox, oy, r * .6, ox, oy, r * (3 + this.nivel * 1.6)); g.addColorStop(0, col(.75, .13, 42, .42 + this.nivel * .3)); g.addColorStop(1, col(.5, .12, 30, 0)); x.fillStyle = g; x.fillRect(0, 0, W, H);
    this.ondas = this.ondas.map(a => a + dt * .42).filter(a => a < 1); x.lineWidth = 1.5; for (const a of this.ondas) { x.strokeStyle = col(.9, .1, 48, (1 - a) * .5); x.beginPath(); x.arc(ox, oy, r * (1 + a * 1.9), 0, 7); x.stroke() }
    if (this.trabaja) for (let i = 0; i < 3; i++) { x.strokeStyle = col(.92, .1, 48, .75 - i * .2); x.lineWidth = 2; x.beginPath(); const s = t * (1 + i * .35) + i * 2; x.arc(ox, oy, r * (1.22 + i * .17), s, s + 1.1 + Math.sin(t + i) * .6); x.stroke() }
    g = x.createRadialGradient(ox - r * .35, oy - r * .4, r * .05, ox, oy, r); g.addColorStop(0, col(.93, .07, 56)); g.addColorStop(1, col(.68 + L * .1, .15, 40)); x.fillStyle = g; x.beginPath(); x.arc(ox, oy, r, 0, 7); x.fill();
    // la melodía, como una constelación que se aleja
    const vel = W * .035; for (const l of this.luces) { l.x -= vel * dt * (1 + v.fuerza * .08); l.n += dt } this.luces = this.luces.filter(l => l.x > -20);
    for (const pr of [false, true]) { let ant = null; for (const l of this.luces) if (l.p === pr) { const a = Math.min(1, l.n * 4) * Math.max(.12, 1 - l.n / 26) * (pr ? 1 : .45); if (ant && l.x - ant.x < W * .2 && l.x > ant.x) { x.strokeStyle = col(.95, .06, 48, a * .4); x.lineWidth = 1.2; x.beginPath(); x.moveTo(ant.x, ant.y); x.lineTo(l.x, l.y); x.stroke() } const f = Math.max(0, 1 - l.n * 1.2); if (f) { x.fillStyle = col(.95, .1, 48, f * .35); x.beginPath(); x.arc(l.x, l.y, l.r * (2 + f * 4), 0, 7); x.fill() } x.fillStyle = col(.96, .06, 50, a); x.beginPath(); x.arc(l.x, l.y, l.r, 0, 7); x.fill(); ant = l } }
    // sierra: más alta y quebrada cuanta más tensión
    const T = v.tension / 10; for (let i = 0; i < 4; i++) { const z = i / 3, base = H * (.74 + z * .12) + (1 - v.tierra) * H * .16, amp = H * (.05 + T * .13) * (1 - z * .45), s = t * (.006 + z * .022) * (1 + v.fuerza * .12), n = Math.ceil(W / 9); x.beginPath(); x.moveTo(0, H);
      for (let j = 0; j <= n; j++) { const u = j / n * (W / 900) * (1.5 + z) + s + i * 7.3; let y = Math.sin(u * 2.1) * .55 + Math.sin(u * 4.7 + i) * .28; y += (Math.abs(Math.sin(u * 7.9 + i)) * 2 - 1) * -.34 * T + Math.sin(u * 23) * .07 * T; x.lineTo(j / n * W, base - amp * y - this.grave * H * .018 * (1 - z) * Math.sin(u * 5 + t)) }
      x.lineTo(W, H); x.closePath(); x.fillStyle = col(mezcla(.36 + L * .16, .1, z), mezcla(.1, .035, z), 20 * (1 - z)); x.fill() }
    this.clima(dt, col); if (this.osc > .01) { x.fillStyle = `rgb(0 0 0 / ${this.osc * .3})`; x.fillRect(0, 0, W, H) }
  }
  clima(dt, col) {
    const {x, W, H, t, amb: a} = this, ll = Math.max(a.lluvia || 0, a.tormenta || 0), linea = (p, dx, dy) => { x.beginPath(); x.moveTo(p.x * W, p.y * H); x.lineTo(p.x * W + dx, p.y * H + dy); x.stroke() };
    if (ll) { x.lineWidth = 1; x.strokeStyle = col(.85, .04, 0, .3); for (const p of this.polvo) { p.y += dt * 1.5 * p.z; if (p.y > 1) { p.y = -.05; p.x = Math.random() } linea(p, -5, 22 * p.z) } if (a.tormenta && Math.random() < dt * .09) this.rayo = 1; if (this.rayo > .02) { x.fillStyle = `rgb(235 240 255 / ${this.rayo * .16})`; x.fillRect(0, 0, W, H); this.rayo *= .88 } return }
    const fu = a.fuego || 0, vi = Math.max(a.viento || 0, a.molino || 0, (a.tren || 0) * .8, (a.cascos || 0) * .6), gr = a.grillos || 0, n = 14 + 60 * Math.max(fu, vi, gr);
    this.polvo.slice(0, n).forEach(p => { if (fu >= vi && fu >= gr && fu) { p.y -= dt * .07 * p.z; p.x += Math.sin(t + p.f) * dt * .01; if (p.y < .3) { p.y = 1; p.x = Math.random() } x.fillStyle = `oklch(.78 .16 60 / ${Math.max(0, p.y - .3) * .8 * p.z})`; x.fillRect(p.x * W, p.y * H, 2.4 * p.z, 2.4 * p.z) }
      else if (vi >= gr && vi) { p.x += dt * (.04 + vi * .16) * p.z; if (p.x > 1.05) { p.x = -.05; p.y = Math.random() } x.strokeStyle = col(.92, .03, 0, .16 * p.z); x.lineWidth = 1; linea(p, 18 + vi * 60 * p.z, Math.sin(t * .7 + p.f) * 3) }
      else { p.x += Math.sin(t * .3 + p.f) * dt * .008; p.y += Math.cos(t * .4 + p.f) * dt * .006; const b = Math.max(0, Math.sin(t * (gr ? 1.6 : .5) * p.z + p.f)); x.fillStyle = gr ? `oklch(.88 .17 115 / ${b * .8})` : col(.95, .05, 40, b * .28); x.beginPath(); x.arc(p.x * W, (gr ? .6 + p.y * .4 : p.y) * H, 1.7 * p.z + (gr ? .6 : 0), 0, 7); x.fill() } });
    if (a.pajaros) { x.strokeStyle = col(.15, .03, 0, .7); x.lineWidth = 1.6; for (let i = 0; i < 6; i++) { const X = ((t * .018 + i * .021 + (i % 2) * .012) % 1.3 - .15) * W, Y = H * (.24 + i % 3 * .025 + Math.sin(t * .5 + i) * .01), w = 6 + Math.sin(t * 7 + i) * 3; x.beginPath(); x.moveTo(X - 8, Y - w * .5); x.quadraticCurveTo(X - 3, Y - w * .6, X, Y); x.quadraticCurveTo(X + 3, Y - w * .6, X + 8, Y - w * .5); x.stroke() } }
  }
}
window.Escenario = Escenario;
})();
