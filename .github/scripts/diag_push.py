"""Diagnostic des notifications d'un joueur : LECTURE SEULE (aucun envoi, aucune écriture).

Lancé par l'Action « Notifications push » avec diag = nom de fiche. Le journal des Actions est public :
n'y écrire ni adresse d'abonnement, ni clé, ni message, ni nom d'un autre joueur.
"""
import datetime, json, os, re, sys
from collections import Counter

import requests
from google.auth.transport.requests import Request
from google.oauth2 import service_account

from send_push import DB, PARIS, auth_headers, fetch, req

P = os.environ["DIAG_PLAYER"].strip()


def when(ms):
    return datetime.datetime.fromtimestamp(ms / 1000, PARIS).strftime("%d/%m %H:%M") if isinstance(ms, (int, float)) and ms > 0 else "jamais"


def device(ua):
    ua = ua or ""
    os_ = "Android" if "Android" in ua else "iPhone/iPad" if re.search(r"iPhone|iPad", ua) else "Windows" if "Windows" in ua else "Mac" if "Mac" in ua else "autre"
    nav = "Samsung Internet" if "Samsung" in ua else "Edge" if "Edg" in ua else "Firefox" if "Firefox" in ua else "Chrome" if "Chrome" in ua else "Safari" if "Safari" in ua else "?"
    return f"{os_} · {nav}"


def database():
    print("Envoi par Firebase : instantané =", req("config/pushFunctions"), "· programmé =", req("config/pushScheduled"))
    hb = (req("pushHeartbeat") or {}).get("planif") or {}
    print("Dernier passage programmé :", when(hb.get("at")), "· actif", hb.get("actif"), "· ok", hb.get("ok"), "·", hb.get("err") or "")
    subs = req(f"pushSubs/{P}") or {}
    print(len(subs), "abonnement(s)")
    for s in sorted(subs.values(), key=lambda s: s.get("at") or 0):
        err = s.get("err") or {}
        print("  -", device(s.get("ua")), "· vu", when(s.get("at")), "· dernier envoi accepté", when(s.get("ok")), "· erreur", f"{err.get('code')} le {when(err.get('at'))}" if err else "aucune")
    print("Abonnements morts :", [when(v) for v in (req(f"pushDead/{P}") or {}).values()])
    d = req(f"pushDebug/{P}") or {}
    print("Dernière activation :", when(d.get("at")), "· ok", d.get("ok"), "·", d.get("step"), "·", d.get("err") or "", "·", (d.get("ua") or "")[:80])
    ins, seen = req(f"appInstalls/{P}") or {}, req(f"lastSeen/{P}") or {}
    print("Appli installée ouverte :", when(ins.get("lastSeen")), "·", ins.get("platform"), "| dernière visite :", when(seen.get("at")), "·", seen.get("via"))
    t = req(f"pushTest/{P}") or {}
    print("Dernier test depuis l'appli :", when(t.get("at")), "· envoyé à", t.get("sent"), "·", t.get("err") or "")
    prefs = req(f"pushPrefs/{P}") or {}
    print("Préférences :", ", ".join(f"{k}={v}" for k, v in prefs.items() if isinstance(v, bool)) or "par défaut")
    print("Salons coupés :", len(req(f"chat/mute/{P}") or {}))
    print("Dernier envoi Vestiaire :", when(max((v for v in (req(f"pushSent/chat/{P}") or {}).values() if isinstance(v, (int, float))), default=0)),
          "· Messagerie :", when(max((v for v in (req(f"pushSent/dm/{P}") or {}).values() if isinstance(v, (int, float))), default=0)))
    today = datetime.datetime.now(PARIS).date()
    for i in range(6):
        day = (today - datetime.timedelta(days=i)).isoformat()
        print("  ", day, "· automatiques :", req(f"pushSent/cap/{day}/{P}") or 0, "· booster matin :", bool(req(f"pushSent/boost/{day}/{P}")), "· 18h :", bool(req(f"pushSent/boost/{day}-pm/{P}")))

    # ce qui aurait dû sonner : messages des autres au Vestiaire général, sondage, boosters déjà ouverts
    msgs = [m for m in requests.get(f"{DB}/chat/msgs/g.json", params={"orderBy": '"$key"', "limitToLast": 40}, headers=auth_headers(), timeout=20).json().values() if isinstance(m, dict)]
    print("Vestiaire général, messages des autres :", ", ".join(when(m.get("at")) + (f" ({m['sys']})" if m.get("sys") else "") for m in msgs if m.get("by") != P)[-400:])
    # chaque salon dont le joueur est membre (numéro, pas de nom : journal public) : messages des autres sur 3 jours, lecture, dernier envoi
    since, reads, sent = (datetime.datetime.now().timestamp() - 3 * 86400) * 1000, req(f"chat/read/{P}") or {}, req(f"pushSent/chat/{P}") or {}
    rooms = ["g"] + [r for r, v in (req("chat/rooms") or {}).items() if r != "g" and isinstance(v, dict) and P in (v.get("members") or {})]
    for i, r in enumerate(rooms):
        L = (req(f"chat/msgs/{r}") or {}).values()
        L = [m for m in L if isinstance(m, dict) and (m.get("at") or 0) > since]
        print("  salon", i, "· messages des autres :", ", ".join(when(m["at"]) for m in L if m.get("by") != P) or "aucun", "· de lui :", ", ".join(when(m["at"]) for m in L if m.get("by") == P) or "aucun", "· lu", when(reads.get(r)), "· dernier envoi", when(sent.get(r)))
    print("Lu jusqu'à :", when((req(f"chat/read/{P}") or {}).get("g")))
    for k in range(-1, 2):
        mon = (today + datetime.timedelta(days=(7 - today.weekday()) % 7 + 7 * k)).isoformat()
        v = req(f"sessionVotes/{mon}") or {}
        print("Sondage", mon, ":", v.get("status"), "· le", when(v.get("at")), "· notifié", bool(req(f"pushSent/open/{mon}")), "· annulation notifiée", bool(req(f"pushSent/cancel/{mon}")))
    season = sorted(k for k in fetch(f"{DB}/vignettes.json?shallow=true") if "-" in k)[-1]
    log = req(f"vignettesLog/{season}/{P}") or {}
    print("Boosters ouverts :", ", ".join(when(e.get("at")) for e in list(log.values())[-12:] if isinstance(e, dict) and e.get("cards")))


def journal():
    """Journal des fonctions d'envoi sur 48 h : nombre d'exécutions et d'erreurs, sans le contenu."""
    cred = service_account.Credentials.from_service_account_info(json.loads(os.environ["FIREBASE_SA"]), scopes=["https://www.googleapis.com/auth/logging.read"])
    cred.refresh(Request())
    since = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=48)).strftime("%Y-%m-%dT%H:%M:%SZ")
    for fn in ("planifie", "vestiaire", "messagerie", "annonces", "test"):
        r = requests.post("https://logging.googleapis.com/v2/entries:list", headers={"Authorization": f"Bearer {cred.token}"}, timeout=30, json={
            "resourceNames": ["projects/happy-monday-a2404"], "orderBy": "timestamp desc", "pageSize": 1000,
            "filter": f'resource.type="cloud_run_revision" AND resource.labels.service_name="{fn}" AND timestamp>="{since}"'})
        if r.status_code != 200:
            print(fn, ": journal illisible", r.status_code)
            continue
        es = r.json().get("entries") or []
        codes = Counter(e["httpRequest"].get("status") for e in es if e.get("httpRequest"))
        print(fn, ": exécutions", ", ".join(f"{k}×{n}" for k, n in codes.items()), "· alertes", sum(e.get("severity") in ("WARNING", "ERROR", "CRITICAL") for e in es), "· dernière", es[0]["timestamp"][:16] if es else "aucune")


failed = False
for f in (database, journal):
    try:
        f()
    except Exception as e:
        failed = True
        print(f.__name__, ": erreur", type(e).__name__, str(e)[:120] if f is journal else "")
sys.exit(1 if failed else 0)
