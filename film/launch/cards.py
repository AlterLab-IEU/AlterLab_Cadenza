# Draw the opening staff, the captions, the end card. python3 cards.py [preview]
import asyncio,subprocess,os,sys
from playwright.async_api import async_playwright
from timeline import FR,FPS,T0
X264=['-c:v','libx264','-preset','medium','-crf','15','-pix_fmt','yuv420p','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-r','30']
pre=len(sys.argv)>1
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1920,'height':1080}); await pg.goto('file://'+os.path.abspath('cards.html'))
    await pg.evaluate("()=>Promise.all(['italic 500 90px G','500 20px I','100px B'].map(f=>document.fonts.load(f,'Aşİ\\uE062\\uE262')))"); await pg.wait_for_timeout(300)
    async def clip(name,n,js,only=None):
      if only is not None:
        for f in only: await pg.evaluate(js(f)); await pg.screenshot(path=f'test/{name}-{f}.jpg',type='jpeg',quality=90)
        return
      tmp=f'scenes/{name}.part.mp4'
      ff=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','image2pipe','-c:v','mjpeg','-framerate','30','-i','-','-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p']+X264+[tmp],stdin=subprocess.PIPE)
      for f in range(n): await pg.evaluate(js(f)); ff.stdin.write(await pg.screenshot(type='jpeg',quality=95))
      ff.stdin.close(); assert ff.wait()==0; os.rename(tmp,f'scenes/{name}.mp4')
    n={a:(c-b_) for a,b_,c,_,_ in FR}
    await clip('open',n['open'],lambda f:f"()=>opening({f/FPS},{T0},[0,1.18,2.35])",[24,55,95,140] if pre else None)
    await clip('end',n['end'],lambda f:f"()=>ending({f/FPS})",[60] if pre else None)
    for name,_,_,c,m in FR:
      if c: await pg.evaluate("([c,m])=>band(c,m)",[c,m]); await pg.screenshot(path=f'scenes/cap-{name}.png',omit_background=True,clip={'x':0,'y':904,'width':1920,'height':176})
    await pg.evaluate('()=>line()'); await pg.screenshot(path='scenes/line.png',omit_background=True)
    await b.close()
if __name__=='__main__': asyncio.run(main())
