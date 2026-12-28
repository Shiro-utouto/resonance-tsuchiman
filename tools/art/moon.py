"""月の満ち欠けを描く（numpy と Pillow だけ。写真やほかの人の素材は使っていない）
使い方: python moon.py 置き場   → 透明な moon-far/near/soon/hit/none.webp と cloud.webp、見比べ用の sheet.png
描き直すと .github/workflows/moon.yml が動き、できた絵を Actions から取れる"""
import sys
import numpy as np
from PIL import Image
OUT = sys.argv[1]
S=440; R=S*.40
rng=np.random.default_rng(7)
def noise(n,cells,seed):
    r=np.random.default_rng(seed); g=r.random((cells+3,cells+3)).astype('f4')
    im=Image.fromarray(g).resize((n*(cells+3)//cells,)*2,Image.BICUBIC); return np.asarray(im)[:n,:n]*2-1
def fbm(n,c,seed,o=5,g=.55):
    a=np.zeros((n,n));k=1;t=0
    for i in range(o): a+=k*noise(n,c*2**i,seed+i);t+=k;k*=g
    return a/t
yy,xx=np.mgrid[0:S,0:S]; X=(xx-S/2+.5)/R; Y=-(yy-S/2+.5)/R; r2=X*X+Y*Y
Z=np.sqrt(np.clip(1-r2,0,1)); disc=np.clip((1-np.sqrt(r2))*R+.5,0,1)
wx=X+.09*fbm(S,5,11)+.03*fbm(S,18,31); wy=Y+.09*fbm(S,5,51)+.03*fbm(S,18,71)
def blob(x,y,a,b,s=.16):
    d=np.sqrt(((wx-x)/a)**2+((wy-y)/b)**2); return 1/(1+np.exp((d-1)/s))
# 月の海
MARE=[(-.27,.50,.33,.29,1),(.27,.46,.20,.18,1),(.45,.17,.25,.18,1),(.80,.29,.075,.11,1),(.71,-.06,.13,.19,.9),(.52,-.27,.10,.11,.9),
 (-.24,-.33,.23,.17,.85),(-.60,-.40,.12,.13,.95),(-.68,.16,.24,.40,.9),(-.42,-.08,.26,.16,.8),(.05,.24,.10,.08,.7),(.02,.83,.42,.05,.6),(-.1,.775,.05,.028,.9)]
m=np.zeros((S,S))
for x,y,a,b,w in MARE: m=np.maximum(m,w*blob(x,y,a,b))
alb=.93+.07*fbm(S,9,91)+.05*fbm(S,34,131,4); alb=alb*(1-.42*m*(1+.25*fbm(S,12,171)))
def ray(cx,cy,L,k,amp):
    global alb
    dx,dy=X-cx,Y-cy; d=np.hypot(dx,dy); th=np.arctan2(dy,dx); rr=np.random.default_rng(int(abs(cx)*999)+3)
    s=sum(np.exp(-((np.angle(np.exp(1j*(th-t))))/w)**2)*np.exp(-d/(L*l)) for t,w,l in zip(rr.uniform(-np.pi,np.pi,k),rr.uniform(.025,.07,k),rr.uniform(.5,1.2,k)))
    alb=alb+amp*(np.clip(s,0,1.2)*(d>.02)+1.1*np.exp(-(d/(L*.13))**2))
ray(-.14,-.68,.55,13,.17); ray(-.33,.165,.20,9,.17); ray(-.60,.14,.13,7,.13); ray(-.68,.40,.10,5,.16)
h=.010*fbm(S,30,211,4)*(1-.7*m)
def crater(cx,cy,q):
    global h
    cz=np.sqrt(max(0,1-cx*cx-cy*cy)); d=np.sqrt((X-cx)**2+(Y-cy)**2+(Z-cz)**2)/q
    h=h+q*(np.where(d<1,.26*(d*d-1),0)+.13*np.exp(-((d-1)/.22)**2))
for _ in range(230):
    a=rng.uniform(0,2*np.pi);u=np.sqrt(rng.random())*.97;x,y=u*np.cos(a),u*np.sin(a);ix,iy=int(S/2+x*R),int(S/2-y*R)
    if rng.random()<m[iy,ix]*.85: continue
    crater(x,y,min(.062,.013*rng.random()**-.5))
for c in [(-.14,-.68,.05),(-.33,.165,.055),(.0,-.16,.075),(-.02,-.25,.06),(-.05,-.85,.10),(.42,-.2,.05)]: crater(*c)
gy,gx=np.gradient(h*R); N=np.dstack([X-gx*1.0,Y+gy*1.0,Z+1e-3]); N/=np.linalg.norm(N,axis=2,keepdims=True)
def moon(deg,blood=False):   # 0=新月 90=上弦 180=満月
    p=np.radians(deg); L=np.array([np.sin(p),0,-np.cos(p)])
    raw=X*L[0]+Z*L[2]; nl=N@L; t=np.clip((raw+.04)/.16,0,1); t=t*t*(3-2*t)
    lit=t*np.clip(nl*1.0+.12,0,1)**.55
    if deg>170: lit=np.clip(.80+.24*(nl-raw)*2.2+.16*Z,0,1.1)
    a=alb*lit
    if blood: c=np.dstack([a**1.25*(.62+.22*Z),a**1.9*(.13+.07*Z),a**2*(.09+.03*Z)])
    else: c=np.dstack([a*1.0,a*.975,a*.915])
    c=c+np.dstack([.060*alb,.064*alb,.082*alb])*(1-t)[...,None]*(0 if blood else 1)
    return np.clip(c,0,1)
# ここから下は透明な絵にするための部分。下の絵の上に、上の絵を重ねる
def over(ca,aa,cb,ab):
    a=aa+ab*(1-aa); return np.where(a[...,None]>1e-6,(ca*aa[...,None]+cb*(ab*(1-aa))[...,None])/np.maximum(a,1e-6)[...,None],0),a
def full(c): return np.ones((S,S,3))*np.array(c)
def cloud(seed=5):
    f=fbm(S,3,seed,6,.55); f2=fbm(S,4,seed+40,6,.55)
    env=np.exp(-((Y+.06)/.74)**2)*np.exp(-(X/1.06)**4)
    a=np.clip((env*1.75+.80*f-.42)*1.7,0,.96)*np.clip((1.24-np.maximum(np.abs(X),np.abs(Y)))/.2,0,1); tone=np.clip(.25+.34*f2+.16*(Y+.25),.09,.58)
    return np.dstack([tone*1.03,tone*.98,tone*1.0]),a
def scene(k):
    d=np.sqrt(r2)
    if k=='none':
        a=np.abs(d-1)*R; th=(np.arctan2(Y,X)/(2*np.pi)*40)%1
        return full((.62,.55,.47)),np.clip(2.6-a,0,1)*(th<.5)
    s,c={'far':(.05,(.75,.78,.85)),'near':(.10,(.80,.82,.86)),'soon':(.17,(.95,.90,.78)),'hit':(.34,(.75,.10,.06))}[k]
    glow=np.exp(-np.clip(d-1,0,9)/.17)*s*np.clip((1.24-d)/.24,0,1)
    return over(moon({'far':48,'near':90,'soon':134,'hit':180}[k],k=='hit'),disc,full(c),glow)
ALL={f'moon-{k}':scene(k) for k in ['far','near','soon','hit','none']}; ALL['cloud']=cloud()
im={k:Image.fromarray((np.clip(np.dstack([c,a]),0,1)*255+.5).astype('u1'),'RGBA') for k,(c,a) in ALL.items()}
for k,i in im.items():
    i.save(f'{OUT}/{k}@2x.webp',quality=88,method=6)
    i.resize((208,208),Image.LANCZOS).save(f'{OUT}/{k}.webp',quality=86,method=6)
sheet=Image.new('RGB',(S*6,S),(21,15,16))
for n,k in enumerate(['moon-far','moon-near','moon-soon','moon-hit','moon-none','moon-soon']): sheet.paste(im[k],(S*n,0),im[k])
sheet.paste(im['cloud'],(S*5,0),im['cloud']); sheet.save(f'{OUT}/sheet.png')
