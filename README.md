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
| `js/ejemplos.js` | Tres capítulos preparados a mano |
| `instrumentos/` | Muestras, un JSON por instrumento |
| `lib/` | pdf.js 3.11.174 y JSZip 3.10.1 |
| `pruebas/` | Pruebas de lectura de libros y comprobación |

## Probarlo

No hay paso de compilación:

```
python3 -m http.server 8000
```

Abre `http://localhost:8000`. Ahí funcionan los libros, la búsqueda de capítulos y los tres ejemplos.

**Componer capítulos nuevos necesita la IA**, y hoy esa conexión sólo existe cuando la página se abre como artefacto de Claude (`window.claude`). Para publicarla en una web propia falta un pequeño servidor que guarde la clave y responda a las mismas llamadas `sample.json(...)`.

Pruebas:

```
pip install playwright && playwright install chromium
python3 pruebas/probar.py
```

## Licencias de terceros

- Muestras: [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments), CC BY 3.0, recortadas, niveladas y pasadas a mono.
- pdf.js: Apache 2.0. JSZip: MIT o GPLv3.
