"""Silhouettes détourées des joueurs (portraits/holo/<Prénom>.webp), utilisées par une surprise de l'appli.

Pour chaque portrait de joueur (pas le Panthéon, ni le logo, le gymnase ou les maillots), détoure la
personne (rembg, modèle u2net_human_seg), la coupe en buste avec un fondu vers le bas (le bandeau du
nom disparaît) et l'enregistre en WebP. portraits/holo/index.json garde l'empreinte de chaque portrait
détouré : seuls les portraits nouveaux ou modifiés sont refaits, et les silhouettes des portraits
supprimés sont effacées.

  python holo_portraits.py --check   → écrit need=1 ou need=0 dans $GITHUB_OUTPUT (rien à installer si 0)
  python holo_portraits.py           → fait le travail (rembg doit être installé)
"""
import hashlib
import json
import os
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "portraits"
OUT = SRC / "holo"
INDEX = OUT / "index.json"
EXTS = {".jpg", ".jpeg", ".png", ".webp"}
SKIP = ("pantheon_", "logo", "maillots", "gymnase", "gr_gymnase", "locked")


def sources():
    """{prénom: fichier} des portraits de joueurs."""
    out = {}
    for p in sorted(SRC.iterdir()):
        if p.is_file() and p.suffix.lower() in EXTS and not p.stem.lower().startswith(SKIP):
            out[unicodedata.normalize("NFC", p.stem)] = p
    return out


def digest(p):
    return hashlib.sha1(p.read_bytes()).hexdigest()[:16]


def plan():
    idx = json.loads(INDEX.read_text()) if INDEX.exists() else {}
    src = sources()
    todo = [n for n, p in src.items() if idx.get(n) != digest(p) or not (OUT / f"{n}.webp").exists()]
    gone = [n for n in idx if n not in src]
    return idx, src, todo, gone


def cut(session, path):
    from PIL import Image, ImageChops
    from rembg import remove
    im = Image.open(path).convert("RGB")
    w, h = im.size
    sq = min(w, h)
    im = im.crop(((w - sq) // 2, 0, (w - sq) // 2 + sq, sq)).resize((600, 600))
    out = remove(im, session=session)
    # buste : opaque jusqu'à 70 % de la hauteur, fondu jusqu'à 80 %
    fade = Image.new("L", (600, 600), 255)
    y0, y1 = 420, 480
    for y in range(y0, 600):
        v = 0 if y >= y1 else int(255 * (1 - (y - y0) / (y1 - y0)))
        fade.paste(v, (0, y, 600, y + 1))
    out.putalpha(ImageChops.multiply(out.split()[3], fade))
    bb = out.getbbox()
    if not bb:
        return None
    out = out.crop(bb)
    out.thumbnail((360, 360))
    return out


def main():
    idx, src, todo, gone = plan()
    if "--check" in sys.argv:
        need = "1" if (todo or gone) else "0"
        print("À détourer :", ", ".join(todo) or "rien", "· à effacer :", ", ".join(gone) or "rien")
        if os.environ.get("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"], "a") as f:
                f.write(f"need={need}\n")
        return
    OUT.mkdir(exist_ok=True)
    for n in gone:
        (OUT / f"{n}.webp").unlink(missing_ok=True)
        idx.pop(n, None)
        print("Effacé :", n)
    if todo:
        from rembg import new_session
        session = new_session("u2net_human_seg")
        for n in todo:
            img = cut(session, src[n])
            if img is None:
                print("Personne trouvé sur", n)
                continue
            img.save(OUT / f"{n}.webp", "WEBP", quality=80)
            idx[n] = digest(src[n])
            print("Détouré :", n)
    INDEX.write_text(json.dumps(dict(sorted(idx.items())), ensure_ascii=False, indent=1) + "\n")


if __name__ == "__main__":
    main()
