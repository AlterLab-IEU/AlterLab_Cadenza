# The soundtrack: every piece as the app plays it, laid on the film's clock. The old piece rings on under the new one.
import numpy as np,soundfile as sf,subprocess
from timeline import A,END
SR=48000; N=int(round(END*SR)); out=np.zeros((N,2),np.float32)
def put(f,a,b,at,gain,lead=0.006,ring=0.55,skip=0.0):
  x,sr=sf.read(f,dtype='float32',always_2d=True); assert sr==SR
  i0=int(round((a-lead)*SR)); pre=max(0,-i0); i0=max(0,i0); i1=min(len(x),int(round((b+ring)*SR))); s=x[i0:i1].copy()*10**(gain/20)
  k=int(lead*SR)-pre
  if k>0: s[:k]*=np.linspace(0,1,k)[:,None]
  r=len(s)-int(round((b-a)*SR))-max(k,0)
  if r>0: s[-r:]*=(np.cos(np.linspace(0,np.pi,r))*.5+.5)[:,None]**1.5
  j=int(round(at*SR))-max(k,0); e=min(N,j+len(s)); out[j:e]+=s[:e-j]
for i,(id,a,b,g,t) in enumerate(A):
  joint=i==4; last=i==len(A)-1
  put(f'audio/{id}.wav',a,b,t,g,ring=0.12 if joint else 0.35 if last else 0.5)
sf.write('audio/mix-raw.wav',out,SR,subtype='PCM_24'); print('peak',np.abs(out).max())
