# Kullanım: python tex.py <tga klasörü> <çıktı klasörü> <kaynak öneki, ör. f017> <x1|x2|x3> <head_color|head_normal|body_color|body_normal|opacity_color>
import sys
from PIL import Image
src,out,p,pid,part=sys.argv[1:6]
S={'head_color':(1024,84),'head_normal':(1024,82),'body_color':(1024,80),'body_normal':(512,82),'opacity_color':(512,86)}
n,q=S[part]; im=Image.open(f'{src}/{p}_{part}.tga'); im=im.convert('RGBA' if part=='opacity_color' else 'RGB').resize((n,n),Image.LANCZOS)
im.save(f'{out}/{pid}-{part.replace("_color","")}.webp'.replace('_normal','-normal'),quality=q,method=5)
