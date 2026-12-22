# Film the app frame by frame. python3 cap.py <take>[,<take>] [--still t1,t2,...]   (times in seconds from the take's start)
import asyncio,sys,json,subprocess,time,os
from playwright.async_api import async_playwright
W,H,S=1280,720,1.5; FPS=30
LANG='en'
STORE="localStorage.setItem('cadenza.settings.v3',JSON.stringify({quality:'%s',lang:'%s'}));"
class Cam:
  def __init__(s,pg): s.pg=pg; s.ev=pg.evaluate
  async def boot(s,rich=True,quality='low',lang='en',url=os.environ.get('CADENZA_URL','http://localhost:5230/')):
    await s.pg.add_init_script(open('clock.js').read()); await s.pg.add_init_script(STORE%(quality,lang)+(getattr(s,'seed','')))
    await s.pg.goto(url); await s.pg.wait_for_timeout(2500); await s.pg.locator('.boot .btn.small').click(); await s.pg.wait_for_timeout(3000)
  async def freeze(s): await s.ev('()=>window.__freeze()')
  async def step(s,ms,sub=4): await s.ev('([a,b])=>window.__step(a,b)',[ms,sub])
  async def run(s,ms):
    while ms>0: d=min(33,ms); await s.step(d); ms-=d
  async def song(s,id,at,**o):
    opt=dict(hands='both',mode='fixed',fixedPct=1,speed=1,loop=None,accelerator=False,levelUpInLoop=False,metronome=False); opt.update(o)
    await s.ev("([id,o])=>{const{game,app}=window.cadenza;const song=app.get().songs.find(s=>s.id===id);window.__p=game.playSong({song,...o})}",[id,opt])
    for _ in range(600):
      await s.step(33); 
      if await s.ev("()=>{const m=window.cadenza.game.controller;return !!(m&&m.kind==='learn'&&m.notes&&m.songHeard)}"): break
      await s.pg.wait_for_timeout(30)
    await s.to(at)
  async def to(s,at):
    for _ in range(4000):
      t=await s.ev("()=>window.cadenza.game.controller.songHeard(window.__now())")
      d=(at-t)*1000
      if d<=0.5: break
      await s.step(min(33,d))
    s.t=t
  async def frame(s): 
    await s.ev('()=>window.__settle()'); return await s.pg.screenshot(type='jpeg',quality=92)
from takes import TAKES
async def main():
  names=sys.argv[1].split(','); still=[float(x) for x in sys.argv[3].split(',')] if len(sys.argv)>3 and sys.argv[2]=='--still' else None
  async with async_playwright() as p:
    b=await p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--mute-audio','--autoplay-policy=no-user-gesture-required','--hide-scrollbars'])
    for n in names:
      T=TAKES[n]; v=T.get('view') or (W,H,S); cx=await b.new_context(viewport={'width':v[0],'height':v[1]},device_scale_factor=v[2]); pg=await cx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)[:200]))
      c=Cam(pg); t0=time.time(); await T['setup'](c); await c.ev("()=>window.cadenza.game.stage.setQuality('high')"); await c.step(0.01); print(n,'ready',round(time.time()-t0,1),flush=True); t0=time.time()
      N=round(T['len']*FPS)
      if still is None:
        tmp=f'takes/{n}.part.mp4'
        ff=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','image2pipe','-c:v','mjpeg','-framerate','30','-i','-','-vf','crop=trunc(iw/2)*2:trunc(ih/2)*2:0:0,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p','-c:v','libx264','-preset','veryfast','-crf','12',tmp],stdin=subprocess.PIPE)
      for i in range(N):
        want=still is None or any(abs(i/FPS-x)<0.5/FPS for x in still)
        if T.get('each'): await T['each'](c,i/FPS)
        if want:
          j=await c.frame()
          if still is None: ff.stdin.write(j)
          else: open(f'test/{n}-{i/FPS:.2f}.jpg','wb').write(j)
        await c.step(1000/FPS)
        if still and i/FPS>max(still): break
      if still is None:
        ff.stdin.close(); 
        if ff.wait()==0: os.rename(tmp,f'takes/{n}.mp4')
      print(n,'frames',i+1,'s/frame',round((time.time()-t0)/(i+1),3),errs,flush=True); await cx.close()
    await b.close()
if __name__=='__main__': asyncio.run(main())
