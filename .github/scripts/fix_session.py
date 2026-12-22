"""Corrige une soiree validee : donne a TO les N premiers buts et les M premieres passes de FROM.

Lance par .github/workflows/fix-session.yml (a la main). Sans APPLY=1 : simulation, rien n'est ecrit.
- Ordre : matchs de la soiree dans l'ordre, puis dans chaque match l'ordre des buts de la feuille.
- Le journal du match (log) suit, pour que l'ecran et le recap restent coherents.
- TEAM (facultatif) : TO est note Present dans cette equipe pour la soiree (ex. Bleue).
- UNBENCH=1 : TO est retire du banc de tous les matchs (equipe a 6 : personne sur le banc).
- Avant d'ecrire : copie de la soiree d'origine dans backups/fixSession/<date>_<heure>.
Le journal de l'Action ne montre que FROM, TO et les buts deplaces.
"""
import json
import os
import sys
import time

import requests

DB = "https://happy-monday-a2404-default-rtdb.europe-west1.firebasedatabase.app"


def headers():
    from google.oauth2 import service_account
    from google.auth.transport.requests import Request
    cred = service_account.Credentials.from_service_account_info(
        json.loads(os.environ["FIREBASE_SA"]),
        scopes=["https://www.googleapis.com/auth/firebase.database", "https://www.googleapis.com/auth/userinfo.email"])
    cred.refresh(Request())
    return {"Authorization": "Bearer " + cred.token}


def lst(v):
    if isinstance(v, list):
        return v
    if isinstance(v, dict):
        return [v[k] for k in sorted(v, key=lambda x: int(x) if str(x).isdigit() else x)]
    return []


def main():
    date, fr, to = os.environ["DATE"].strip(), os.environ["FROM"].strip(), os.environ["TO"].strip()
    ng, na = int(os.environ.get("GOALS") or 0), int(os.environ.get("ASSISTS") or 0)
    team = os.environ.get("TEAM", "").strip()
    apply = os.environ.get("APPLY", "").strip() in ("1", "oui", "true")
    unbench = os.environ.get("UNBENCH", "").strip() in ("1", "oui", "true")
    if not date or not fr or not to or fr == to:
        sys.exit("Parametres invalides.")
    h = headers()
    s = requests.get(f"{DB}/sessions/{date}.json", headers=h, timeout=30).json()
    if not s:
        keys = sorted((requests.get(f"{DB}/sessions.json?shallow=true", headers=h, timeout=30).json() or {}).keys())
        sys.exit(f"Pas de soiree {date}. Dernieres : {keys[-4:]}")
    orig = json.loads(json.dumps(s))
    P = s.get("presences") or {}
    print(f"Soiree {date} : {len(lst(s.get('matchs')))} matchs")
    print(f"  {fr} : {P.get(fr)}")
    print(f"  {to} : {P.get(to)}")
    matchs = lst(s.get("matchs"))
    g_left, a_left, moved = ng, na, []
    for i, m in enumerate(matchs):
        for sd in ("A", "B"):
            B, PA = lst(m.get("buteurs" + sd)), lst(m.get("passeurs" + sd))
            for j in range(len(B)):
                if g_left and B[j] == fr:
                    B[j] = to; g_left -= 1; moved.append(f"match {i + 1} ({m.get('eq' + sd)}) : but n°{j + 1} -> {to}")
            for j in range(len(PA)):
                if a_left and PA[j] == fr:
                    PA[j] = to; a_left -= 1; moved.append(f"match {i + 1} ({m.get('eq' + sd)}) : passe du but n°{j + 1} -> {to}")
            if B: m["buteurs" + sd] = B
            if PA: m["passeurs" + sd] = PA
        for sd in ("A", "B"):
            for k in ("jk" + sd, "gardiens" + sd, "banc" + sd):
                if fr in lst(m.get(k)) or to in lst(m.get(k)):
                    print(f"  match {i + 1} {k} : {[x for x in lst(m.get(k)) if x in (fr, to)]}")
    if unbench:
        for i, m in enumerate(matchs):
            for sd in ("A", "B"):
                bn = lst(m.get("banc" + sd))
                if to in bn:
                    m["banc" + sd] = ["" if x == to else x for x in bn]
                    moved.append(f"match {i + 1} : {to} retire du banc ({m.get('eq' + sd)})")
            L = m.get("log")
            for e in (L.values() if isinstance(L, dict) else (L or [])):
                if isinstance(e, dict) and isinstance(e.get("bench"), dict):
                    e["bench"] = {k: ("" if v == to else v) for k, v in e["bench"].items()}
    # journal : memes deplacements dans l'ordre chronologique
    g2, a2 = ng - g_left, na - a_left
    for i, m in enumerate(matchs):
        L = m.get("log")
        if not L:
            continue
        items = sorted([(k, e) for k, e in (L.items() if isinstance(L, dict) else enumerate(L)) if isinstance(e, dict)], key=lambda x: x[1].get("at") or 0)
        for k, e in items:
            if e.get("k") != "goal":
                continue
            if g2 and e.get("s") == fr:
                e["s"] = to; g2 -= 1
            if a2 and e.get("p") == fr:
                e["p"] = to; a2 -= 1
    s["matchs"] = matchs
    if team:
        cur = P.get(to) or {}
        if cur.get("statut") != "Présent" or cur.get("equipe") != team:
            P[to] = {**cur, "statut": "Présent", "equipe": team}
            print(f"  {to} : note Present chez {team} (avant : {cur or 'absent de la feuille'})")
        s["presences"] = P
    for x in moved:
        print("  " + x)
    if g_left or a_left:
        print(f"  ATTENTION : il manquait {g_left} but(s) et {a_left} passe(s) de {fr}")
    if not apply:
        print("Simulation : rien ecrit.")
        return
    stamp = time.strftime("%Y%m%d-%H%M%S")
    requests.put(f"{DB}/backups/fixSession/{date}_{stamp}.json", headers=h, data=json.dumps(orig), timeout=60).raise_for_status()
    requests.put(f"{DB}/sessions/{date}.json", headers=h, data=json.dumps(s), timeout=60).raise_for_status()
    print(f"Enregistre (copie d'origine : backups/fixSession/{date}_{stamp}).")


if __name__ == "__main__":
    main()
