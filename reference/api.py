import yaml,re
obj={'openapi':'3.1.0','info':{'title':'Cafe Operations','version':'1.0.0'},'servers':[{'url':'/api/v1'}],'paths':{},'components':{'securitySchemes':{'session':{'type':'apiKey','in':'cookie','name':'session'},'guest':{'type':'apiKey','in':'cookie','name':'guest'}},'schemas':{}}}
schemas=obj['components']['schemas']
def typ(x):
 if x.endswith('[]'):return dict(type='array',items=typ(x[:-2]))
 if x[0].isupper():return {'$ref':'#/components/schemas/'+x}
 if '|' in x:return dict(type='string',enum=x.split('|'))
 if x in ['uuid','date','date-time','uri']:return dict(type='string',format=x)
 return {'int':dict(type='integer'),'bool':dict(type='boolean'),'str':dict(type='string'),'json':dict(type='object')}.get(x,dict(type='string'))
def shape(s):
 p={};r=[]
 for f in s.split():
  k,v=f.split(':');p[k.strip('?')]=typ(v)
  if '?' not in k:r.append(k)
 return dict(type='object',properties=p,required=r,additionalProperties=False)
for line in """Error code:str message:str traceId:str details?:json
Resource id:uuid rev:int
Branch id:uuid rev:int name:str slug:str zone:str hours:Window[] policy:Policy ordering:bool
Policy cutoffMin:int weekStart:int
Window weekday:int startMin:int endMin:int
Member id:uuid rev:int displayName:str role:employee|manager skills:uuid[] targetMin:int maxMin:int restMin:int permissions:str[] active:bool
Rule weekday?:int day?:date startMin:int endMin:int kind:allow|deny|prefer|avoid templateId?:uuid templateRev?:int
Period id:uuid rev:int from:date until:date defaultOpen:bool confirmed:bool rules:Rule[]
Need skillId:uuid qty:int
Template id:uuid rev:int label:str weekday:int from:date until:date startMin:int endMin:int nextDay:bool breakMin:int needs:Need[]
Leave id:uuid rev:int person:uuid start:date-time end:date-time state:pending|approved|rejected
Slot id:uuid skill:uuid start:date-time end:date-time locked:bool person?:uuid diagnosis?:json
Schedule id:uuid rev:int week:date state:draft|published|archived inputRev:int slots:Slot[] score?:int[]
Candidate person:uuid minutesAfter:int reasons:str[] score?:int[]
Job id:uuid state:queued|running|done|failed result?:json
Offer id:uuid slot:uuid expires:date-time state:str
Entry id:uuid rev:int person:uuid start:date-time end?:date-time netMin?:int state:str
Option id:uuid name:str price:int
Group id:uuid name:str min:int max:int choices:Option[]
Item id:uuid name:str description:str image?:uri tags:str[] state:available|unavailable|hidden station:str variants:Option[] groups:Group[]
Category id:uuid name:str position:int layout:list|grid items:Item[]
Menu id:uuid rev:int name:str windows:Window[] theme:json categories:Category[]
Line variant:uuid options:uuid[] qty:int note?:str
ReceiptLine name:str options:str[] unitPrice:int qty:int note?:str
Order id:uuid rev:int table:str state:str payment:str total:int currency:str lines:ReceiptLine[]
Table id:uuid label:str active:bool
Correction id:uuid rev:int entry:uuid before:json proposed:json reason:str state:str
Refund id:uuid rev:int payment:uuid state:str reason:str
Notice id:uuid body:json seen:bool
Change id:uuid day:date kind:closed|extra|reopen|replace template?:Template
Skill id:uuid name:str""".splitlines():
 n,f=line.split(' ',1);schemas[n]=shape(f)
for line in """S POST /organizations Branch name:str branchName:str slug:str zone:str
S POST /invites/accept Resource token:str
S GET /me/branches Branch[]
M GET settings Branch
M GET corrections Correction[]
M GET prints Print[]
M GET refunds Refund[]
M POST refunds/{id}/confirm Refund reference:str
M GET reports/reconciliation Order[]
M PUT settings Branch name:str hours:Window[] policy:Policy ordering:bool
M POST invites Resource role:manager|employee email:str
M GET team Member[]
M PATCH team/{id} Member skills?:uuid[] permissions?:str[] targetMin?:int maxMin?:int restMin?:int active?:bool
E GET skills Skill[]
M POST skills Skill name:str
E GET templates Template[]
M POST templates Template @Template
M PUT templates/{id} Template @Template
M POST exceptions Change @Change
M GET exceptions Change[]
E GET me/availability Period[]
E POST me/availability Period @Period
E PUT me/availability/{id} Period @Period
M GET team/{id}/availability Period[]
M POST reminders Job members:uuid[] week:date
E POST leaves Leave start:date-time end:date-time reason?:str
E GET leaves Leave[]
M POST leaves/{id}/decision Leave decision:approve|reject reason?:str
M POST schedules/generate Job week:date base?:uuid lockedSlots:uuid[]
M GET jobs/{id} Job
M GET schedules Schedule[]
M GET schedules/{id} Schedule
M PATCH schedules/{id}/slots/{slot} Schedule person?:uuid locked:bool
M POST schedules/{id}/publish Schedule allowGaps:bool
E GET me/shifts Slot[]
M GET slots/{id}/candidates Candidate[]
M POST slots/{id}/offers Offer[] people:uuid[] expires:date-time
E GET me/offers Offer[]
E POST offers/{id}/reply Offer accept:bool
E GET me/notices Notice[]
E POST me/notices/{id}/read Notice
E POST clock Entry action:in|breakStart|breakEnd|out slot?:uuid
E GET attendance Entry[]
E POST attendance/{id}/corrections Resource start:date-time end:date-time reason:str
M POST corrections/{id}/decision Entry decision:approve|reject reason:str
M POST attendance/{id}/approve Entry
M GET reports/time.csv csv
M GET reports/sales.csv csv
M GET menus Menu[]
M POST menus Menu @Menu
M PUT menus/{id} Menu @Menu
M POST menus/{id}/publish Menu
O PATCH items/{id} Resource state:available|unavailable|hidden
M POST menus/{id}/prices Menu preview:bool prices:Option[]
M GET tables Table[]
M POST tables Resource label:str
M POST tables/{id}/rotate Resource
M PATCH tables/{id} Table active:bool
P GET /public/{slug}/menu Menu[]
P POST /public/{slug}/visit Table code:str
G POST /checkout Order lines:Line[] expectedTotal:int menuRevs:Resource[]
G GET /orders/{id} Order
G POST /orders/{id}/pay Redirect
P POST /payments/{provider}/callback Resource reference:str status:str
O GET orders Order[]
O POST orders/{id}/transition Order next:accepted|preparing|ready|served|cancelled reason?:str
M POST orders/{id}/refund Resource reason:str
O POST orders/{id}/print Print kind:str duplicate:bool
O PATCH prints/{id} Resource state:opened|confirmed|failed""".splitlines():
 role,m,path,out,*body=line.split()
 if not path.startswith('/'):path='/branches/{branch}/'+path
 params=[dict(name=k,**{'in':'path'},required=True,schema=typ('str' if k in ['slug','provider'] else 'uuid')) for k in re.findall(r'{(\w+)}',path)]
 def param(k,where,t,req):params.append(dict(name=k,**{'in':where},required=req,schema=typ(t)))
 if m!='GET' and role!='P':param('Idempotency-Key','header','uuid',True)
 if m in ['PATCH','PUT'] or path.endswith(('/decision','/publish','/transition','/prices','/approve','/confirm')):param('If-Match','header','str',True)
 if out=='csv' or (m=='GET' and out in ['Entry[]','Slot[]','Schedule[]','Order[]']):
  for k in ['from','until']:param(k,'query','date',True)
 op=dict(tags=[role],operationId=m.lower()+'_'+re.sub('[^a-zA-Z0-9]+','_',path).strip('_'),parameters=params,security=[] if role=='P' else [{'guest' if role=='G' else 'session':[]}],responses={})
 if body:op['requestBody']=dict(required=True,content={'application/json':{'schema':typ(body[0][1:]) if body[0].startswith('@') else shape(' '.join(body))}})
 for status,model in [('202' if out=='Job' and m=='POST' else '200',out),('default','Error')]:
  op['responses'][status]=dict(description=model,content={'text/csv' if model=='csv' else 'application/json':{'schema':typ(model)}})
 obj['paths'].setdefault(path,{})[m.lower()]=op
schemas['Redirect']=shape('attempt:uuid url:uri')
schemas['Print']=shape('id:uuid payload:json copyNo:int')
schemas['Qr']=shape('id:uuid url:uri')
for path,methods in obj['paths'].items():
 if path.endswith(('/tables','/rotate')):methods['post']['responses']['200']['content']['application/json']['schema']=typ('Qr')
with open('openapi.yaml','w') as f:yaml.safe_dump(obj,f,sort_keys=False)
x=yaml.safe_load(open('openapi.yaml'));assert set(re.findall(r'#/components/schemas/(\w+)',str(x)))<=schemas.keys()
print(len(obj['paths']),sum(map(len,obj['paths'].values())),len(schemas))
