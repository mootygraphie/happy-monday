"""Archive les photos d'une saison terminee (album verrouille par un super admin).

Quand un super admin touche « Terminer l'album de la saison » dans l'album, l'appli fige la saison dans
vgArchive/{saison} (prix, carte de chaque joueur, cartes Pantheon). Ce script, lance toutes les 10 min par
.github/workflows/push.yml, copie alors les photos des joueurs concernes dans portraits/archive/{saison}/ :
l'album de cette saison garde ses photos, meme si elles changent l'annee suivante. Il enregistre sur GitHub,
republie le site, puis note dans la base vgArchive/{saison}/photos = {at, files: {nom: fichier}}.
Une seule lecture de la base s'il n'y a rien a faire.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import time
import unicodedata
from pathlib import Path

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

# coupure passagere (connexion coupee, erreur 5xx) : on retente au lieu d'arreter l'Action, qui enverrait un mail d'echec
http = requests.Session()
http.mount("https://", HTTPAdapter(max_retries=Retry(total=4, backoff_factor=1, status_forcelist=(500, 502, 503, 504), allowed_methods=None)))

sys.path.insert(0, str(Path(__file__).resolve().parent))
from import_portraits import DB, ROOT, FOLDER, headers  # noqa: E402

EXTS = (".jpeg", ".jpg", ".png", ".webp")
SEASON_OK = re.compile(r"^\d{4}-\d{2}$")
nfc = lambda s: unicodedata.normalize("NFC", str(s or "").strip())
skey = lambda s: re.sub(r"[.#$\[\]/]", "_", s)


def find(name):
    """Portrait actuel du joueur (jpeg d'abord, comme l'appli)."""
    found = [p for p in FOLDER.iterdir() if p.is_file() and nfc(p.stem) == name and p.suffix.lower() in EXTS]
    return sorted(found, key=lambda p: EXTS.index(p.suffix.lower()))[0] if found else None


def main():
    if not os.environ.get("FIREBASE_SA"):
        print("FIREBASE_SA manquant : rien a faire.")
        return
    h = headers()
    arch = http.get(f"{DB}/vgArchive.json", headers=h, timeout=20).json() or {}
    todo = {k: a for k, a in arch.items() if SEASON_OK.match(k) and isinstance(a, dict) and not a.get("photos")}
    if not todo:
        print("Aucune saison a archiver.")
        return
    results = {}
    for key, a in todo.items():
        names = set()
        for x in (a.get("imm") or {}).values():
            if isinstance(x, dict):
                names.add(nfc(x.get("img") or x.get("n")))
        for t in a.get("tro") or []:
            if isinstance(t, dict):
                names.update(nfc(n) for n in (t.get("win") or []))
        dest = FOLDER / "archive" / key
        dest.mkdir(parents=True, exist_ok=True)
        files = {}
        for n in sorted(x for x in names if x and not x.startswith(".")):
            src = find(n)
            if not src:
                continue
            shutil.copy2(src, dest / src.name)
            files[skey(n)] = src.name
        results[key] = {"at": int(time.time() * 1000), "files": files}
        print(f"Saison {key} : {len(files)} photo(s) archivee(s) sur {len(names)} joueur(s)")
    git = lambda *a: subprocess.run(["git", *a], cwd=ROOT, check=True)
    git("config", "user.name", "github-actions[bot]")
    git("config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com")
    git("add", "-A", "portraits/archive")
    if subprocess.run(["git", "diff", "--cached", "--quiet"], cwd=ROOT).returncode != 0:
        git("commit", "-m", "Photos archivees avec l'album : " + ", ".join(sorted(results)))
        for i in range(4):
            if subprocess.run(["git", "pull", "--rebase", "-q", "origin", "main"], cwd=ROOT).returncode == 0 and subprocess.run(["git", "push"], cwd=ROOT).returncode == 0:
                break
            time.sleep(5)
        else:
            raise SystemExit("Envoi sur GitHub impossible : on reessaiera au prochain passage.")
        subprocess.run(["gh", "api", "-X", "POST", f"repos/{os.environ.get('GITHUB_REPOSITORY', 'mootygraphie/happy-monday')}/pages/builds"], cwd=ROOT)
    for key, r in results.items():  # note dans la base APRES l'envoi sur GitHub
        http.put(f"{DB}/vgArchive/{key}/photos.json", headers=h, data=json.dumps(r), timeout=20)


if __name__ == "__main__":
    main()
