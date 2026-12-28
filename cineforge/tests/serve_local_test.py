"""Focused cross-platform tests; Windows API mocked, actual network loopback."""
import concurrent.futures
import contextlib
import functools
import hashlib
import http.server
import importlib.util
import json
import os
from pathlib import Path
import shutil
import socket
import stat
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest import mock
from urllib.request import build_opener, ProxyHandler

HERE=Path(__file__).resolve().parents[1]
SCRIPT=HERE/'scripts'/'serve_local.py'
spec=importlib.util.spec_from_file_location('candidate_serve_local',SCRIPT)
server=importlib.util.module_from_spec(spec);spec.loader.exec_module(server)
MARKER='.cineforge-server-id'
OPENER=build_opener(ProxyHandler({}))

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass

def make_root(parent,name):
    root=parent/name;root.mkdir()
    (root/'index.html').write_text(name,encoding='utf-8')
    (root/'src').mkdir();(root/'src'/'engine.js').write_bytes(b'export const identicalSource=true;\n')
    (root/'scripts').mkdir();shutil.copyfile(SCRIPT,root/'scripts'/'serve_local.py')
    return root

@contextlib.contextmanager
def http_root(root,port=0):
    h=http.server.ThreadingHTTPServer(('127.0.0.1',port),functools.partial(QuietHandler,directory=str(root)))
    t=threading.Thread(target=h.serve_forever,daemon=True);t.start()
    try:yield h
    finally:h.shutdown();h.server_close();t.join(timeout=3)

def open_bytes(url):
    with OPENER.open(url,timeout=2) as r:return r.read()

def free_series(count=5):
    for _ in range(50):
        with socket.socket() as anchor:
            anchor.bind(('127.0.0.1',0));port=anchor.getsockname()[1]
            if port+count>=65536:continue
            with contextlib.ExitStack() as stack:
                try:
                    for offset in range(1,count):
                        s=stack.enter_context(socket.socket())
                        s.bind(('127.0.0.1',port+offset))
                except OSError:continue
                return port
    raise RuntimeError('No adjacent test ports available')

class TestIdentity(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=make_root(Path(self.temp.name),'checkout-A')

    def test_marker_v2_deterministic_and_no_plain_path(self):
        v=server.checkout_id(self.root)
        digest=hashlib.sha256(os.fsencode(os.path.normcase(str(self.root.resolve())))).hexdigest().encode()
        self.assertEqual(v,b'v2:'+digest+b'\n')
        self.assertEqual((self.root/MARKER).read_bytes(),v)
        self.assertEqual(server.checkout_id(self.root/'src'/'..'),v)
        self.assertNotIn(os.fsencode(str(self.root)),v)
        self.assertTrue(stat.S_ISREG((self.root/MARKER).lstat().st_mode))

    def test_migrate_copied_v1_and_v2_distinct(self):
        other=make_root(Path(self.temp.name),'checkout-B');marker=self.root/MARKER
        marker.write_bytes(b'0123456789abcdef0123456789abcdef\r\n')
        shutil.copyfile(marker,other/MARKER)
        a=server.checkout_id(self.root);b=server.checkout_id(other)
        self.assertNotEqual(a,b);self.assertEqual(len(a),68)
        shutil.copyfile(marker,other/MARKER)
        self.assertEqual(server.checkout_id(other),b)
        self.assertEqual(server.checkout_id(self.root),a)

    def test_reject_symlink_and_nonregular(self):
        marker=self.root/MARKER;target=self.root/'target'
        target.write_bytes(b'dont touch')
        try:marker.symlink_to(target)
        except (OSError,NotImplementedError):
            self.skipTest('Host cannot create symlink')
        with self.assertRaises(RuntimeError):server.checkout_id(self.root)
        self.assertEqual(target.read_bytes(),b'dont touch')
        marker.unlink();marker.mkdir()
        with self.assertRaises(RuntimeError):server.checkout_id(self.root)
        self.assertTrue(marker.is_dir())

    def test_atomic_replace_failure_preserves_legacy_and_cleans_temp(self):
        marker=self.root/MARKER;marker.write_bytes(b'legacy\n')
        with mock.patch.object(server.os,'replace',side_effect=OSError('synthetic write failure')):
            with self.assertRaises(OSError):server.checkout_id(self.root)
        self.assertEqual(marker.read_bytes(),b'legacy\n')
        self.assertEqual(list(self.root.glob(MARKER+'.*.tmp')),[])

    def test_concurrent_migration_same_digest_no_temp(self):
        marker=self.root/MARKER;marker.write_bytes(b'legacy\n')
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            outputs=list(pool.map(server.checkout_id,[self.root]*16))
        self.assertEqual(len(set(outputs)),1);self.assertEqual(marker.read_bytes(),outputs[0])
        self.assertEqual(list(self.root.glob(MARKER+'.*.tmp')),[])

class TestProbeAndRaces(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=make_root(Path(self.temp.name),'race-A')

    def test_mock_windows_exclusive_before_bind(self):
        s=mock.MagicMock();s.__enter__.return_value=s
        with mock.patch.object(server.socket,'SO_EXCLUSIVEADDRUSE',177,create=True),mock.patch.object(server.socket,'socket',return_value=s):
            self.assertTrue(server.available(8000))
        self.assertEqual(s.method_calls[:2],[mock.call.setsockopt(socket.SOL_SOCKET,177,1),mock.call.bind(('127.0.0.1',8000))])

    def test_mock_windows_bind_failure_occupied(self):
        s=mock.MagicMock();s.__enter__.return_value=s;s.bind.side_effect=OSError('occupied')
        with mock.patch.object(server.socket,'SO_EXCLUSIVEADDRUSE',177,create=True),mock.patch.object(server.socket,'socket',return_value=s):
            self.assertFalse(server.available(8000))

    def test_free_ports_never_http_probe_before_spawn_and_foreign_once(self):
        child=mock.Mock(pid=1234);child.poll.return_value=None
        def available(port):return port!=8000
        def same(port,root,identity):return port==8001
        with mock.patch.object(server,'available',side_effect=available),mock.patch.object(server,'same_engine',side_effect=same) as check,mock.patch.object(server.subprocess,'Popen',return_value=child) as spawn:
            r=server.ensure(self.root,8000)
        self.assertEqual(r,{'url':'http://127.0.0.1:8001/','port':8001,'reused':False,'pid':1234})
        self.assertEqual([x.args[0] for x in check.call_args_list],[8000,8001])
        self.assertEqual(spawn.call_count,1);self.assertIn('127.0.0.1',spawn.call_args.args[0]);child.terminate.assert_not_called()

    def test_newly_occupied_correct_server_reused_no_spawn(self):
        counts={}
        def available(port):
            counts[port]=counts.get(port,0)+1
            return port!=8000 or counts[port]==1
        with mock.patch.object(server,'available',side_effect=available),mock.patch.object(server,'same_engine',return_value=True) as check,mock.patch.object(server.subprocess,'Popen') as spawn:
            r=server.ensure(self.root,8000)
        self.assertEqual(r['port'],8000);self.assertTrue(r['reused']);self.assertIsNone(r['pid'])
        self.assertEqual(check.call_count,1);spawn.assert_not_called()

    def test_exited_child_with_correct_race_reused(self):
        child=mock.Mock(pid=1235);child.poll.return_value=1
        with mock.patch.object(server,'available',return_value=True),mock.patch.object(server,'same_engine',return_value=True),mock.patch.object(server.subprocess,'Popen',return_value=child):
            r=server.ensure(self.root,8000)
        self.assertTrue(r['reused']);self.assertIsNone(r['pid']);child.terminate.assert_not_called()

    def test_exited_child_foreign_server_skipped_next_port(self):
        loser=mock.Mock(pid=1234);loser.poll.return_value=1
        winner=mock.Mock(pid=1235);winner.poll.return_value=None
        with mock.patch.object(server,'available',return_value=True),mock.patch.object(server,'same_engine',side_effect=lambda port,*_:port==8001),mock.patch.object(server.subprocess,'Popen',side_effect=[loser,winner]) as spawn:
            r=server.ensure(self.root,8000)
        self.assertEqual(r['pid'],1235);self.assertEqual(r['port'],8001);self.assertEqual(spawn.call_count,2);loser.terminate.assert_not_called()

    def test_timeout_terminates_only_spawned_child_then_next(self):
        loser=mock.Mock(pid=1234);loser.poll.return_value=None
        winner=mock.Mock(pid=1235);winner.poll.return_value=None
        with mock.patch.object(server,'available',return_value=True),mock.patch.object(server,'same_engine',side_effect=lambda port,*_:port==8001),mock.patch.object(server.subprocess,'Popen',side_effect=[loser,winner]),mock.patch.object(server.time,'sleep'):
            r=server.ensure(self.root,8000)
        self.assertEqual(r['pid'],1235);loser.terminate.assert_called_once();loser.wait.assert_called_once_with(timeout=2);winner.terminate.assert_not_called()

    def test_all_occupied_no_spawn(self):
        with mock.patch.object(server,'available',return_value=False),mock.patch.object(server,'same_engine',return_value=False) as check,mock.patch.object(server.subprocess,'Popen') as spawn:
            with self.assertRaises(RuntimeError):server.ensure(self.root,8000)
        self.assertEqual(check.call_count,20);spawn.assert_not_called()

class TestLoopback(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.parent=Path(self.temp.name);self.a=make_root(self.parent,'checkout-A')
        self.b=make_root(self.parent,'checkout-B')
        self.foreign=make_root(self.parent,'foreign')
        self.children=[]
        self.popen=subprocess.Popen
        self.addCleanup(self.stop_own_children)

    def stop_own_children(self):
        for p in self.children:
            if p.poll() is None:p.terminate()
            try:p.wait(timeout=3)
            except subprocess.TimeoutExpired:p.kill();p.wait(timeout=3)

    def tracked(self,*args,**kwargs):
        p=self.popen(*args,**kwargs);self.children.append(p);return p

    def ensure(self,root,preferred):
        with mock.patch.object(server.subprocess,'Popen',side_effect=self.tracked):return server.ensure(root,preferred)

    def test_correct_fallback_non_alias_reuse_and_real_cli(self):
        port=free_series()
        with http_root(self.foreign,port) as holder:
            self.assertFalse(server.available(port));self.assertTrue(server.available(port+1))
            a=self.ensure(self.a,port);self.assertEqual(a['port'],port+1);self.assertFalse(a['reused'])
            self.assertEqual(open_bytes(a['url']),b'checkout-A')
            # Copy the identity and identical engine bytes; B must still never use A.
            shutil.copyfile(self.a/MARKER,self.b/MARKER)
            b=self.ensure(self.b,port);self.assertEqual(b['port'],port+2);self.assertFalse(b['reused'])
            self.assertNotEqual((self.a/MARKER).read_bytes(),(self.b/MARKER).read_bytes())
            self.assertEqual(open_bytes(b['url']),b'checkout-B')
            self.assertEqual(open_bytes(f'http://127.0.0.1:{holder.server_port}/'),b'foreign')
            self.assertTrue(self.ensure(self.a,port)['reused'])
            # Actual user entrypoint, serving the preexisting correct candidate.
            proc=subprocess.run([sys.executable,str(self.b/'scripts'/'serve_local.py'),'--port',str(port)],check=True,capture_output=True,text=True,timeout=15)
            cli=json.loads(proc.stdout);self.assertTrue(cli['reused']);self.assertEqual(cli['url'],b['url'])
            self.assertTrue(all(p.poll() is None for p in self.children))
        # Preferred now free: reuse A's existing fallback instead of starting another.
        self.assertEqual(self.ensure(self.a,port)['url'],a['url'])
        self.assertEqual(len(self.children),2)

    def test_live_legacy_server_migrates_marker_and_reuses_without_launch(self):
        (self.a/MARKER).write_bytes(b'0123456789abcdef0123456789abcdef\n')
        with http_root(self.a) as h:
            r=self.ensure(self.a,h.server_port)
            self.assertTrue(r['reused']);self.assertIsNone(r['pid'])
            self.assertEqual(open_bytes(r['url']+MARKER),server.checkout_id(self.a))
            self.assertEqual(open_bytes(r['url']),b'checkout-A')
        self.assertEqual(self.children,[])

    def test_matching_marker_wrong_engine_never_reused(self):
        port=free_series();identity=server.checkout_id(self.a)
        (self.foreign/MARKER).write_bytes(identity)
        (self.foreign/'src'/'engine.js').write_bytes(b'different source')
        with http_root(self.foreign,port):
            self.assertFalse(server.same_engine(port,self.a,identity))
            r=self.ensure(self.a,port);self.assertEqual(r['port'],port+1)
            self.assertEqual(open_bytes(r['url']),b'checkout-A')
            self.assertEqual(open_bytes(f'http://127.0.0.1:{port}/'),b'foreign')

    def test_preferred_free_cold_launch_and_repeat_reuse(self):
        port=free_series()
        a=self.ensure(self.a,port);self.assertEqual(a['port'],port);self.assertFalse(a['reused'])
        self.assertEqual(open_bytes(a['url']),b'checkout-A')
        self.assertEqual(self.ensure(self.a,port),{'url':a['url'],'port':port,'reused':True,'pid':None})
        self.assertEqual(len(self.children),1)

if __name__=='__main__':unittest.main(verbosity=2)
