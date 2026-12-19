import json
from pathlib import Path
read=lambda x:Path(x).read_text()
D=[x.split('|') for x in read('screens').splitlines()]
F=[x.split('|') for x in read('flows').splitlines()]
G=[x.strip().splitlines() for x in read('guide').split('\n#\n')]
for d in D:
 if d[0]=='مدیر' and d[3]!='/setup':d[3]=('/manage/[branch]'+d[3]).rstrip('/')
 if d[0]=='کارمند' and d[3]!='/invites/accept':d[3]=('/me'+d[3]).rstrip('/')
for r,n,l,h in F:assert all(D[int(i)][0]==r for i in l.split())
head='''<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>طراحی تجربهٔ کافه</title><style>'''+read('ux/tokens.css')+'''
*{box-sizing:border-box}body{margin:0;color:var(--ink);font:var(--body);background:var(--bg)}h1,h2,h3,p{margin:0 0 10px}h1{font:var(--display)}h2{font:var(--title)}small,code{font-size:12px;color:var(--muted)}code{display:block;direction:ltr;text-align:right;overflow-wrap:anywhere;line-height:1.55}header,footer,.row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}header{background:#123d32;color:white;padding:22px 5%}header small{color:#c1dfd3}main{max-width:1190px;margin:auto;padding:28px 18px}button,select{font:var(--label);background:white;color:var(--ink);border:1px solid var(--line);border-radius:11px;min-height:44px;padding:8px 14px;cursor:pointer;max-width:100%}button.active,.primary{background:var(--action);color:white;border-color:transparent}button:hover{box-shadow:0 0 0 2px #8fbbad}button:focus-visible,select:focus-visible{outline:3px solid var(--focus);outline-offset:3px}button:disabled{opacity:.5;cursor:default}nav{display:flex;flex-wrap:wrap;gap:6px}article,.card{background:white;border:1px solid var(--line);border-radius:18px;padding:22px;margin-top:16px}.box{padding:14px 16px;border-radius:12px;background:var(--tint);margin:14px 0}.warn{background:var(--warning-bg);color:var(--warning)}.sw{padding:20px;flex:1;border-radius:12px;min-width:120px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}.block{padding:11px 0;border-bottom:1px solid var(--line)}.block:last-child{border:0}.mock{background:var(--bg);border-radius:20px;padding:20px;margin-top:16px;border:1px solid var(--line)}.hero{background:var(--action);color:white;padding:21px;border-radius:16px;margin-top:15px}.hero small{color:#fff}.hero b{display:block;font:var(--display)}.mock button{width:100%;margin-top:12px}.mock .card{padding:14px}.mock .row{font-size:14px}.cup{width:92px;height:92px;border-radius:18px;background:radial-gradient(circle,#fff6db 0 8%,#bb7743 9% 25%,#fdf4dd 26% 32%,#8d4c29 33% 34%,#ecdac6 35% 51%,#e0c3a6 52%);float:left;margin-right:8px}progress{width:100%;accent-color:var(--action)}.page{background:white;padding:16mm;width:210mm;height:296mm;break-after:page;position:relative}.page footer{position:absolute;bottom:10mm;right:16mm;left:16mm;color:var(--muted);font-size:12px}.page h1{border-top:5px solid var(--action);padding-top:12px}.page article{margin-top:12px;padding:11px 15px;break-inside:avoid}.page article p{margin:3px 0}.page article b{color:var(--action)}.page article code{font-size:11px}.page{font-size:13px;line-height:1.85}.page .block{padding:14px 0}.page h3{margin:0}.page .box{margin:6px 0;padding:7px}.page .block p{margin:4px 0}@page{size:A4;margin:0}@media(max-width:740px){.grid{grid-template-columns:1fr}main{padding:15px}article{padding:15px}button{padding:8px 10px}h1{font-size:23px}}*{print-color-adjust:exact}</style>'''
def details(g):
 return ''.join('<div class="block"><h3>'+a+'</h3><p>'+b+'</p></div>' for a,b in (s.split('|') for s in g[1:]))
sw='<div class="row">'+''.join(f'<div class="sw" style="background:{c};color:white">{n}<br>{c}</div>' for n,c in [('متن','#192E29'),('اقدام','#126047'),('مشتری','#813F25'),('هشدار','#874400'),('خطا','#A12B36')])+'</div>'
roles=['مدیر','کارمند','مشتری']
pages=[]
def page(title,body):
 pages.append(f'<section class="page"><small>طراحی تجربهٔ کافه　 /　 سیستم طراحی و معماری رابط</small><h1>{title}</h1>{body}<footer><span>نسخهٔ ۱　 •　 پیشنهاد طراحی</span><span>{len(pages)+1:02}</span></footer></section>')
page('سه مسیر برای یک کافه', '''<div class="hero"><small>راهنمای محصول و رابط کاربری</small><b>۴۴ نما　 /　 ۱۸ جریان کاربری</b>مدیر، کارمند و مشتری در یک برنامهٔ فارسی راست‌به‌چپ</div><article><h2>مدیر　 /　 ۲۵ نما</h2>مرکز کار مدیر «امروز» است. از این صفحه به جای خالی، کارکرد ناقص و سفارش معطل می‌رسد. بررسی هفته و تغییرات گسترده برای دسکتاپ و مدیریت صف برای تبلت طراحی شده است.</article><article><h2>کارمند　 /　 ۱۲ نما</h2>در صفحهٔ اول یک تصمیم دیده می‌شود. در زمان کار، ثبت رویداد بعدی و خارج از آن، مشاهدهٔ نوبت بعد یا تکمیل زمان‌های حضور.</article><article><h2>مشتری　 /　 ۷ نما</h2>مهمان با تأیید میز وارد منو می‌شود و بدون حساب کاربری سفارش را تا تحویل پیگیری می‌کند. مسیر پرداخت از مسیر سفارش جداست.</article><div class="box">راهنمای استفاده　 •　 ابتدا ناوبری و قواعد مشترک را بخوانید. سپس در هر نقش، مسیر صفحه، محتوای لازم، اقدام اصلی، حالت جایگزین و نام قطعات را بررسی کنید. جریان‌ها ترتیب حرکت بین صفحات را نشان می‌دهند.</div><p>مبنای طراحی PRD نسخهٔ ۰٫۱ و قرارداد فنی نسخهٔ ۱ است. نام قطعات و مسیرهای رابط پیشنهاد پیاده‌سازی هستند. مسیرها URL صفحه‌اند و با endpointهای API متفاوت‌اند.</p>'''+sw)
for i,g in enumerate(G):page(g[0],(sw if i==1 else '')+details(g))
for role in roles:
 data=[d for d in D if d[0]==role]
 for k in range(0,len(data),4):
  s=''
  for r,b,n,u,c,a,e,w in data[k:k+4]:
   s+=f'<article><div class="row"><h3>{n}</h3><small>{b}</small></div><code>{u}</code><p>{c}</p><p><b>اقدام اصلی　</b>{a}</p><p>↳ {e}</p><code>{w}</code></article>'
  page('نقشهٔ صفحات　 /　 '+role,s)
 f=[x for x in F if x[0]==role]
 for k in range(0,len(f),5):
  s=''
  for r,n,ids,desc in f[k:k+5]:
   seq=' ← '.join(D[int(i)][2] for i in ids.split())
   s+=f'<article><h3>{n}</h3><div class="box">{seq}</div>{desc}</article>'
  page('جریان‌های کاربری　 /　 '+role,s)
Path('print.html').write_text(head+''.join(pages))
Path('ux/UX-Atlas.html').write_text(head+read('atlas').replace('DATA_JSON',json.dumps([D,F,roles],ensure_ascii=False)).replace('GUIDE_HTML',sw+''.join('<article><h2>'+g[0]+'</h2>'+details(g)+'</article>' for g in G)))
