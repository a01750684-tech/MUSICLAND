// La IA llega por dos caminos con la misma forma: dentro de Claude (window.claude) o por el servidor local (npm start).
window.conectarIA = async () => {
  if (window.claude?.use) return window.claude.use('sample');
  const e = await fetch('api/estado').then(r => r.ok ? r.json() : null).catch(() => null); if (!e?.musicland) return null;
  return {
    limits: async () => ({webSearch: e.webSearch}),
    json: async (prompt, {modelTier, webSearch} = {}) => {
      let r; try { r = await (await fetch('api/json', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({prompt, modelTier, webSearch})})).json() }
      catch { throw {code: 'sin_servidor', message: 'Se ha perdido la conexión con Musicland. Comprueba que la terminal sigue abierta con npm start.'} }
      if (r.error) throw r.error; return r.ok;
    },
  };
};
