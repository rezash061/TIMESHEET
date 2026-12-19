from build import *
import ctypes as C,ctypes.util
P=C.c_void_p;I=C.c_int;B=C.c_char_p;Q=C.c_double
def lib(n):return C.CDLL(C.util.find_library(n))
ca=lib('cairo');pa=lib('pango-1.0');pc=lib('pangocairo-1.0')
def f(l,n,r,*a):
 v=getattr(l,n);v.argtypes=a;v.restype=r;return v
surf=f(ca,'cairo_pdf_surface_create',P,B,Q,Q)(b'ux/UX-Design.fa.pdf',595,842)
ctx=f(ca,'cairo_create',P,P)(surf)
la=f(pc,'pango_cairo_create_layout',P,P)(ctx)
def paint(c):f(ca,'cairo_set_source_rgb',None,P,Q,Q,Q)(ctx,*[int(c[i:i+2],16)/255 for i in [0,2,4]])
def rect(x,y,w,h,c):
 paint(c);f(ca,'cairo_rectangle',None,P,Q,Q,Q,Q)(ctx,x,y,w,h);f(ca,'cairo_fill',None,P)(ctx)
def txt(s,y,size=10,bold=False,c='192E29',x=44,w=507):
 font=('Noto Sans Arabic' if any('\u0600'<=i<='\u06ff' for i in s) else 'DejaVu Sans')+(' Bold' if bold else '')+' '+str(size)+'px'
 desc=f(pa,'pango_font_description_from_string',P,B)(font.encode());f(pa,'pango_layout_set_font_description',None,P,P)(la,desc)
 f(pa,'pango_layout_set_text',None,P,B,I)(la,s.encode(),-1)
 f(pa,'pango_layout_set_width',None,P,I)(la,w*1024)
 f(pa,'pango_layout_set_auto_dir',None,P,I)(la,0)
 f(pa,'pango_layout_set_alignment',None,P,I)(la,2)
 h=I();f(pa,'pango_layout_get_pixel_size',None,P,P,C.POINTER(I))(la,None,C.byref(h))
 paint(c);f(ca,'cairo_move_to',None,P,Q,Q)(ctx,x,y);f(pc,'pango_cairo_show_layout',None,P,P)(ctx,la)
 return y+h.value
num=0
def start(title):
 global num
 num+=1;rect(0,0,595,8,'126047');txt('طراحی تجربهٔ کافه    /    نسخهٔ ۱٫۱',26,10,True,'126047');txt(title,47,19,True);rect(44,791,507,1,'CBDCD5');txt('سیستم طراحی و معماری رابط کاربری      •      '+str(num).translate(str.maketrans('0123456789','۰۱۲۳۴۵۶۷۸۹')),798,9)
 return 98
def end(y):
 if y>790:print('overflow',num,y)
 f(ca,'cairo_show_page',None,P)(ctx)
y=start('سه مسیر برای یک کافه')
rect(44,105,507,142,'123D32');txt('۴۴ نما   /   ۱۸ جریان کاربری',131,23,True,'FFFFFF',60,470);txt('راهنمای طراحی رابط فارسی برای مدیر، کارمند و مشتری',188,13,False,'D8F4E3',60,470)
for a,b in [('مدیر    /    ۲۵ نما','از صفحهٔ امروز به جای خالی، کارکرد ناقص و سفارش معطل می‌رسد. چیدمان هفته برای دسکتاپ و مدیریت صف برای تبلت طراحی شده است.'),('کارمند    /    ۱۲ نما','در زمان کار، ثبت رویداد بعدی و خارج از آن، مشاهدهٔ شیفت بعد یا ثبت زمان‌های امکان حضور در اولویت است.'),('مشتری    /    ۷ نما','مهمان با تأیید میز وارد منو می‌شود و بدون حساب کاربری سفارش را تا تحویل پیگیری می‌کند. وضعیت مالی از مرحلهٔ سفارش جداست.'),('روش مطالعه','پس از قواعد مشترک، نقشهٔ صفحات هر نقش و جریان‌های آن آمده است. نشانی‌ها مسیر رابط کاربری‌اند. این سند بر پایهٔ نسخهٔ اول مشخصات فنی است.')]:
 y=txt(a,max(267,y),13,True,'126047');y=txt(b,y+2,11)+16
for j,col in enumerate(['192E29','126047','813F25','874400','A12B36']):
 rect(44+j*102,714,98,42,col);txt('#'+col,726,10,True,'FFFFFF',44+j*102,79)
end(y)
for g in G:
 y=start(g[0])
 for l in g[1:]:
  a,b=l.split('|');y=txt(a,y,12,True,'126047');y=txt(b,y+2,10)+10;rect(44,y,507,0.6,'DAE6E0');y+=10
 end(y)
for role in roles:
 data=[d for d in D if d[0]==role]
 for k in range(0,len(data),4):
  y=start('نقشهٔ صفحات    /    '+role)
  for r,b,n,u,c,a,e,w in data[k:k+4]:
   rect(44,y,507,32,'E3F3EB');y=txt(b+'    /    '+n,y+3,12,True,'126047',44,496)+7
   y=txt(u,y,9)+4;y=txt(c,y,10);y=txt('اقدام اصلی    •    '+a,y,10,True,'126047');y=txt('حالت جایگزین    •    '+e,y,9.5,False,'874400');y=txt(w,y+4,8,False,'50635D')+15
  end(y)
 ff=[x for x in F if x[0]==role]
 for k in range(0,len(ff),5):
  y=start('جریان‌های کاربری    /    '+role)
  for r,n,ids,desc in ff[k:k+5]:
   y=txt(n,y,12,True,'126047');y=txt('   ←   '.join(D[int(i)][2] for i in ids.split()),y,10,True);y=txt(desc,y,10)+14;rect(44,y,507,1,'DAE6E0');y+=10
  end(y)
f(ca,'cairo_surface_finish',None,P)(surf)
