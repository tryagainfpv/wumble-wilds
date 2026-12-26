import sys
from PIL import Image
o,*f=sys.argv[1:];a=[Image.open(x).convert('RGB').resize((960,540)) for x in f];c=2 if len(a)<=4 else 3
im=Image.new('RGB',(960*c,540*((len(a)+c-1)//c)))
for i,m in enumerate(a):im.paste(m,(i%c*960,i//c*540))
im.save(o)
