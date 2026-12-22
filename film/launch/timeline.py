# The cut, in the music's own numbers. A segment is (piece, from, to) in song seconds; a shot is a span of film time that
# starts and ends on a beat of the segment playing under it. Classical pieces only.
FPS=30
T0=0.5            # the first note
MB=60/104*3       # a bar of the Minuet
RB=60/116*2       # a bar of the Rondo
SEG=[ # piece, song from, song to, gain dB, silence before
 ('rach-prelude-film',0.0,4.77,2.0,0),
 ('bach-minuet-g',0.0,4*MB,1.0,0),
 ('schumann-happy-farmer',1.875,6.4286,-1.0,0),
 ('fur-elise-full',0.9091,6.3636,6.5,0),
 ('mozart-alla-turca',0.5172,8.7931,-1.0,0),('mozart-alla-turca',25.3448,33.6207,-1.0,0),
 ('debussy-clair-de-lune',0.12,7.5,1.0,0.35),
 ('rach-prelude-film',0.0,11.9,3.5,0.12)]
A=[];t=T0
for id,a,b,g,r in SEG: t+=r; A.append((id,a,b,g,t)); t+=b-a
END=t+0.35
_,min_,far,eli,r1,r2,cla,RACH=[x[4] for x in A]
at=lambda s: r1+s-0.5172 if s<9 else r2+s-25.3448
d=lambda k: at(k*RB)   # downbeat k of the Rondo
M='Minuet in G · Petzold'; R='Rondo alla Turca · Mozart'
SHOTS=[ # take, film from, film to, caption, credit
 ('open',0.0,min_,None,None),
 ('lesson',min_,min_+2*MB,'The lesson hears what you play.',M),
 ('minuet',min_+2*MB,far,'Then it is the piece.',M),
 ('farmer',far,eli,'Sometimes the left hand sings.','The Happy Farmer · Schumann'),
 ('fur-elise-full',eli,r1,'The one everyone asks for.','Für Elise · Beethoven'),
 ('mozart-alla-turca',r1,d(3),'The one that shows off.',R),
 ('library',d(3),d(5),'81 pieces, five levels.',R),
 ('home',d(5),d(7),'A plan for today.',R),
 ('lessons',d(7),d(25),'38 lessons.',R),
 ('riff',d(25),d(27),'Loop the hard bars, slower.',R),
 ('notehunt',d(27),d(28),'Six training games.',R),
 ('tandem',d(28),d(29),'Six training games.',R),
 ('import',d(29),d(31),'Bring your own MIDI files.',R),
 ('results',d(31),cla-0.0,'And an honest score.',R),
 ('clair',cla,RACH,'As slowly as you like.','Clair de lune · Debussy'),
 ('heroA',RACH,RACH+1.18,None,None),('heroB',RACH+1.18,RACH+2.35,None,None),('heroC',RACH+2.35,RACH+7.63,None,None),
 ('end',RACH+7.63,END,None,None)]
F=lambda x: round(x*FPS)
FR=[(n,F(a),F(b),c,m) for n,a,b,c,m in SHOTS]
if __name__=='__main__':
  for n,a,b,c,m in FR: print(f'{n:18s} {a/FPS:6.2f} {b/FPS:6.2f} {(b-a)/FPS:5.2f}  {c or ""}')
