# Musicland

Añades un libro (EPUB o PDF), eliges el capítulo y suena una banda sonora compuesta para lo que ocurre en él. La fidelidad al contenido es lo primero: nada de música relajante genérica.

## Cómo funciona

1. **El libro se lee en el navegador** (`js/libro.js`). Saca los capítulos del índice del archivo o, si no lo tiene, de los rótulos del texto. El archivo no se sube a ningún servidor.
2. **La IA lee el capítulo elegido y escribe una partitura** (`js/ia.js`): temas, escenas, armonía, instrumentos y ambiente, en JSON.
3. **Cada escena se busca en el texto.** La IA debe citar las primeras palabras del pasaje; si la cita no está, la escena se elimina. De su posición salen el orden y la duración. Después, una segunda lectura comprueba los hechos. Si se confirma menos de la mitad, la música se para.
4. **El motor la toca** (`js/motor.js`) con Web Audio y muestras de instrumentos reales.
5. **El escenario la dibuja** (`js/escenario.js`): un paisaje que cambia con cada escena y una constelación que es la melodía.

Sin archivo también se puede escribir título y capítulo; entonces la comprobación se hace con búsqueda web y es menos segura.

## Estructura

| Ruta | Qué contiene |
| --- | --- |
| `index.html`, `estilo.css` | La página |
| `js/app.js` | Pantallas, reproducción y mandos |
| `servidor.mjs`, `js/conexion.js` | Servidor local con la clave, y cómo la página llega a la IA |
| `js/ejemplos.js` | Tres capítulos preparados a mano |
| `instrumentos/` | Muestras, un JSON por instrumento |
| `lib/` | pdf.js 3.11.174 y JSZip 3.10.1 |
| `pruebas/` | Pruebas de lectura de libros y comprobación |

## Abrirlo en tu computador

Necesitas [Node.js](https://nodejs.org) 22 o posterior y una clave de la API de Claude.

1. Abre la carpeta en VS Code y, en el menú, **Terminal > New Terminal**.
2. La primera vez:

   ```
   npm install
   cp .env.ejemplo .env
   ```

3. Crea una clave en [platform.claude.com](https://platform.claude.com), abre `.env` en VS Code, pégala detrás de `ANTHROPIC_API_KEY=` y guarda.
4. Arranca:

   ```
   npm start
   ```

En un Mac se abre solo; si no, entra en `http://localhost:3000`. Para cerrarlo, `Ctrl + C`. Sin clave también funcionan los libros, la búsqueda de capítulos y los tres ejemplos.

Si ya usas la herramienta `ant`, puedes iniciar sesión en vez de crear la clave: `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`

**La clave** se queda en `.env`, que git ignora. No la pegues en el código ni en un chat: este repositorio es público. El servidor (`servidor.mjs`) sólo atiende a tu computador y nunca entrega ese archivo.

**El costo** va a tu cuenta de la API, aparte de cualquier suscripción de Claude. Tras cada consulta, la terminal muestra una estimación. Conviene fijar un límite de gasto en la consola.

**El modelo** es Claude Opus 5.6 (`MODELO`, en `servidor.mjs`). Si rechaza una petición, la API prueba con otro modelo de Claude. Opus 5.6 exige que Anthropic conserve los datos 30 días.

El servidor es para uso personal. Para abrir Musicland al público harían falta cuentas de usuario y límites de gasto.

Pruebas:

```
pip install playwright && playwright install chromium
python3 pruebas/probar.py
npm run prueba
```

Ninguna gasta dinero: la IA está simulada.

## Licencias de terceros

- Muestras: [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments), CC BY 3.0, recortadas, niveladas y pasadas a mono.
- pdf.js: Apache 2.0. JSZip: MIT o GPLv3.
