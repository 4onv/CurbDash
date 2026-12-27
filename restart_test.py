import socket, os,subprocess,urllib.request as req,json,secrets,tempfile
with socket.socket() as sock:
 sock.bind(("127.0.0.1",0))
 port=str(sock.getsockname()[1])
with tempfile.TemporaryDirectory() as d:
 def start():
  p=subprocess.Popen(['node','server.js'],env=dict(os.environ,PORT=port,HOST='127.0.0.1',CURBDASH_ACCESS='local',CURBDASH_ORIGIN='',CURBDASH_DB=d+'/test.sqlite'),stdout=subprocess.PIPE)
  assert p.stdout.readline().startswith(b'CurbDash')
  return p
 def post(client,action,**kw):
  r=req.Request('http://127.0.0.1:'+port+'/room',headers={'Content-Type':'application/json'},data=json.dumps(dict(client,action=action,nonce=secrets.token_hex(16),**kw)).encode())
  return json.load(req.urlopen(r))
 a,b=[dict(key=secrets.token_hex(32)) for _ in range(2)]
 p=start()
 try:
  room=post(a,'create')
  a['id']=b['id']=room['id']
  pin=post(b,'join',id=room['invite'])['challenge']
  post(a,'approve',pin=pin,version=1)
  post(a,'door',door='B',version=2)
  post(b,'door',door='B',version=3)
  assert post(b,'park',version=4)['stage']=='parked'
  p.kill()
  p.wait()
  p=start()
  result=post(a,'poll')
  assert result['stage']=='waiting' and not result['online'] and result['events'][-1]['event']=='restart' and result['doors']==dict(rider='B',driver='B')
  assert post(b,'poll')['online']
  assert post(b,'park',version=6)['stage']=='parked'
  print('Abrupt process termination and restart passed')
 finally:
  p.terminate()
  p.wait()
