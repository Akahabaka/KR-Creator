from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
d=Path('spike/.work/shots/preset'); fs=sorted(d.glob('*.png'))
f=ImageFont.truetype('resources/fonts/NotoSansSC-Medium.ttf',15)
W,H,C=216,122,9
rows=(len(fs)+C-1)//C
im=Image.new('RGB',(W*C,(H+20)*rows),'white'); g=ImageDraw.Draw(im)
for i,p in enumerate(fs):
    x,y=i%C*W,i//C*(H+20)
    im.paste(Image.open(p).convert('RGB').resize((W-4,H)),(x+2,y+20)); g.text((x+4,y),p.stem[3:],fill='black',font=f)
im.save('spike/.work/shots/presets.png')
