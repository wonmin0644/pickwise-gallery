"""Generate original synthetic classroom fixtures. Requires Pillow; not used by the app."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import json, shutil

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets'/'demo';OUT.mkdir(parents=True,exist_ok=True)
FONT='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
def font(n):
    try:return ImageFont.truetype(FONT,n)
    except OSError:return ImageFont.load_default()
def screenshot(name,title,subtitle,lines,color):
    im=Image.new('RGB',(480,640),'#f7f9ff');d=ImageDraw.Draw(im)
    d.rectangle((0,0,480,160),fill=color);d.text((26,28),'9:41                     PHOTO FIXTURE',font=font(15),fill='white')
    d.text((26,80),title,font=font(31),fill='white');d.text((26,190),subtitle,font=font(22),fill='#1b2542')
    for i,line in enumerate(lines):d.text((26,250+i*48),line,font=font(19),fill='#40506e')
    d.text((26,595),'SYNTHETIC CLASSROOM SAMPLE',font=font(14),fill='#718099');im.save(OUT/name,quality=92)
    return im
screenshot('shopping.jpg','SUMMER SALE','Saved shopping page',['Canvas sneakers','One-day special offer','Ended: 2026-09-01','Not a receipt or order'],'#5158d8')
screenshot('parking.jpg','PARKING','Remember this spot',['B2 / SECTION C','Parking spot 217','Visit: 2026-09-03','Temporary parking note'],'#285d69')
screenshot('receipt.jpg','RECEIPT','Payment record',['University Bookstore','2026-09-05','Total: KRW 42,000','Keep as expense evidence'],'#5e567a')
im=screenshot('research.jpg','LAB RESULTS','Research notes',['Sample A / conductivity','Experimental data','Keep for the manuscript'],'#183a5c')
d=ImageDraw.Draw(im);d.line((50,530,50,380),fill='#183a5c',width=3);d.line((50,530,420,530),fill='#183a5c',width=3);d.line([(60,510),(140,470),(220,480),(300,415),(410,390)],fill='#cd5555',width=5);im.save(OUT/'research.jpg',quality=92)
im=Image.new('RGB',(640,480),'#b5d7e0');d=ImageDraw.Draw(im);d.ellipse((470,42,550,122),fill='#f6d879');d.polygon([(0,350),(200,105),(390,350)],fill='#547b7b');d.polygon([(230,350),(440,160),(640,350)],fill='#365a69');d.rectangle((0,350,640,480),fill='#8ab0ad');d.text((18,440),'SYNTHETIC LANDSCAPE / SAMPLE',font=font(16),fill='#203b45');im.save(OUT/'landscape.jpg',quality=92)
shutil.copyfile(OUT/'landscape.jpg',OUT/'landscape_copy.jpg')
im.resize((512,384)).save(OUT/'landscape_small.jpg',quality=65)
im=Image.new('RGB',(640,480),'#e9c9b7');d=ImageDraw.Draw(im)
for x,c in [(180,'#4c62a6'),(355,'#b65c72')]:
    d.ellipse((x,100,x+100,200),fill='#bb805c');d.rounded_rectangle((x-18,205,x+120,420),30,fill=c)
d.text((20,440),'SYNTHETIC PEOPLE / PERSONAL MEMORY',font=font(16),fill='#593d3c');im.save(OUT/'people.jpg',quality=92)
print('Generated',len(list(OUT.glob('*.jpg'))),'synthetic JPG fixtures')
