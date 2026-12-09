import json, os, pathlib, pty, select, subprocess, tempfile, time
SCRIPT=str(pathlib.Path(__file__).resolve().parents[1] / 'scripts/bootstrap-google-cloud.sh')
PROJECT='siivouspalvelut-517219'; NUMBER='123456789012'
POOL=f'projects/{NUMBER}/locations/global/workloadIdentityPools/siivouspalvelut-github'
PROVIDER=POOL+'/providers/github-main'
PRINCIPAL='principalSet://iam.googleapis.com/'+POOL+'/attribute.repository_id/1490247816'
SA=f'siivouspalvelut-github@{PROJECT}.iam.gserviceaccount.com'
ROLES=['roles/serviceusage.serviceUsageAdmin','roles/serviceusage.apiKeysAdmin']
APIS=['serviceusage.googleapis.com','cloudresourcemanager.googleapis.com','iam.googleapis.com','iamcredentials.googleapis.com','sts.googleapis.com','apikeys.googleapis.com']
POOL_DESC='Siivouspalvelut.fi GitHub delegation v1; repository 1490247816; owner 312113495.'
PROVIDER_DESC='Siivouspalvelut.fi Google setup only; main branch; repository 1490247816.'
SA_DESC='Siivouspalvelut.fi GitHub delegation v1; keyless; repository 1490247816; owner 312113495.'
MAPPING={'google.subject':'assertion.sub',**{'attribute.'+k:'assertion.'+k for k in ['repository_id','repository_owner_id','ref','workflow_ref','event_name']}}
CONDITION="assertion.repository_id == '1490247816' && assertion.repository_owner_id == '312113495' && assertion.ref == 'refs/heads/main' && assertion.workflow_ref == 'henkkaha/siivouspalvelut/.github/workflows/google-cloud-setup.yml@refs/heads/main' && assertion.event_name in ['push', 'workflow_dispatch']"

def base(ready=False):
 return {'project':{'projectId':PROJECT,'projectNumber':NUMBER,'lifecycleState':'ACTIVE'},'billing':{'projectId':PROJECT,'billingEnabled':True},'services':[{'config':{'name':a}} for a in APIS] if ready else [],'pools':[{'name':POOL,'state':'ACTIVE','description':POOL_DESC}] if ready else [],'providers':[{'name':PROVIDER,'state':'ACTIVE','description':PROVIDER_DESC,'attributeMapping':MAPPING,'attributeCondition':CONDITION,'oidc':{'issuerUri':'https://token.actions.githubusercontent.com'}}] if ready else [],'accounts':[{'email':SA,'description':SA_DESC}] if ready else [],'keys':[],'account_policy':{'bindings':[{'role':'roles/iam.workloadIdentityUser','members':[PRINCIPAL]}]} if ready else {},'policy':{'bindings':[{'role':r,'members':['serviceAccount:'+SA]} for r in ROLES]} if ready else {}}

MOCK=r'''#!/usr/bin/env python3
import json, os, pathlib, sys
root=pathlib.Path(os.environ['FAKE_GCLOUD_DIRECTORY']); args=sys.argv[1:]
with (root/'calls.jsonl').open('a') as f: f.write(json.dumps(args)+'\n')
s=json.loads((root/'state.json').read_text()); pos=[a for a in args if not a.startswith('--')]
opt=lambda name: next((a.split('=',1)[1] for a in args if a.startswith('--'+name+'=')),None)
assert opt('project') == 'siivouspalvelut-517219', args
p=tuple(pos)
read={('projects','describe'):'project',('billing','projects','describe'):'billing',('services','list'):'services',('projects','get-iam-policy'):'policy',('iam','service-accounts','list'):'accounts',('iam','service-accounts','get-iam-policy'):'account_policy',('iam','service-accounts','keys','list'):'keys',('iam','workload-identity-pools','list'):'pools',('iam','workload-identity-pools','providers','list'):'providers'}
for prefix,key in read.items():
 if p[:len(prefix)] == prefix:
  print(json.dumps(s[key]));sys.exit(0)
# Only declared mutations are supported; any accidental call is an error.
if p[:2] == ('services','enable'):
 for api in p[2:]:
  if not any(r['config']['name']==api for r in s['services']): s['services'].append({'config':{'name':api}})
elif p[:3] == ('iam','workload-identity-pools','create'):
 s['pools'].append({'name':f"projects/123456789012/locations/global/workloadIdentityPools/{p[3]}",'state':'ACTIVE','description':opt('description')})
elif p[:4] == ('iam','workload-identity-pools','providers','create-oidc'):
 s['providers'].append({'name':f"projects/123456789012/locations/global/workloadIdentityPools/{opt('workload-identity-pool')}/providers/{p[4]}",'state':'ACTIVE','description':opt('description'),'attributeMapping':dict(x.split('=',1) for x in opt('attribute-mapping').split(',')),'attributeCondition':opt('attribute-condition'),'oidc':{'issuerUri':opt('issuer-uri')}})
elif p[:3] == ('iam','service-accounts','create'):
 s['accounts'].append({'email':p[3]+'@siivouspalvelut-517219.iam.gserviceaccount.com','description':opt('description')})
elif p[:2] == ('projects','add-iam-policy-binding'):
 s['policy'].setdefault('bindings',[]).append({'role':opt('role'),'members':[opt('member')]})
elif p[:3] == ('iam','service-accounts','add-iam-policy-binding'):
 s['account_policy'].setdefault('bindings',[]).append({'role':opt('role'),'members':[opt('member')]})
else:
 sys.exit('UNEXPECTED COMMAND '+repr(args))
(root/'state.json').write_text(json.dumps(s)); print('{}')
'''

def run(case, state, flag, expected, mutate=False, terminal=False, confirm=True):
 with tempfile.TemporaryDirectory(prefix='siivous-bootstrap-test-') as name:
  d=pathlib.Path(name);(d/'gcloud').write_text(MOCK);(d/'gcloud').chmod(0o700);(d/'state.json').write_text(json.dumps(state))
  env=dict(os.environ,PATH=str(d)+':'+os.environ['PATH'],FAKE_GCLOUD_DIRECTORY=str(d))
  if terminal:
   master,slave=pty.openpty();proc=subprocess.Popen(['bash',SCRIPT,flag],stdin=slave,stdout=slave,stderr=slave,env=env);os.close(slave);out=b'';sent=False;end=time.time()+20
   while proc.poll() is None and time.time()<end:
    if select.select([master],[],[],0.1)[0]:
     try: chunk=os.read(master,65536)
     except OSError: break
     out+=chunk
     if b'VALTUUTA siivouspalvelut-517219\r\n> ' in out and not sent:
      os.write(master,b'VALTUUTA siivouspalvelut-517219\n' if confirm else b'ei\n');sent=True
   if proc.poll() is None: proc.kill();raise AssertionError(case+' timed out '+out.decode(errors='replace'))
   code=proc.wait();os.close(master);output=out.decode(errors='replace')
  else:
   result=subprocess.run(['bash',SCRIPT,flag],env=env,text=True,capture_output=True,timeout=20);code=result.returncode;output=result.stdout+result.stderr
  assert (code==0)==expected, (case,code,output)
  calls=[json.loads(line) for line in (d/'calls.jsonl').read_text().splitlines()] if (d/'calls.jsonl').exists() else []
  mutations=[c for c in calls if any(x in ('create','create-oidc','enable','add-iam-policy-binding') for x in c)]
  assert bool(mutations)==mutate,(case,mutations)
  if expected and flag=='--check': assert PROVIDER in output and SA in output
  if mutate:
   final=json.loads((d/'state.json').read_text())
   assert final['providers'][0]['attributeCondition']==CONDITION
   assert final['account_policy']=={'bindings':[{'role':'roles/iam.workloadIdentityUser','members':[PRINCIPAL]}]}
   assert set(b['role'] for b in final['policy']['bindings'])==set(ROLES)
   assert final['keys']==[]
  print('PASS',case)

run('empty project plan is read-only',base(),'--plan',True)
run('empty project check fails read-only',base(),'--check',False)
run('apply without a terminal refuses writes',base(),'--apply',False)
run('ready project check reports public IDs',base(True),'--check',True)
run('ready apply is idempotent and needs no writes',base(True),'--apply',True)
s=base();s['project']['projectId']='wrong-project';run('wrong project refused',s,'--plan',False)
s=base();s['billing']['billingEnabled']=False;run('disabled billing refused',s,'--plan',False)
s=base(True);s['providers'][0]['attributeCondition']='true';run('weakened provider refused',s,'--plan',False)
s=base(True);s['providers'][0]['oidc']['allowedAudiences']=['anything'];run('unexpected audience refused',s,'--plan',False)
s=base(True);s['providers'].append({'name':POOL+'/providers/another'});run('second provider refused',s,'--plan',False)
s=base(True);s['keys']=[{'name':'userManaged'}];run('long lived key refused',s,'--plan',False)
s=base(True);s['policy']['bindings'].append({'role':'roles/owner','members':['serviceAccount:'+SA]});run('broad service account role refused',s,'--plan',False)
s=base(True);s['account_policy']['bindings'][0]['members'].append('user:stranger@example.invalid');run('another impersonator refused',s,'--plan',False)
s=base(True);s['policy']['bindings'].append({'role':ROLES[0],'members':[PRINCIPAL]});run('unexpected direct WIF project access refused',s,'--plan',False)
run('denied approval does not write',base(),'--apply',False,terminal=True,confirm=False)
run('approved empty project applies exact scoped grant',base(),'--apply',True,mutate=True,terminal=True)
print('16 meaningful bootstrap scenarios passed; no real Google calls.')
