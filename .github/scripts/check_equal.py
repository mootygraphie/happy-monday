"""Egalite des chances entre joueurs dans les boosters, en LECTURE SEULE (requetes GET uniquement).

Lance par .github/workflows/check-pool.yml. Le depot est public : que des nombres, aucun nom de joueur ni de carte.
Methode : les boosters ouverts le meme jour (meme liste de tirage) sont redistribues au hasard entre les joueurs.
Si le tirage ignore qui ouvre, les vrais ecarts entre joueurs ressemblent a ceux de ces melanges.
p = part des melanges au moins aussi inegaux que la realite ; un p tres petit (< 0,01) signalerait une inegalite.
"""
import datetime
import os
from collections import Counter, defaultdict
from zoneinfo import ZoneInfo

import numpy as np
import requests

from check_pool import DB, RAR, SEASON, headers, lst

N_MIX = 2000
PARIS = ZoneInfo("Europe/Paris")


def load(h):
    def get(path):
        r = requests.get(f"{DB}/{path}.json", headers=h, timeout=60)
        r.raise_for_status()
        return r.json() or {}
    return get(f"vgPool/{SEASON}"), get(f"vignettesLog/{SEASON}"), get("config/superAdmins"), get("eggs")


def personal(pool, log, eggs):
    """Cartes reservees a un seul joueur (anniversaire, kit) : ne doivent jamais etre tirables."""
    own = lambda k: k.startswith("b:") or k == "g:vintage"
    keys = lst(pool.get("pan")) + [k for t in "phn" for r in RAR for k in lst((pool.get(t) or {}).get(r))]
    print("cartes personnelles dans la liste de tirage :", sum(map(own, keys)))
    drawn = [k for L in log.values() for e in L.values() if isinstance(e, dict) for k in lst(e.get("cards")) + [e.get("gift") or ""] if own(k)]
    print("cartes personnelles deja sorties d'un tirage :", len(drawn))
    print("joueurs ayant une carte d'anniversaire :", sum(bool((e or {}).get("bday")) for e in eggs.values()))


def boosters(pool, log):
    rar = {k: r for t in "phn" for r in RAR for k in lst((pool.get(t) or {}).get(r))}
    rar.update({k: "M" for k in lst(pool.get("pan"))})
    out = []
    for p, L in log.items():
        for e in L.values():
            c = lst(e.get("cards")) if isinstance(e, dict) else []
            if len(c) == 5 and isinstance(e.get("at"), (int, float)):
                out.append((p, datetime.datetime.fromtimestamp(e["at"] / 1000, PARIS).date(), c, [rar.get(k, "?") for k in c]))
    return out


def test(B, admins, label, rng):
    names = sorted({b[0] for b in B})
    if len(names) < 2:
        print(label, ": pas assez de boosters")
        return {}
    who = np.array([names.index(b[0]) for b in B])
    cards = {k: i for i, k in enumerate(sorted({k for b in B for k in b[2]}))}
    X = np.array([[b[3].count(r) for r in "CRELM"] for b in B], float)
    ids = np.array([[cards[k] for k in b[2]] for b in B])
    adm = np.array([admins.get(n) is True for n in names])
    days = defaultdict(list)
    for i, b in enumerate(B):
        days[b[1]].append(i)
    days = [np.array(v) for v in days.values()]
    n = np.bincount(who, minlength=len(names))
    mean = X.mean(0)
    keep = mean > 0

    def stats(w):
        T = np.stack([np.bincount(w, X[:, j], len(names)) for j in range(X.shape[1])], 1)
        E = n[:, None] * mean
        chi = (((T - E) ** 2)[:, keep] / E[:, keep]).sum()
        pairs = np.bincount((w[:, None] * len(cards) + ids).ravel(), minlength=len(names) * len(cards))
        distinct = (pairs > 0).sum()  # peu de cartes differentes = trop de doubles
        top = T[:, 2:].sum(1)
        a = abs(top[adm].sum() / max(1, n[adm].sum()) - top[~adm].sum() / max(1, n[~adm].sum()))
        return chi, distinct, a

    real = stats(who)
    mix = []
    for _ in range(N_MIX):
        w = who.copy()
        for d in days:
            w[d] = w[rng.permutation(d)]
        mix.append(stats(w))
    mix = np.array(mix)
    p = lambda j: (1 + (mix[:, j] >= real[j]).sum()) / (N_MIX + 1)
    lo = (1 + (mix[:, 1] <= real[1]).sum()) / (N_MIX + 1)
    res = {"raretes": p(0), "doubles": min(1, 2 * min(p(1), lo)), "admins": p(2)}
    print(f"{label} : {len(B)} boosters, {len(names)} joueurs")
    print("  cartes par rarete :", ", ".join(f"{k} {v / 5:.1%}" for k, v in zip(("communes", "rares", "epiques", "legendaires", "mythiques"), mean)))
    print(f"  raretes selon le joueur : p = {res['raretes']:.3f}")
    print(f"  cartes deja possedees (doubles) : p = {res['doubles']:.3f}")
    print(f"  admins contre les autres (epiques et mieux) : p = {res['admins']:.3f}")
    return res


def main():
    pool, log, admins, eggs = load(headers())
    personal(pool, log, eggs)
    B, rng = boosters(pool, log), np.random.default_rng(2026)
    print("cartes tirees absentes de la liste actuelle :", Counter(r for b in B for r in b[3])["?"])
    test(B, admins, "Toute la saison", rng)
    since = datetime.date(2026, 12, 25)
    test([b for b in B if b[1] >= since], admins, "Depuis le 25/12", rng)


if __name__ == "__main__":
    main()
