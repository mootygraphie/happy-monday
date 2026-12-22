"""Recadrages des portraits pour la Nuit des Trophées (trophees/portraits.json) : visage détecté par OpenCV.
La page charge les photos de portraits/ directement ; ce fichier ne garde que le cadrage. Relancer après un nouveau portrait :
  pip install opencv-python-headless pillow numpy && python .github/scripts/trophees_portraits.py
Un portrait sans cadrage enregistré est affiché avec un cadrage par défaut."""
import cv2, json, os, numpy as np
from PIL import Image
import sys
R=os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")); P=R+"/portraits"
skip=("Pantheon_","pantheon","Logo","locked","holo","Maillots","gymnase","gr_","Club_")
cas=cv2.CascadeClassifier(cv2.data.haarcascades+"haarcascade_frontalface_default.xml")
EXT=["jpeg","jpg","png","webp"]; files={}
for f in os.listdir(P):
    n,e=os.path.splitext(f); e=e[1:].lower()
    if e in EXT and not n.startswith(skip) and (n not in files or EXT.index(e)<EXT.index(files[n])): files[n]=e
crop={}; rep=[]
for n,e in sorted(files.items()):
    im=Image.open(f"{P}/{n}.{e}").convert("RGB"); W,H=im.size; g=cv2.cvtColor(np.array(im),cv2.COLOR_RGB2GRAY)
    fs=[x for x in cas.detectMultiScale(g,1.08,5,minSize=(W//8,W//8)) if x[1]+x[3]/2<H*.75]
    if len(fs): x,y,w,h=max(fs,key=lambda r:r[2]*r[3]); cx,cy,side=x+w/2,y+h/2,w*1.75; how="visage"
    else: cx,cy,side=W/2,H*.4,W*.48; how="défaut"
    side=min(side,W,H); x0=max(0,min(W-side,cx-side/2)); y0=max(0,min(H-side,cy-side*.47))
    crop[n]=[e, round(W/side*100,1), round(-x0/side*100,1), round(-y0/side*100,1)]; rep.append(f"{n}:{how}")
json.dump({"v":2,"names":sorted(crop,key=str.lower),"crop":crop},open(R+"/trophees/portraits.json","w"),ensure_ascii=False,separators=(",",":"))
print(len(crop)," ".join(rep))
