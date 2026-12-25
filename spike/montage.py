import sys
from PIL import Image
from pathlib import Path
d=Path(__file__).parent/'.work/shots'
ims=[Image.open(d/f'app-{n}.png').convert('RGB') for n in sys.argv[1:]]
w,h=ims[0].size
cols=2 if len(ims)>1 else 1
rows=(len(ims)+cols-1)//cols
s=Image.new('RGB',(w*cols,h*rows))
for i,m in enumerate(ims): s.paste(m,((i%cols)*w,(i//cols)*h))
k=0.7 if cols==2 else 1
s.resize((int(w*cols*k),int(h*rows*k)),Image.LANCZOS).save(d/'app-sheet.png')
