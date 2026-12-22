# The soundtrack: the app renders each piece offline, as Play mode plays it. python3 render_audio.py
import asyncio,base64,os
URL=os.environ.get('CADENZA_URL','http://localhost:5230/')
from playwright.async_api import async_playwright
JOBS=[('rach-prelude-film',14),('bach-minuet-g',9),('schumann-happy-farmer',9),('fur-elise-full',14),('mozart-alla-turca',38),('debussy-clair-de-lune',10)]
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(args=['--mute-audio','--autoplay-policy=no-user-gesture-required'])
    pg=await b.new_page(); await pg.goto(URL+'?render=song'); await pg.wait_for_function('()=>!!window.cadenzaRenderSong',timeout=60000)
    for id,s in JOBS:
      r=await pg.evaluate("([i,s])=>window.cadenzaRenderSong(i,2,s)",[id,s]); open(f'audio/{id}.wav','wb').write(base64.b64decode(r['wav'])); print(id,r['seconds'],r['notes'],round(r['peak'],3))
    await b.close()
asyncio.run(main())
