"""Prueba la lectura de EPUB, la búsqueda de capítulos y la comprobación contra el texto, con una IA simulada."""
import functools,http.server,pathlib,tempfile,threading
from playwright.sync_api import sync_playwright
D=tempfile.mkdtemp()
import zipfile,random
random.seed(3);V='la noche cayó sobre el camino y nadie quiso hablar del molino viejo que giraba despacio mientras el río crecía junto a las casas donde Alex pensaba en su fábrica con preocupación evidente'.split()
def par(c,i): return f'Párrafo {["uno","dos","tres","cuatro","cinco","seis","siete","ocho"][i%8]} del relato {c}: '+' '.join(random.choice(V) for _ in range(90))+'.'
CH={c:[par(f'número{c}x',i) for i in range(12)] for c in range(1,8)}
X='<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>x</title></head><body>%s</body></html>'
def ep(fn,docs,nav=None,ncx=None,enc=False):
  z=zipfile.ZipFile(D+'/'+fn,'w',zipfile.ZIP_DEFLATED);z.writestr('mimetype','application/epub+zip',zipfile.ZIP_STORED)
  z.writestr('META-INF/container.xml','<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/c.opf"/></rootfiles></container>')
  m=''.join(f'<item id="d{i}" href="text/{n}" media-type="application/xhtml+xml"/>' for i,(n,_) in enumerate(docs))+('<item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>' if nav else '')+('<item id="n" href="t.ncx" media-type="application/x-dtbncx+xml"/>' if ncx else '')
  z.writestr('OEBPS/c.opf',f'<package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>La meta</dc:title><dc:creator>E. Goldratt</dc:creator></metadata><manifest>{m}</manifest><spine>'+''.join(f'<itemref idref="d{i}"/>' for i in range(len(docs)))+'</spine></package>')
  for n,b in docs: z.writestr('OEBPS/text/'+n,X%b)
  if nav: z.writestr('OEBPS/nav.xhtml',X%nav)
  if ncx: z.writestr('OEBPS/t.ncx',ncx)
  if enc: z.writestr('META-INF/encryption.xml','<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:e="http://www.w3.org/2001/04/xmlenc#">'+''.join(f'<e:EncryptedData><e:CipherData><e:CipherReference URI="OEBPS/text/{n}"/></e:CipherData></e:EncryptedData>' for n,_ in docs)+'</encryption>')
  z.close()
h=lambda c,t:f'<h2 id="c{c}">{t}</h2>'+''.join(f'<p>{p}</p>' for p in CH[c])
ep('nav.epub',[('a.xhtml','<h1 id="p1">Parte I</h1>'+''.join(h(c,f'Capítulo {c}') for c in (1,2,3))),('b.xhtml',''.join(h(c,f'Capítulo {c}') for c in (4,5,6,7)))],nav='<nav epub:type="toc"><ol><li><a href="text/a.xhtml#p1">Parte I</a><ol>'+''.join(f'<li><a href="text/{"a" if c<4 else "b"}.xhtml#c{c}">Capítulo {c}</a></li>' for c in range(1,8))+'</ol></li></ol></nav>')
ep('ncx.epub',[(f'{c}.html',h(c,str(c))) for c in range(1,8)],ncx='<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap>'+''.join(f'<navPoint><navLabel><text>{c}</text></navLabel><content src="text/{c}.html"/></navPoint>' for c in range(1,8))+'</navMap></ncx>')
ep('sinindice.epub',[('todo.html',''.join(h(c,f'CAPÍTULO {r}') for c,r in zip(range(1,8),'I II III IV V VI VII'.split())))])
ep('drm.epub',[('a.html','x')],enc=True)

class H(http.server.SimpleHTTPRequestHandler):
  def log_message(s,*a):pass
S=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(pathlib.Path(__file__).parent.parent)));threading.Thread(target=S.serve_forever,daemon=True).start()
MOCK='''window.__log=[];window.claude={use:async n=>n!=='sample'?null:Object.assign(async()=>({}),{limits:async()=>({webSearch:true}),json:async(p,o)=>{__log.push([p,o]);await new Promise(r=>setTimeout(r,200));
if(p.startsWith('Eres un ver')){const n=JSON.parse(p.split('\\n')[1]).length;return{escenas:[...Array(n)].map((_,i)=>({i,v:i==1?'dudoso':'confirmado',nota:i==1?'interpretación':''}))}}
const j=JSON.parse(JSON.stringify(EJEMPLOS[2]));j.conozco=true;j.obra={titulo:'La meta',autor:'E. Goldratt',capitulo:'x'};if(window.__mal){j.escenas.forEach(e=>e.cita='esto no aparece en ningún lugar del texto');return j}
const t=p.split('<<<\\n')[1],c=[...t.matchAll(/P[aá]rrafo[^:]+:[^.]{60}/g)].map(m=>m[0].replace(/-\\n/g,'').replace(/\\s+/g,' '));const q=[0,6,3,9];j.escenas.forEach((e,i)=>e.cita=i==4?'cita inventada que no existe':c[q[i]]);return j}})}'''

import os
with sync_playwright() as p:
  g=p.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--autoplay-policy=no-user-gesture-required']).new_page();E=[];g.on('pageerror',lambda e:E.append(str(e)))
  g.add_init_script(MOCK);g.goto(f'http://127.0.0.1:{S.server_port}/')
  for f in ['nav.epub','ncx.epub','sinindice.epub']:
    g.set_input_files('#arch',D+'/'+f);g.wait_for_selector('#caps button');assert g.locator('#caps button').count()>=7,f
    g.fill('#busca','5');assert g.locator('#caps button').count()==1,f
    g.evaluate('__log=[]');g.press('#busca','Enter');g.wait_for_selector('#escena');g.wait_for_function("document.querySelector('#fidelidad').textContent.includes('confirmadas')")
    t=g.evaluate("__log.length?__log[0][0].split('<<<\\n')[1]:''")
    if t: assert 'número5x' in t and 'número4x' not in t and 'número6x' not in t,f
    assert g.locator('#tira button').count()==4,'la cita inventada debe eliminar su escena'
    print('bien',f)
  g.click('#bcap');g.set_input_files('#arch',D+'/drm.epub');g.wait_for_selector('#aviso');assert 'DRM' in g.inner_text('#aviso');g.click('#aviso button')
  g.evaluate('window.__mal=1');g.fill('#busca','');g.click('#caps button >> nth=2');g.wait_for_selector('#aviso');assert 'no aparecen en el texto' in g.inner_text('#aviso');print('bien rechazo de citas falsas')
  assert not E,E
