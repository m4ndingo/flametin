#!/usr/bin/env python3
"""Ensure the correct CineForge tree is served on loopback; never stop another server."""
from __future__ import annotations
import argparse, hashlib, json, os, pathlib, socket, subprocess, sys, time, uuid
from urllib.request import build_opener, ProxyHandler, HTTPRedirectHandler
from urllib.error import URLError, HTTPError

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

OPENER=build_opener(ProxyHandler({}), NoRedirect())
ROOT=pathlib.Path(__file__).resolve().parents[1]

def checkout_id(root):
    # This marker distinguishes checkouts even when a user copies a whole tree,
    # including the previous marker and identical engine bytes. Only the hash
    # of the resolved directory is served on loopback; no absolute path leaks.
    marker=root/'.cineforge-server-id'
    value=('v2:'+hashlib.sha256(os.fsencode(os.path.normcase(str(root.resolve())))).hexdigest()+'\n').encode('ascii')
    if marker.is_symlink():raise RuntimeError('Identificador de servidor local no válido (enlace simbólico).')
    if marker.exists() and not marker.is_file():raise RuntimeError('Identificador de servidor local no válido (no es un archivo regular).')
    if marker.is_file() and marker.read_bytes()==value:return value
    tmp=root/('.cineforge-server-id.'+uuid.uuid4().hex+'.tmp')
    try:
        with tmp.open('xb') as f:f.write(value)
        os.replace(tmp,marker)
    finally:
        try:tmp.unlink()
        except FileNotFoundError:pass
    return value

def same_engine(port, root, identity):
    endpoint=f'http://127.0.0.1:{port}/src/engine.js'
    expected=(root/'src/engine.js').read_bytes()
    try:
        with OPENER.open(f'http://127.0.0.1:{port}/.cineforge-server-id',timeout=.6) as marker:
            if marker.status!=200 or marker.read(len(identity)+1)!=identity:return False
        with OPENER.open(endpoint,timeout=.6) as response:
            if response.status != 200: return False
            actual=response.read(len(expected)+1)
        return hashlib.sha256(actual).digest()==hashlib.sha256(expected).digest()
    except (OSError,URLError,HTTPError): return False

def available(port):
    try:
        with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as s:
            if hasattr(socket,'SO_EXCLUSIVEADDRUSE'):
                s.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
            s.bind(('127.0.0.1',port));return True
    except OSError:return False

def ensure(root,preferred):
    root=root.resolve()
    if not (root/'index.html').is_file() or not (root/'src/engine.js').is_file(): raise RuntimeError('No se encuentra el motor CineForge en esta carpeta.')
    identity=checkout_id(root)
    ports=list(range(preferred,min(preferred+20,65536)))
    # Reuse an existing correct CineForge installation, even on a fallback port.
    # Skip dead ports via fast exclusive bind probe to avoid slow TCP SYN retries on Windows.
    for port in ports:
        if available(port): continue
        if same_engine(port,root,identity): return {'url':f'http://127.0.0.1:{port}/','port':port,'reused':True,'pid':None}
    for port in ports:
        if not available(port): continue
        kw={'creationflags':subprocess.CREATE_NEW_PROCESS_GROUP|subprocess.DETACHED_PROCESS} if os.name=='nt' else {'start_new_session':True}
        p=subprocess.Popen([sys.executable,'-m','http.server',str(port),'--bind','127.0.0.1','--directory',str(root)],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,**kw)
        for _ in range(25):
            if same_engine(port,root,identity): return {'url':f'http://127.0.0.1:{port}/','port':port,'reused':False,'pid':p.pid}
            if p.poll() is not None: break
            time.sleep(.12)
        if p.poll() is None: p.terminate() # only the child we just launched
    raise RuntimeError('No se encontró un puerto local disponible para CineForge.')

if __name__=='__main__':
    arg=argparse.ArgumentParser(description=__doc__);arg.add_argument('--port',type=int,default=8000);ns=arg.parse_args()
    if not 1024<=ns.port<=65535:arg.error('--port debe estar entre 1024 y 65535')
    try:print(json.dumps(ensure(ROOT,ns.port),ensure_ascii=False))
    except RuntimeError as err:print(str(err),file=sys.stderr);sys.exit(1)
