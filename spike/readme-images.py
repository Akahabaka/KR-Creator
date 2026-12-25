# 把 shot-readme.ts 拍的图裁好、压好，放进 docs/images；再合成 GitHub 分享链接时显示的封面（1280×640）。
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

root = Path(__file__).resolve().parent.parent
shots, out = root / 'spike/.work/shots', root / 'docs/images'
out.mkdir(exist_ok=True)
load = lambda n: Image.open(shots / f'readme-{n}.png').convert('RGB')

for n, name in [('script', '剧本'), ('graph', '故事图'), ('source', '源码和手册')]:
    load(n).quantize(256, dither=Image.Dither.NONE).save(out / f'{name}.png', optimize=True) if n in ('graph', 'source') else load(n).save(out / f'{name}.png', optimize=True)
for n, name in [('game-choice', '游戏-选项'), ('game-full', '游戏-铺满')]:
    im = load(n)
    im.crop((0, 30, im.width, im.height)).save(out / f'{name}.jpg', quality=88)  # 上面 30 像素是引擎的菜单栏

W, H = 1280, 640
back = Image.open(root / 'template-src/art/背景-黄昏.jpg').convert('RGB').resize((W, 720), Image.LANCZOS).crop((0, 40, W, 40 + H))
back = ImageEnhance.Brightness(back.filter(ImageFilter.GaussianBlur(9))).enhance(0.42)
ui = load('script')
ui = ui.resize((760, round(760 * ui.height / ui.width)), Image.LANCZOS)
x, y = W - 700, (H - ui.height) // 2
mask = Image.new('L', ui.size, 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, *ui.size), 14, fill=255)
shade = Image.new('L', (W, H), 0)
ImageDraw.Draw(shade).rounded_rectangle((x, y + 10, x + ui.width, y + ui.height + 10), 14, fill=190)
back.paste((0, 0, 0), (0, 0), shade.filter(ImageFilter.GaussianBlur(24)))
back.paste(ui, (x, y), mask)
d = ImageDraw.Draw(back)
font = lambda w, s: ImageFont.truetype(str(root / f'resources/fonts/NotoSansSC-{w}.ttf'), s)
d.text((70, 214), 'KR Creator', font=font('Black', 68), fill='white')
for i, t in enumerate(['像写剧本一样写，', '做成 krkr 的 galgame。']):
    d.text((72, 316 + i * 46), t, font=font('Medium', 31), fill='#f2e6d8')
d.text((72, 432), 'Windows · 免费开源', font=font('Medium', 21), fill='#cdbfae')
back.save(out / '封面.jpg', quality=90)
