import os,subprocess,urllib.request as req,json,secrets,tempfile
with tempfile.TemporaryDirectory() as d:
 def start():
  p=subprocess.Popen(['node','server.js'],env=dict(os.environ,PORT='3299',CURBDASH_DB=d+'/test.sqlite'),stdout=subprocess.PIPE)
  assert p.stdout.readline().startswith(b'CurbDash')
  return p
 def post(client,action,**kw):
  r=req.Request('http://127.0.0.1:3299/room',headers={'Content-Type':'application/json'},data=json.dumps(dict(client,action=action,nonce=secrets.token_hex(16),**kw)).encode())
  return json.load(req.urlopen(r))
 a,b=[dict(key=secrets.token_hex(32)) for _ in range(2)]
 p=start()
 try:
  a['id']=b['id']=post(a,'create')['id']
  post(b,'join')
  post(a,'door',door='B',version=1)
  post(b,'door',door='B',version=2)
  assert post(b,'park',version=3)['stage']=='parked'
  p.kill()
  p.wait()
  p=start()
  result=post(a,'poll')
  assert result['stage']=='waiting' and not result['online'] and result['events'][-1]['event']=='restart' and result['doors']==dict(rider='B',driver='B')
  assert post(b,'poll')['online']
  assert post(b,'park',version=5)['stage']=='parked'
  print('Abrupt process termination and restart passed')
 finally:
  p.terminate()
  p.wait()
