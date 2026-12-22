# The MIDI file imported in the film: a Gymnopédie out of the app's own library, one track a hand.
import asyncio,mido,os
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(); pg=await b.new_page(); await pg.goto(os.environ.get('CADENZA_URL','http://localhost:5230/')); await pg.wait_for_function('()=>!!window.cadenza')
    N=await pg.evaluate("()=>{const s=window.cadenza.app.get().songs.find(s=>s.id==='satie-gymnopedie-3');return[s.bpm,s.notes.map(n=>[n.hand,n.midi,n.t,n.dur])]}"); await b.close()
  bpm,notes=N; mf=mido.MidiFile(ticks_per_beat=480); tps=480*bpm/60
  for h,name in (('R','Right hand'),('L','Left hand')):
    t=mido.MidiTrack(); mf.tracks.append(t); t.append(mido.MetaMessage('track_name',name=name)); 
    if h=='R': t.append(mido.MetaMessage('set_tempo',tempo=mido.bpm2tempo(bpm))); t.append(mido.MetaMessage('time_signature',numerator=3,denominator=4))
    ev=[]
    for hh,m,a,d in notes:
      if hh==h: ev+=[(round(a*tps),1,m),(round((a+d*.95)*tps),0,m)]
    last=0
    for at,on,m in sorted(ev): t.append(mido.Message('note_on' if on else 'note_off',note=m,velocity=64 if on else 0,time=at-last)); last=at
  mf.save('Gymnopedie No 3.mid')
asyncio.run(main())
