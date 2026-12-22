from cap_bot import BOT
import json
from timeline import FR,FPS,RB
LEN={n:(b-a+2)/FPS for n,a,b,_,_ in FR}
TAKES={}
WIDE=(1528,720,1920/1528)
def add(name,setup,each=None,view=None): TAKES[name]={'setup':setup,'len':LEN.get(name,2.1),'each':each,'view':view}
# the player in the film: everything before the Minuet is done, and a week of practice
DONE="keyboard alphabet hands first-piece two-hands beat values piece-twinkle rests staff intervals piece-mary-lamb piece-frere-jacques accidentals dynamics scales chords piece-the-saints piece-amazing-grace minor-scales piece-uskudar inversions piece-paper-boats piece-night-train piece-hanon-1 piece-amber-hour".split()
SEED="localStorage.setItem('cadenza.lessons.v1',JSON.stringify({done:%s,at:{'piece-minuet':2}}));(()=>{const d={};[14,0,22,18,9,26,12].forEach((m,i)=>{const x=new Date();x.setDate(x.getDate()-6+i);d[x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')]=m*60});localStorage.setItem('cadenza.practice.v1',JSON.stringify({days:d,notes:6214,last:null}))})();"%json.dumps(DONE).replace('"',"'")
async def up(c,seed=SEED): c.seed=seed; await c.boot(); await c.freeze(); await c.ev(BOT)
def song(id,a,**o):
  async def f(c): await up(c); await c.song(id,a,**o)
  add(id,f)

def song(id,a,name=None,**o):
  async def f(c): await up(c); await c.song(id,a,**o)
  add(name or id,f)
from timeline import MB
song('bach-minuet-g',2*MB,'minuet'); song('schumann-happy-farmer',1.875,'farmer'); song('fur-elise-full',0.9091); song('mozart-alla-turca',0.5172); song('debussy-clair-de-lune',0.12,'clair')
inj=lambda c,m,v,on: c.ev(f"()=>window.cadenza.inject({m},{v},{'true' if on else 'false'})")
def keys(evts,extra=None):  # (t on, t off, midi, velocity), in the picture's own time
  st={}
  async def each(c,t):
    for i,(a,b,m,v) in enumerate(evts):
      if t>=a-.5/FPS and st.get(i) is None: st[i]=1; await inj(c,m,v,True)
      if t>=b-.5/FPS and st.get(i)==1: st[i]=2; await inj(c,m,0,False)
    if extra: await extra(c,t)
  return each
async def go(c,s,ms=1500): await c.ev("s=>window.cadenza.game.go(s)",s); await c.run(ms); await c.pg.wait_for_timeout(400)
ease=lambda x: (lambda x: x*x*(3-2*x))(max(0,min(1,x)))
# the Minuet's lesson: its step "Five fingers on G" is bars 1 and 2, note for note
Q=MB/3
async def lesson(c):
  await up(c); await c.ev("()=>{window.cadenza.game.go('lessons');window.cadenza.game.startLesson('piece-minuet',2)}"); await c.run(1700)
add('lesson',lesson,keys([(a*Q,(a+d*.9)*Q,m,78) for a,d,m in [(0,1,74),(1,.5,67),(1.5,.5,69),(2,.5,71),(2.5,.5,72),(3,1,74),(4,1,67),(5,1,67)]]))
def scroller(sel,y0,y1,start=0.12,dur=1.8):
  async def each(c,t): await c.ev("([s,y])=>{const e=document.querySelector(s);if(e)e.scrollTop=y}",[sel,y0+(y1-y0)*ease((t-start)/dur)])
  return each
async def lib(c):
  await up(c); await go(c,'songs'); await c.ev("()=>window.cadenza.app.set({selected:'debussy-clair-de-lune'})"); await c.ev("()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Classical').click()"); await c.run(600)
add('library',lib,scroller('.song-list',0,1500),WIDE)
async def home(c): await up(c); await go(c,'home')
async def push(c,t): await c.ev("k=>{const e=document.querySelector('.home');e.style.transformOrigin='72% 18%';e.style.transform=`scale(${k})`}",1.0+0.06*ease(t/2.3))
add('home',home,push,WIDE)
async def less(c): await up(c); await go(c,'lessons')
add('lessons',less,scroller('.lesson-list',1500,2350),WIDE)
async def imp(c):
  c.seed=SEED; await c.boot(); await c.ev("()=>window.cadenza.game.go('songs')"); await c.pg.wait_for_timeout(500)
  await c.pg.locator('input[type=file]').first.set_input_files('Gymnopedie No 3.mid'); await c.pg.wait_for_timeout(1200); await c.freeze(); await c.run(300)
add('import',imp,None,WIDE)
async def res(c):
  await up(c); await c.ev('()=>{window.__careless=1}'); await c.song('bach-minuet-g',50.0)
  for _ in range(400):
    await c.step(33)
    if await c.ev("()=>window.cadenza.app.get().screen")=='results': break
  await c.pg.wait_for_timeout(300); await c.run(100)
add('results',res,None,WIDE)
async def riff(c): await up(c); await c.song('mozart-alla-turca',34.5); await c.ev("()=>window.cadenza.app.set({overlay:'riff'})"); await c.run(700)
did={}
async def riffeach(c,t):
  for i,(a,js) in enumerate([(RB*.5,"document.querySelectorAll('.riff-strip button')[4].click()"),(RB,"document.querySelectorAll('.riff-strip button')[5].click()"),
    (RB*1.5,"(()=>{const r=document.querySelector('.riff input[type=range]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(r,'0.6');r.dispatchEvent(new Event('input',{bubbles:true}));r.dispatchEvent(new Event('change',{bubbles:true}))})()")]):
    if t>=a and i not in did: did[i]=1; await c.ev('()=>{'+js+'}')
add('riff',riff,riffeach,WIDE)
async def hunt(c):
  await up(c); await go(c,'arcade',400); await c.ev("()=>window.cadenza.game.startArcade('notehunt',{tier:'staff'})"); await c.run(8000)
hs={}
async def hunteach(c,t):
  for i,a in enumerate([0.1,RB*.5,RB]):
    if t>=a-.5/FPS and i not in hs:
      hs[i]=1; await c.ev("()=>{const a=window.cadenza.game.arcade();const t=[...(a.targets||[])].sort((x,y)=>y.z-x.z)[0];if(t){window.cadenza.inject(t.midi,85,true);setTimeout(()=>window.cadenza.inject(t.midi,0,false),350)}}")
add('notehunt',hunt,hunteach,WIDE)
async def tandem(c): await up(c); await go(c,'arcade',400); await c.ev("()=>window.cadenza.game.startArcade('tandem',{rung:3})"); await c.run(8600)
add('tandem',tandem)
