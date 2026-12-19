from pathlib import Path
sql=['BEGIN;','CREATE EXTENSION IF NOT EXISTS btree_gist;',"""CREATE TABLE accounts(id uuid PRIMARY KEY, subject text UNIQUE NOT NULL, display_name text NOT NULL);
CREATE TABLE organizations(id uuid PRIMARY KEY, name text NOT NULL);"""]
tables={}
def t(n,fields,refs='',extra='',scope=True):
 c=['org uuid NOT NULL REFERENCES organizations','id uuid NOT NULL','created_at timestamptz NOT NULL DEFAULT now()','rev bigint NOT NULL DEFAULT 1','PRIMARY KEY(org,id)']
 if scope:c+=['branch uuid NOT NULL','FOREIGN KEY(org,branch) REFERENCES branches(org,id)','UNIQUE(org,branch,id)']
 for f in fields.split(','):
  if f:c+=[f.replace('?','')+('' if '?' in f else ' NOT NULL')]
 for r in refs.split():
  k,target=r.replace('?','').split(':')
  p='org,branch,' if tables[target] else 'org,'
  c+=[k+' uuid'+('' if '?' in r else ' NOT NULL'),f'FOREIGN KEY({p}{k}) REFERENCES {target}({p}id)']
 if extra:c+=[extra]
 tables[n]=scope
 sql.append('CREATE TABLE '+n+' (\n  '+',\n  '.join(c)+'\n);')
t('branches','name text,slug text,zone text,hours jsonb,policy jsonb,input_rev bigint DEFAULT 1,ordering boolean DEFAULT false',extra='UNIQUE(slug)',scope=False)
t('subscriptions','plan text,state text,until_at timestamptz',scope=False)
t('members','account uuid REFERENCES accounts,role text,permissions text[],active boolean DEFAULT true,target_min int,max_min int,rest_min int',extra="""UNIQUE(org,branch,account), CHECK(role IN ('manager','employee') AND target_min BETWEEN 0 AND max_min AND rest_min>=0)""")
t('invites','email text,token_hash text UNIQUE,expires timestamptz,used_at timestamptz?,role text')
t('skills','name text',extra='UNIQUE(org,branch,name)')
t('qualifications','','person:members skill:skills','UNIQUE(org,branch,person,skill)')
t('templates','weekday int CHECK(weekday BETWEEN 0 AND 6),valid daterange,label text,starts time,ends time,next_day boolean,break_min int')
t('needs','qty int CHECK(qty>0)','template:templates skill:skills','UNIQUE(org,branch,template,skill)')
t('calendar_changes','day date,kind text,detail jsonb')
t('availability','valid daterange,default_open boolean,confirmed boolean','person:members','EXCLUDE USING gist(org WITH =,branch WITH =,person WITH =,valid WITH &&) WHERE (confirmed)')
t('rules','weekday int?,day date?,start_min int,end_min int,kind text,template_rev bigint?','period:availability template?:templates','CHECK((weekday IS NULL) <> (day IS NULL)), CHECK(start_min>=0 AND start_min<end_min AND end_min<=1440)')
t('leaves','span tstzrange,state text,reason text?','person:members reviewer?:members')
t('weeks','first_day date','', 'UNIQUE(org,branch,first_day)')
t('schedules','state text,input_rev bigint,base_rev bigint,score jsonb?,snapshot jsonb','week:weeks')
t('shifts','origin uuid,span tstzrange,break_min int,label text','schedule:schedules template?:templates','UNIQUE(org,branch,schedule,origin), CHECK(NOT isempty(span) AND lower(span)<upper(span) AND break_min>=0)')
t('slots','ordinal int,locked boolean DEFAULT false,diagnosis jsonb?','shift:shifts skill:skills person?:members','UNIQUE(org,branch,shift,skill,ordinal), CHECK(NOT locked OR person IS NOT NULL)')
t('bookings','span tstzrange,blocking tstzrange','slot:slots person:members','UNIQUE(org,branch,slot), CHECK(blocking @> span), EXCLUDE USING gist(org WITH =,branch WITH =,person WITH =,blocking WITH &&)')
t('offers','state text,expires timestamptz','slot:slots person:members')
t('attendance','started timestamptz,ended timestamptz?,state text','person:members slot?:slots','CHECK(ended>started), EXCLUDE USING gist(org WITH =,branch WITH =,person WITH =,tstzrange(started,ended) WITH &&)')
t('breaks','started timestamptz,ended timestamptz?','entry:attendance','CHECK(ended>started), EXCLUDE USING gist(org WITH =,branch WITH =,entry WITH =,tstzrange(started,ended) WITH &&)')
t('corrections','before_data jsonb,proposed jsonb,state text,reason text','entry:attendance reviewer?:members')
t('menus','name text,state text,windows jsonb,theme jsonb')
t('categories','name text,position int,layout text','menu:menus')
t('items','name text,description text,image_url text?,tags text[],state text,station text','category:categories')
t('variants','name text,price bigint CHECK(price>=0)','item:items')
t('option_groups','name text,min_qty int,max_qty int','item:items','CHECK(min_qty BETWEEN 0 AND max_qty)')
t('modifiers','name text,price bigint CHECK(price>=0)','grp:option_groups')
t('cafe_tables','label text,code_hash text UNIQUE,active boolean')
t('orders','guest_hash text,state text,total bigint CHECK(total>=0),currency text,business_day date,table_label text','desk:cafe_tables')
t('order_lines','snapshot jsonb,qty int CHECK(qty>0),unit_price bigint CHECK(unit_price>=0),note text?','purchase:orders variant:variants')
t('payments','provider text,merchant_ref uuid UNIQUE,provider_ref text?,amount bigint CHECK(amount>0),currency text,state text','purchase:orders','UNIQUE(provider,provider_ref)')
t('refunds','state text,reason text,external_ref text?','payment:payments','UNIQUE(org,branch,payment)')
t('print_jobs','kind text,state text,copy_no int,payload jsonb','purchase:orders operator_id:members','UNIQUE(org,branch,purchase,kind,copy_no)')
t('jobs','kind text,payload jsonb,state text,run_at timestamptz,lease_until timestamptz?,attempts int DEFAULT 0,dedupe text,result jsonb?',extra='UNIQUE(org,branch,dedupe)')
t('notifications','body jsonb,seen_at timestamptz?','person:members')
t('audit_log','actor text,action text,entity uuid,detail jsonb')
t('requests','principal text,route text,key_value text,digest text,response jsonb,expires timestamptz',extra='UNIQUE(org,branch,principal,route,key_value)')
sql+=["""CREATE UNIQUE INDEX current_schedule ON schedules(org,branch,week) WHERE state='published';
CREATE UNIQUE INDEX live_payment ON payments(org,branch,purchase) WHERE state IN ('pending','unknown','paid');
CREATE INDEX ready_jobs ON jobs(state,run_at);
CREATE INDEX order_queue ON orders(org,branch,state,created_at);
CREATE INDEX leave_lookup ON leaves USING gist(org,branch,person,span);
CREATE INDEX shift_lookup ON shifts(org,branch,schedule);
CREATE INDEX offer_lookup ON offers(org,branch,person,state);
COMMIT;"""]
Path('schema.sql').write_text('\n\n'.join(sql))
