"""Controle de la liste de tirage des boosters (vgPool), en LECTURE SEULE.

Lance par .github/workflows/check-pool.yml. Une seule requete GET : rien n'est ecrit dans la base.
Compare la vraie liste aux faits notables definis dans index.html (ceux qui ont une rarete fixe, « tier »,
et les autres). Le depot est public : le journal ne montre que des nombres, jamais le nom d'une carte.
"""
import json
import os
import re
import sys
from collections import Counter

import requests

DB = "https://happy-monday-a2404-default-rtdb.europe-west1.firebasedatabase.app"
SEASON = os.environ.get("SEASON") or "2026-27"
RAR = {"L": "legendaires", "E": "epiques", "R": "rares", "C": "communes"}


def headers():
    from google.oauth2 import service_account
    from google.auth.transport.requests import Request
    cred = service_account.Credentials.from_service_account_info(
        json.loads(os.environ["FIREBASE_SA"]),
        scopes=["https://www.googleapis.com/auth/firebase.database", "https://www.googleapis.com/auth/userinfo.email"])
    cred.refresh(Request())
    return {"Authorization": "Bearer " + cred.token}


def lst(v):
    return [x for x in (v.values() if isinstance(v, dict) else v or []) if x]


def defs(html):
    """Faits notables actifs : {cle: rarete fixe ou None}, et cles des faits retires."""
    block = re.search(r"const CUSTOM_ACH_DEFS = \[(.*?)\n\];", html, re.S).group(1)
    active, retired = {}, set()
    for line in block.split("\n"):
        m = re.search(r"\bid:\s*'([^']+)'", line)
        if not m:
            continue
        t = re.search(r"\btier:\s*'([LERC])'", line)
        if re.search(r"\bretire:\s*true", line):
            retired.add("n:" + m[1])
        else:
            active["n:" + m[1]] = t[1] if t else None
    return active, retired


def report(pool, active, retired):
    """Affiche des nombres seulement ; renvoie True si la liste est conforme."""
    for ty, nm in (("p", "joueurs"), ("h", "hauts faits"), ("n", "faits notables")):
        T = pool.get(ty) or {}
        print(f"{nm} : " + ", ".join(f"{len(lst(T.get(r)))} {RAR[r]}" for r in RAR))
    print(f"mythiques en jeu : {len(lst(pool.get('pan')))}")
    where = [(k, r) for r in RAR for k in lst((pool.get("n") or {}).get(r))]
    seen, rar = Counter(k for k, _ in where), dict(where)
    new = {k: t for k, t in active.items() if t}
    old = [k for k, t in active.items() if not t]
    ok = {
        "nouvelles presentes": (sum(k in rar for k in new), len(new)),
        "nouvelles a la bonne rarete": (sum(rar.get(k) == t for k, t in new.items()), len(new)),
        "anciens faits notables presents": (sum(k in rar for k in old), len(old)),
    }
    for r in RAR:
        want = [k for k, t in new.items() if t == r]
        ok[f"nouvelles {RAR[r]}"] = (sum(rar.get(k) == r for k in want), len(want))
    bad = {
        "faits notables en double": sum(n > 1 for n in seen.values()),
        "faits retires encore presents": sum(k in seen for k in retired),
        "faits inconnus": sum(k not in active and k not in retired for k in seen),
        "autres cartes en double": sum(n > 1 for ty in "ph" for n in Counter(
            k for r in RAR for k in lst((pool.get(ty) or {}).get(r))).values()),
    }
    for k, (a, b) in ok.items():
        print(f"{k} : {a} sur {b}")
    for k, n in bad.items():
        print(f"{k} : {n}")
    good = all(a == b for a, b in ok.values()) and not any(bad.values())
    print("RESULTAT : " + ("liste conforme" if good else "ECART"))
    return good


def main():
    with open("index.html", encoding="utf-8") as f:
        active, retired = defs(f.read())
    r = requests.get(f"{DB}/vgPool/{SEASON}.json", headers=headers(), timeout=30)
    if r.status_code != 200:
        sys.exit(f"Lecture impossible (code {r.status_code}).")
    pool = r.json()
    if not pool:
        sys.exit("Liste de tirage vide.")
    if not report(pool, active, retired):
        sys.exit(1)


if __name__ == "__main__":
    main()
