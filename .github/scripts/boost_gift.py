"""Booster offert : +1 booster à chaque joueur, une seule fois, le 12/12/2026 à 21h30 (heure de Paris).
Le script attend 21h30 s'il est lancé un peu avant, ne fait rien un autre jour, et pose un repère
dans la base (boostGifts/<id>) pour ne jamais créditer deux fois. Même calcul du stock que le serveur."""
import datetime, json, os, sys, time, urllib.parse, urllib.request, zoneinfo
sys.path.insert(0, os.path.dirname(__file__))
from send_push import auth_headers, DB

GIFT_ID, DAY, AT = "2026-12-12_2130", "2026-12-12", (21, 30)
TZ = zoneinfo.ZoneInfo("Europe/Paris")
d2n = lambda s: round(datetime.datetime.fromisoformat(s + "T00:00:00+00:00").timestamp() / 86400)
NOON_FROM, XMAS_DAY = d2n("2026-11-28"), d2n("2026-12-25")
def credN(d, h): return d + ((d - NOON_FROM + (1 if h else 0)) if d >= NOON_FROM else 0) - (2 if d > XMAS_DAY else (1 + (1 if h else 0)) if d == XMAS_DAY else 0)
NY_CRED = credN(d2n("2027-01-01"), 0)
def stock(b, day, half):
    if not b: return 5
    base = b["last"] if b.get("lastDay") == b.get("day") and b.get("last") is not None else credN(b.get("day") or day, 0)
    now = credN(day, half); ny = 1 if base < NY_CRED <= now else 0
    s = b.get("stock") or 0
    return min(max(5, s), s + max(0, now - base - ny)) + ny * 5

def req(method, path, body=None, etag=None, want_etag=False):
    h = {**auth_headers(), "Content-Type": "application/json"}
    if want_etag: h["X-Firebase-ETag"] = "true"
    if etag: h["if-match"] = etag
    r = urllib.request.Request(f"{DB}/{path}.json", data=None if body is None else json.dumps(body).encode(), method=method, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp: return resp.status, json.loads(resp.read() or b"null"), resp.headers.get("ETag")
    except urllib.error.HTTPError as e:
        return e.code, None, e.headers.get("ETag")

now = datetime.datetime.now(TZ)
if now.strftime("%Y-%m-%d") != DAY: print("Pas le bon jour : rien à faire."); sys.exit(0)
target = now.replace(hour=AT[0], minute=AT[1], second=0, microsecond=0)
if now < target: print(f"Attente jusqu'à {target:%H:%M}…"); time.sleep((target - now).total_seconds())

# repère « déjà donné » posé en premier (écriture conditionnelle : seulement s'il n'existe pas)
st, v, et = req("GET", f"boostGifts/{GIFT_ID}", want_etag=True)
if v: print("Booster déjà offert :", v); sys.exit(0)
st, _, _ = req("PUT", f"boostGifts/{GIFT_ID}", {"at": int(time.time() * 1000), "n": 1}, etag=et)
if st != 200: print("Repère non posé (déjà en cours ?) :", st); sys.exit(0)

seasons = req("GET", "config/seasons")[1] or {}
sy = max([2026] + [int(k) for k in seasons if k.isdigit() and (seasons[k] or {}).get("albumStart", (seasons[k] or {}).get("start", "9999")) <= now.strftime("%Y-%m-%dT%H:%M")])
SEASON = f"{sy}-{(sy + 1) % 100:02d}"
users = req("GET", "users")[1] or {}
album = req("GET", f"vignettes/{SEASON}", None)[1] or {}
players = sorted({u.get("player") for u in users.values() if isinstance(u, dict) and isinstance(u.get("player"), str)} | {k for k in album if not k.startswith("_")})
t = datetime.datetime.now(TZ); day = d2n(t.strftime("%Y-%m-%d")); half = 1 if t.hour >= 12 else 0
mark = {"day": day, "lastDay": day, "last": credN(day, half)}
ok = 0
for p in players:
    path = f"vignettes/{SEASON}/{urllib.parse.quote(p, safe='')}/boosters"
    for _ in range(5):
        st, b, et = req("GET", path, want_etag=True)
        cur = stock(b, day, half)
        nb = {**(b or {}), "stock": cur + 1, **mark}
        if not b: nb["welcome"] = True
        st, _, _ = req("PUT", path, nb, etag=et)
        if st == 200: ok += 1; print(f"{p}: {cur} -> {cur + 1}"); break
        time.sleep(0.5)
    else: print(f"{p}: ÉCHEC")
req("PATCH", f"boostGifts/{GIFT_ID}", {"done": int(time.time() * 1000), "players": ok})
print(f"Booster offert à {ok}/{len(players)} joueurs (saison {SEASON}).")
