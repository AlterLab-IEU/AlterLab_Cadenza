# Assemble the film: one encoded file per scene, joined without re-encoding, then the sound. python3 cut.py [scene,...]
import subprocess,os,sys
from timeline import FR,FPS
from cards import X264
OLD='../out/Cadenza_launch_90s.mp4'  # the first film: its Blender shots of the keyboard close this one
HERO={'heroA':0,'heroB':36,'heroC':70}
TO709='scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p'
def run(a): 
  subprocess.run(['ffmpeg','-y','-loglevel','error']+a,check=True)
def scene(n,a,b,cap):
  N=b-a; out=f'scenes/{n}.mp4'; tmp=f'scenes/{n}.part.mp4'
  if n in('open','end'): return out
  if n in HERO:
    f0=HERO[n]; base=f"[0:v]trim=start_frame={f0}:end_frame={f0+N},setpts=PTS-STARTPTS"
    if n=='heroC':
      run(['-i',OLD,'-loop','1','-framerate','30','-t',str(N/FPS),'-i','scenes/line.png','-filter_complex',base+",scale=in_color_matrix=bt709:in_range=tv,format=gbrp[v];[1:v]format=gbrap,fade=in:st=1.5:d=0.6:alpha=1[c];[v][c]overlay=0:0:format=gbrp:shortest=1,"+TO709+"[o]",'-map','[o]','-frames:v',str(N)]+X264+['-an',tmp])
    else: run(['-i',OLD,'-filter_complex',base+",scale=in_color_matrix=bt709:in_range=tv,format=gbrp,"+TO709+"[o]",'-map','[o]','-frames:v',str(N)]+X264+['-an',tmp])
  else:
    fade='' if n=='tandem' else ',fade=in:st=0:d=0.18:alpha=1'
    y='904' if n=='tandem' else "'904+12*max(0,1-t/0.22)'"
    run(['-i',f'takes/{n}.mp4','-loop','1','-framerate','30','-t',str(N/FPS),'-i',f'scenes/cap-{n}.png','-filter_complex',
      f"[0:v]scale=in_color_matrix=bt709:in_range=tv,format=gbrp,crop=1920:904:0:0,pad=1920:1080:0:0:color=0xF6F2E9,drawbox=0:904:1920:2:0xCFC6B3:fill[v];[1:v]format=gbrap{fade}[c];[v][c]overlay=0:{y}:format=gbrp:shortest=1,{TO709}[o]",'-map','[o]','-frames:v',str(N)]+X264+['-an',tmp])
  os.rename(tmp,out); return out
if __name__=='__main__':
  only=sys.argv[1].split(',') if len(sys.argv)>1 else None
  for n,a,b,c,m in FR:
    if only is None or n in only: scene(n,a,b,c)
    r=subprocess.run(['ffprobe','-v','error','-count_packets','-select_streams','v','-show_entries','stream=nb_read_packets','-of','csv=p=0',f'scenes/{n}.mp4'],capture_output=True,text=True).stdout.strip()
    if int(r)!=b-a: print('LENGTH',n,r,b-a)
  open('scenes/list.txt','w').write(''.join(f"file '{n}.mp4'\n" for n,*_ in FR))
  run(['-f','concat','-safe','0','-i','scenes/list.txt','-c','copy','scenes/_v.mp4'])
  run(['-i','scenes/_v.mp4','-i','audio/mix.wav','-map','0:v','-map','1:a','-c:v','copy','-c:a','aac','-b:a','256k','-movflags','+faststart','-shortest','cadenza-launch.mp4'])
  print(subprocess.run('ffprobe -v error -show_entries format=duration,size,bit_rate -of default=nw=1 cadenza-launch.mp4',shell=True,capture_output=True,text=True).stdout)
