"""Notifications push Happy Monday (lancé toutes les 10 min par la GitHub Action « push »).

Abonnements : pushSubs/{joueur}/{id} = {endpoint, keys{p256dh, auth}} (écrits par le site).
Déjà envoyé  : pushSent/... (pour ne jamais envoyer deux fois la même chose).
Notifications :
  - sondage ouvert                  → tous les abonnés, une fois par lundi
  - « plus que 3 h » (dès 18h30)    → abonnés qui n'ont pas répondu, une fois (hors dépanneurs et inactifs ;
                                       annulé si le sondage est complet à 15 et que config/pollAutoFull n'est pas à false)
  - booster disponible (7h-7h59) → abonnés qui ont au moins 1 booster et n'en ont ouvert aucun aujourd'hui, une fois par jour
  - 2ᵉ booster (midi, depuis le 28/11/2026) : rappel à 18h-18h59 si aucun booster n'a été ouvert depuis midi
                                       (passage de 7h raté : rien ce jour-là, jamais de booster le soir)
  - message d'un admin        → pushQueue/{id} = {by, title, body, to: joueur | [joueurs] | "__all"}
  - Le Vestiaire (chat)              → membres du salon abonnés, sauf salon coupé (chat/mute) ; une @mention passe toujours
                                       (bêta : admins seulement tant que config/chatOpen n'est pas à true)
  + message « sondage fermé » posté dans le Vestiaire général à la clôture
  - récap de la soirée prêt          → tous les abonnés, une fois, dès que la soirée est enregistrée (sessions/{date})
Préférences : pushPrefs/{joueur} = {boosters: false, recap: false…} pour les couper (le sondage ne peut pas être coupé).
Échanges de vignettes : plus de notification (retirée le 22/11/2026).
Plafond : 4 notifications automatiques par joueur et par jour (pushSent/cap/{jour}/{joueur}).
Robustesse : noms avec accents encodés dans les adresses ; une erreur dans un bloc n'arrête pas les autres
et ne fait jamais échouer l'Action (pas de mail d'erreur), elle est seulement écrite dans le journal.
"""
import datetime, json, os, sys, tempfile, time, traceback, urllib.parse, urllib.request, zoneinfo

DB = "https://happy-monday-a2404-default-rtdb.europe-west1.firebasedatabase.app"
SITE = "https://happy-monday.club/"
VAPID_SUB = "https://mootygraphie.github.io"  # identifiant de l'expéditeur : adresse web SANS chemin (exigé par py_vapid)
PARIS = zoneinfo.ZoneInfo("Europe/Paris")
DRY = os.environ.get("DRY_RUN", "").strip() in ("1", "true", "oui")
MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]


_TOKEN = {"v": None, "exp": 0}


def auth_headers():
    """Jeton d'accès administrateur à la base (compte de service : secret FIREBASE_SA, ou fichier
    FIREBASE_SA_FILE en local). Indispensable depuis que les règles de la base sont verrouillées."""
    sa = os.environ.get("FIREBASE_SA", "").strip()
    path = os.environ.get("FIREBASE_SA_FILE", "").strip()
    if not sa and not path:
        return {}
    if not _TOKEN["v"] or time.time() > _TOKEN["exp"] - 300:
        from google.oauth2 import service_account
        from google.auth.transport.requests import Request
        scopes = ["https://www.googleapis.com/auth/firebase.database", "https://www.googleapis.com/auth/userinfo.email"]
        cred = (service_account.Credentials.from_service_account_info(json.loads(sa), scopes=scopes) if sa
                else service_account.Credentials.from_service_account_file(path, scopes=scopes))
        cred.refresh(Request())
        _TOKEN["v"], _TOKEN["exp"] = cred.token, time.time() + 3000
    return {"Authorization": "Bearer " + _TOKEN["v"]}


def admin_auth():
    """SDK Admin Firebase (même compte de service) : gestion des identifiants de connexion."""
    import firebase_admin
    from firebase_admin import auth, credentials
    if not firebase_admin._apps:
        sa = os.environ.get("FIREBASE_SA", "").strip()
        path = os.environ.get("FIREBASE_SA_FILE", "").strip()
        firebase_admin.initialize_app(credentials.Certificate(json.loads(sa) if sa else path))
    return auth


def accounts_sync(now_ms):
    """Comptes : pseudos (users/{uid}/pseudo), identifiants sans fiche (authOrphans),
    réinitialisations de mot de passe (pwReset) et suppressions d'identifiants (authDelete)."""
    auth = admin_auth()
    users = req("users") or {}
    # 1. suppressions demandées (carte détachée, identifiant orphelin) : libère le pseudo
    for uid, r in (req("authDelete") or {}).items():
        print("Identifiant supprimé :", (r or {}).get("pseudo") or uid)
        if DRY:
            continue
        try:
            auth.delete_user(uid)
        except auth.UserNotFoundError:
            pass
        req(f"authDelete/{uid}", "DELETE")
        req(f"authOrphans/{uid}", "DELETE")
    # 2. mots de passe provisoires
    for rid, r in (req("pwReset") or {}).items():
        if not isinstance(r, dict):
            continue
        if r.get("status") != "wait":
            if (r.get("at") or 0) < now_ms - 7 * 86400000 and not DRY:
                req(f"pwReset/{rid}", "DELETE")
            continue
        print("Mot de passe réinitialisé :", r.get("player"))
        if DRY:
            continue
        try:
            auth.update_user(r["uid"], password=r["pwd"])
            req(f"pwReset/{rid}", "PUT", {"player": r.get("player"), "uid": r.get("uid"), "by": r.get("by"), "at": r.get("at"), "status": "done", "doneAt": now_ms})
        except Exception as e:  # identifiant introuvable, mot de passe refusé…
            req(f"pwReset/{rid}", "PUT", {"player": r.get("player"), "uid": r.get("uid"), "by": r.get("by"), "at": r.get("at"), "status": "error", "err": str(e)[:160]})
    # 3. pseudos manquants + identifiants sans fiche
    orphans = {}
    for u in auth.list_users().iterate_all():
        pseudo = (u.email or "").split("@")[0]
        if u.uid in users:
            if pseudo and not (users[u.uid] or {}).get("pseudo") and not DRY:
                req(f"users/{u.uid}/pseudo", "PUT", pseudo)
        elif pseudo != "chrono":  # compte de l'écran du match : sans fiche, par conception
            meta = u.user_metadata
            orphans[u.uid] = {"pseudo": pseudo, "created": meta.creation_timestamp or 0, "last": meta.last_sign_in_timestamp or 0}
    print("Identifiants sans fiche :", ", ".join(o["pseudo"] for o in orphans.values()) or "aucun")
    if not DRY:
        req("authOrphans", "PUT", orphans or None) if orphans else req("authOrphans", "DELETE")


def fetch(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=auth_headers()), timeout=30) as resp:
        return json.load(resp)


def req(path, method="GET", value=None):
    data = None if value is None else json.dumps(value).encode()
    r = urllib.request.Request(f"{DB}/{urllib.parse.quote(path, safe='/')}.json", data=data, method=method, headers={"Content-Type": "application/json", **auth_headers()})
    with urllib.request.urlopen(r, timeout=30) as resp:
        return json.load(resp)


def note(path, value):
    """Petite écriture de suivi (jamais bloquante) : dernier envoi réussi, erreur, abonnement mort."""
    if DRY:
        return
    try:
        req(path, "PUT", value)
    except Exception as e:
        print("suivi impossible", path, type(e).__name__, str(e)[:120])


def mark(path):
    if DRY:
        print("  (simulation) marquer", path)
    else:
        req(path, "PUT", True)


def main(fast=False):
    """fast=True : seulement les messages des admins, le Vestiaire et la Messagerie (passage éclair)."""
    subs = req("pushSubs") or {}
    test = "" if fast else os.environ.get("TEST_PLAYER", "").strip()
    key = os.environ.get("VAPID_PRIVATE_KEY", "")
    if not key and not DRY:
        sys.exit("VAPID_PRIVATE_KEY manquant")
    keyfile = None
    if key:
        f = tempfile.NamedTemporaryFile("w", suffix=".pem", delete=False)
        f.write(key)
        f.close()
        keyfile = f.name
    from pywebpush import webpush, WebPushException

    stats = {"envoyées": 0, "échecs": 0, "abonnements expirés": 0}

    def send(player, title, body, url, tag, quiet=False):
        """Renvoie True si c'est « réglé » (au moins un envoi réussi, ou plus aucun abonnement valide)."""
        ok = False
        items = list((subs.get(player) or {}).items())
        expired = 0
        for sid, s in items:
            if DRY:
                print(f"  (simulation) → {player} : {title} · {body}")
                ok = True
                continue
            try:
                for essai in range(3):  # panne passagère du service d'envoi (réseau, 429, 5xx) : deux nouvelles tentatives
                    try:
                        webpush(subscription_info={"endpoint": s["endpoint"], "keys": s["keys"]},
                                data=json.dumps({"title": title, "body": body, "url": url, "tag": tag, "quiet": quiet}),
                                vapid_private_key=keyfile, vapid_claims={"sub": VAPID_SUB}, ttl=6 * 3600,
                                headers={"Urgency": "high"}, timeout=10)  # sans « high », Android attend la fin de la veille du téléphone
                        break
                    except Exception as e:
                        code = getattr(getattr(e, "response", None), "status_code", None)
                        if essai == 2 or (code and code != 429 and code < 500):
                            raise
                        time.sleep(1 + 2 * essai)
                stats["envoyées"] += 1
                ok = True
                note(f"pushSubs/{player}/{sid}/ok", int(time.time() * 1000))  # dernier envoi réussi (fiche membre)
            except WebPushException as e:
                code = getattr(e.response, "status_code", None)
                if code in (404, 410):  # abonnement expiré ou révoqué : on le supprime
                    try:
                        if not DRY:
                            req(f"pushSubs/{player}/{sid}", "DELETE")
                    except Exception as er:
                        print("suppression abonnement impossible", player, type(er).__name__, str(er)[:120])
                    note(f"pushDead/{player}/{sid}", int(time.time() * 1000))  # le téléphone se réabonnera à sa prochaine ouverture
                    stats["abonnements expirés"] += 1
                    (subs.get(player) or {}).pop(sid, None)  # plus retenté pendant ce passage
                    expired += 1
                else:
                    stats["échecs"] += 1
                    print("échec", player, code, str(e)[:200])
                    note(f"pushSubs/{player}/{sid}/err", {"at": int(time.time() * 1000), "code": code or "?"})
            except Exception as e:  # une erreur sur un abonnement n'arrête pas les autres envois
                stats["échecs"] += 1
                print("échec", player, type(e).__name__, str(e)[:200])
        return ok or (items and expired == len(items))

    # Firebase Cloud Functions actives (config/pushFunctions = true) : Vestiaire, Messagerie, messages des admins
    # et tests partent tout de suite depuis Firebase ; cette Action ne s'occupe plus que des notifications programmées.
    fx = functions_on()
    # ── tests demandés depuis l'appli (Mon compte › Tester) : pushTest/{joueur} = {at}
    try:
        if fx:
            raise StopIteration
        for tp, tv in (req("pushTest") or {}).items():
            if not isinstance(tv, dict) or tv.get("done"):
                continue
            before = stats["envoyées"]
            if tp in subs:
                send(tp, "✅ Test réussi", "Tes notifications Happy Monday fonctionnent sur cet appareil.", "./", f"test-{tv.get('at')}")
            print("Test demandé :", tp, "→", stats["envoyées"] - before, "appareil(s)")
            if not DRY:
                req(f"pushTest/{tp}", "PUT", {"at": tv.get("at") or 0, "done": int(time.time() * 1000), "sent": stats["envoyées"] - before})
    except Exception as e:
        if not isinstance(e, StopIteration):
            print("Tests : erreur", type(e).__name__, str(e)[:200])

    if test:
        if test not in subs:
            sys.exit(f"Aucun abonnement pour « {test} ». Active d'abord les notifications dans le menu ☰ de l'appli.")
        send(test, "✅ Notifications activées", "Tu recevras ici les rappels du Happy Monday.", "./", "test")
        print(stats)
        return

    if not subs:
        print("Aucun abonné pour l'instant.")
        return
    prefs = req("pushPrefs") or {}
    allowed = lambda p, k: (prefs.get(p) or {}).get(k) is not False

    # ── messages des admins (file d'attente)
    supers = {}
    try:
        supers = req("config/superAdmins") or {}
        queue = {} if fx else (req("pushQueue") or {})
        for qid, q in queue.items():
            if not isinstance(q, dict) or q.get("sentAt"):
                continue
            if supers.get(q.get("by")) is not True:
                print("Demande ignorée (pas admin) :", qid, q.get("by"))
                if not DRY:
                    req(f"pushQueue/{qid}", "PATCH", {"sentAt": int(time.time() * 1000), "count": 0, "refused": True})
                continue
            to = q.get("to")
            if to == "__all":
                targets = list(subs)
            elif isinstance(to, (list, dict)):  # plusieurs joueurs choisis
                targets = [t for t in (to.values() if isinstance(to, dict) else to) if t in subs]
            else:
                targets = [to] if to in subs else []
            before = stats["envoyées"]
            print("Message de", q.get("by"), "→", q.get("to"), ":", q.get("title"))
            results = [send(p, (q.get("title") or "Happy Monday")[:60], (q.get("body") or "")[:200], f"./?nq={qid}", f"msg-{qid}") for p in targets]
            tries = (q.get("tries") or 0) + 1
            if not DRY and (any(results) or not targets or tries >= 6):  # réessaie aux passages suivants (6 fois max)
                req(f"pushQueue/{qid}", "PATCH", {"sentAt": int(time.time() * 1000), "count": stats["envoyées"] - before, "players": targets})
            elif not DRY:
                req(f"pushQueue/{qid}", "PATCH", {"tries": tries})
    except Exception as e:
        print("Messages : erreur", type(e).__name__, str(e)[:200])

    sent = req("pushSent") or {}
    now = datetime.datetime.now(PARIS)
    now_ms = time.time() * 1000
    today = now.date()
    day_iso = today.isoformat()
    monday = today if today.weekday() == 0 else today + datetime.timedelta(days=(7 - today.weekday()))
    mon_iso = monday.isoformat()
    mon_lbl = f"lundi {monday.day if monday.day > 1 else '1er'} {MOIS[monday.month - 1]}"

    # Plafond : 4 notifications automatiques par joueur et par jour, quoi qu'il arrive
    CAP = 4
    cap = dict((sent.get("cap") or {}).get(day_iso) or {})

    def auto_send(p, title, body, url, tag):
        """Envoi automatique compté dans le plafond du jour. Renvoie True si c'est réglé (envoyé, ou plafond atteint)."""
        n = cap.get(p) or 0
        if n >= CAP:
            print("  plafond du jour atteint :", p)
            return True
        ok = send(p, title, body, url, tag)
        if ok:
            cap[p] = n + 1
            try:
                mark_val(f"pushSent/cap/{day_iso}/{p}", cap[p])
            except Exception as e:
                print("plafond : écriture impossible", p, type(e).__name__)
        return ok

    def block(name, fn):
        """Un bloc qui plante ne bloque pas les autres et ne fait pas échouer l'Action."""
        try:
            fn()
        except Exception as e:
            print(f"{name} : erreur", type(e).__name__, str(e)[:200])
            traceback.print_exc()

    vote = {}

    # ── session annulée (avant ou après l'ouverture du sondage) : une notification à tous, une seule fois
    def do_cancel():
        v = req(f"sessionVotes/{mon_iso}") or {}
        if v.get("status") not in ("none", "cancelled") or (sent.get("cancel") or {}).get(mon_iso):
            return
        mon18 = datetime.datetime(monday.year, monday.month, monday.day, 18, 0, tzinfo=PARIS).timestamp() * 1000
        if now_ms >= mon18:
            return
        # lundi annulé d'avance (jusqu'à une reprise) : notifié le samedi 9h, à la place de l'ouverture du sondage
        if v.get("by") == "auto" and not ((now.weekday() == 5 and now.hour >= 9) or now.weekday() == 6 or now.weekday() == 0):
            return
        back = v.get("backDate") if v.get("msg") == "date" and v.get("backDate") else (monday + datetime.timedelta(days=7)).isoformat()
        try:
            bd = datetime.date.fromisoformat(back)
            back_lbl = f"{bd.day if bd.day > 1 else '1er'} {MOIS[bd.month - 1]}"
        except Exception:
            back_lbl = "la semaine prochaine"
        day_lbl = f"{monday.day if monday.day > 1 else '1er'} {MOIS[monday.month - 1]}"
        print("Session annulée :", mon_iso, "→ retour", back_lbl)
        mark(f"pushSent/cancel/{mon_iso}")
        for p in subs:
            auto_send(p, "🚫 Session Annulée", f"Pas foot le {day_lbl}.\nRDV le {back_lbl} !", "./#vote", f"cancel-{mon_iso}")

    def event_votes():
        """Réponses des événements de ce lundi à reporter dans le sondage (events/{id}/toPoll, bouton ★ Admin de l'événement).
        Mêmes règles que toPoll() dans index.html : Je viens = P, Je ne viens pas = A, 15 présents au plus,
        sans la liste d'attente, les « peut-être », les dépanneurs ni les inactifs."""
        evs = {i: e for i, e in (req("events") or {}).items() if e and e.get("d") == mon_iso and e.get("toPoll")}
        if not evs:
            return {}
        lst = lambda v: set(v if isinstance(v, list) else (v or {}).values())
        skip = lst(req("config/absents")) | lst(req("config/inactifs"))
        cap15 = req("config/pollAutoFull") is not False
        votes, n = {}, 0
        for i, e in evs.items():
            seats = 0
            for p, r in sorted((req(f"eventRsvp/{i}") or {}).items(), key=lambda x: x[1].get("at") or 0):
                v = {"Y": "P", "N": "A"}.get(r.get("s"))
                if v == "P":
                    k = 1 + (max(0, int(r.get("g") or 0)) if e.get("guests") else 0)
                    if e.get("max") and seats + k > e["max"]:
                        continue  # liste d'attente de l'événement
                    seats += k
                if not v or p in votes or p in skip or (v == "P" and cap15 and n >= 15):
                    continue
                votes[p] = v
                n += v == "P"
        return votes

    # ── ouverture automatique du sondage : samedi 9h (heure de Paris), sauf session annulée
    def do_auto_open():
        wd = now.weekday()  # samedi = 5, dimanche = 6
        sun_close = datetime.datetime(monday.year, monday.month, monday.day, 21, 30, tzinfo=PARIS) - datetime.timedelta(days=1)
        if not ((wd == 5 and now.hour >= 9) or (wd == 6 and now < sun_close)):
            return
        if req(f"sessionVotes/{mon_iso}"):
            return  # déjà ouvert, ou annulé par un admin
        print("Ouverture automatique du sondage :", mon_iso)
        if DRY:
            return
        try:
            pre = event_votes()
        except Exception as e:  # le sondage s'ouvre quoi qu'il arrive
            print("Réponses d'événement non reportées :", type(e).__name__, str(e)[:200])
            pre = {}
        if pre:
            print("Réponses reportées depuis l'événement :", len(pre))
        req(f"sessionVotes/{mon_iso}", "PUT", {"status": "open", "by": "auto", "at": int(now_ms), "closesAt": int(sun_close.timestamp() * 1000), **({"votes": pre} if pre else {})})
        req("chat/msgs/g", "POST", {"sys": "open", "by": "auto", "text": f"Le sondage est ouvert pour {mon_lbl}.", "at": {".sv": "timestamp"}})

    block("Ouverture auto", do_auto_open)

    def do_vote():
        nonlocal vote
        vote = req(f"sessionVotes/{mon_iso}") or {}
        if vote.get("status") != "open" or now_ms >= (vote.get("closesAt") or 0):
            return
        votes = vote.get("votes") or {}
        if not (sent.get("open") or {}).get(mon_iso):
            print("Sondage ouvert :", mon_iso)
            mark(f"pushSent/open/{mon_iso}")  # noté AVANT d'envoyer : jamais deux fois, même en cas de souci
            opened = vote.get("at") or now_ms
            if now_ms - opened > 12 * 3600 * 1000:  # ouvert il y a plus de 12 h (panne, rattrapage) : trop tard, on n'envoie pas
                print("  ouvert depuis plus de 12 h : notification non envoyée")
                return
            for p in subs:
                mine = {"P": "Présent", "A": "Absent", "B": "Blessé"}.get(votes.get(p))  # déjà répondu (ou réponse reportée d'un événement)
                auto_send(p, "🗓️ Le sondage est ouvert", f"Ta réponse pour {mon_lbl} est déjà notée : {mine}. Modifiable jusqu'à dimanche 21h30." if mine else f"Tu viens {mon_lbl} ? Réponds avant dimanche 21h30.", "./?n=vote#vote", f"open-{mon_iso}")
        n_pres = sum(1 for x in votes.values() if x == "P") + len(vote.get("plus") or {})
        if n_pres >= 15 and req("config/pollAutoFull") is not False:  # complet à 15 (présents + dépanneurs) : pas de rappel 3 h
            return
        if vote["closesAt"] - now_ms <= 3 * 3600 * 1000:
            done = (sent.get("rem3h") or {}).get(mon_iso) or {}
            lst = lambda v: set(v if isinstance(v, list) else (v or {}).values())
            skip = lst(req("config/absents")) | lst(req("config/inactifs"))  # dépanneurs (sur invitation) et inactifs : pas de rappel
            for p in subs:
                if p not in votes and p not in skip and not done.get(p):
                    print("Rappel 3 h :", p)
                    mark(f"pushSent/rem3h/{mon_iso}/{p}")
                    auto_send(p, "⏳ Plus que 3 h pour répondre", f"Le sondage pour {mon_lbl} se ferme ce soir à 21h30.", "./?n=vote#vote", f"rem-{mon_iso}")
    if fast:
        block("Annulation", do_cancel)
        block("Vestiaire", lambda: chat_push(subs, supers, sent, now_ms, send, allowed, prefs))
        block("Messagerie", lambda: dm_push(subs, supers, sent, now_ms, send, allowed))
        if stats["envoyées"] or stats["échecs"]:
            print(stats)
        return
    block("Annulation", do_cancel)
    block("Sondage", do_vote)

    # ── récap de la soirée prêt : dès qu'une soirée récente (aujourd'hui ou hier) est enregistrée
    def do_recap():
        dates = sorted(fetch(f"{DB}/sessions.json?shallow=true") or {})
        recent = [d for d in dates if (today - datetime.timedelta(days=1)).isoformat() <= d <= day_iso]
        for d in recent:
            if (sent.get("recap") or {}).get(d):
                continue
            ses = req(f"sessions/{d}") or {}
            ms = ses.get("matchs") or []
            if not ms:
                continue
            title = recap_headline(d, ms)
            print("Récap prêt :", d, "·", title)
            mark(f"pushSent/recap/{d}")
            for p in subs:
                if not allowed(p, "recap"):  # décochée dans Menu › Notifications (cochée par défaut)
                    continue
                auto_send(p, "📰 Le récap de la soirée est en ligne !", title, "./?n=recap#sessions", f"recap-{d}")
    block("Récap", do_recap)

    # ── clôture du sondage : message automatique dans le Vestiaire général
    def do_close():
        if vote.get("status") == "open" and (vote.get("closesAt") or 0) <= now_ms < (vote.get("closesAt") or 0) + 86400 * 1000 \
                and not (sent.get("chatClose") or {}).get(mon_iso):
            votes = vote.get("votes") or {}
            n = sum(1 for v in votes.values() if v == "P") + len(vote.get("plus") or {})
            print("Vestiaire : sondage fermé", mon_iso, n)
            mark(f"pushSent/chatClose/{mon_iso}")
            if not DRY:
                req("chat/msgs/g", "POST", {"sys": "close", "text": f"Le sondage est fermé : {n} présent{'s' if n > 1 else ''} {mon_lbl}.", "at": {".sv": "timestamp"}})
    block("Clôture", do_close)

    # ── Le Vestiaire : nouveaux messages
    # ── comptes : pseudos, mots de passe provisoires, identifiants à supprimer
    block("Comptes", lambda: accounts_sync(now_ms))

    # ── anniversaires : message dans le Vestiaire à 10h (date de naissance de « Mon compte »), une fois par an
    def do_bday():
        if now.hour != 10:
            return
        md = now.strftime("-%m-%d")
        done = ((sent.get("bday") or {}).get(str(now.year))) or {}
        for p, pr in (req("profiles") or {}).items():
            nais = (pr or {}).get("naissance") or ""
            if not nais.endswith(md) or done.get(p):
                continue
            try:
                age = now.year - int(nais[:4])
            except ValueError:
                age = 0
            print("Anniversaire :", p, age)
            if not DRY:
                req("chat/msgs/g", "POST", {"sys": "bday", "who": p, "text": f"🎂 Joyeux anniversaire @{p} !" + (f" {age} ans aujourd'hui, toute l'équipe te souhaite une belle journée ⚽" if 0 < age < 100 else " Toute l'équipe te souhaite une belle journée ⚽"), "at": {".sv": "timestamp"}})
            mark(f"pushSent/bday/{now.year}/{p}")
    block("Anniversaires", do_bday)

    # ── 1er avril 2027 à 7h : une notification illisible (coupée avec config/avrilOff, ★ Options)
    def do_avril():
        if day_iso != "2027-04-01" or not 7 <= now.hour < 10:
            return
        if req("config/avrilOff") is True:
            return
        done = sent.get("avril") or {}
        for p in list(subs):
            if done.get(p):
                continue
            print("1er avril :", p)
            mark(f"pushSent/avril/{p}")
            auto_send(p, "=,=m$)è!èç`mù", "%£µ¤ ù^$*§ !:;=)àç_è-('\"é& ~#{[|`\\^@]} 0x7F ¨%µ£ ???", "./", "avril")
    block("1er avril", do_avril)

    # ── chasse au ballon : le mercredi à 10h, le ballon de la semaine apparaît dans l'appli ; annonce dans le Vestiaire, une fois
    def do_hunt():
        if now.weekday() != 2 or now.hour < 10:
            return
        if (sent.get("hunt") or {}).get(day_iso):
            return
        seasons = sorted(k for k in (fetch(f"{DB}/vignettes.json?shallow=true") or {}) if "-" in k)
        if not seasons:
            return
        sy = int(seasons[-1][:4])
        trades_end = ((req("config/seasons") or {}).get(str(sy)) or {}).get("tradesEnd") or f"{sy + 1}-07-31T23:59"
        if now.strftime("%Y-%m-%dT%H:%M") > trades_end:
            return
        print("Ballon caché : annonce du", day_iso)
        if not DRY:
            req("chat/msgs/g", "POST", {"sys": "huntOn", "by": "Happy Monday", "text": "⚽ Un ballon s'est caché quelque part dans l'appli. Le premier qui le trouve gagne un booster bonus !", "at": {".sv": "timestamp"}})
        mark(f"pushSent/hunt/{day_iso}")
    block("Ballon caché", do_hunt)

    # ── fin de saison : rappel aux super admins de verrouiller l'album (★ Admin › « Terminer l'album de la saison »).
    # Le lendemain de la fin officielle à 11h, puis tous les 3 jours, tant que vgArchive/{saison} n'existe pas.
    def do_album_lock():
        if now.hour != 11:
            return
        for sy_s, cfg in sorted((req("config/seasons") or {}).items()):
            end = (cfg or {}).get("end") or ""
            if not sy_s.isdigit() or not end or day_iso <= end:
                continue
            key = f"{sy_s}-{(int(sy_s) + 1) % 100:02d}"
            days = (today - datetime.date.fromisoformat(end[:10])).days
            if days > 60 or (days - 1) % 3 or (sent.get("albumLock") or {}).get(key, {}).get(day_iso):
                continue
            if fetch(f"{DB}/vgArchive/{key}/sy.json") is not None:
                continue
            mark(f"pushSent/albumLock/{key}/{day_iso}")  # noté AVANT d'envoyer : jamais deux fois
            lbl = f"{key[2:4]}/{key[5:7]}"
            chefs = req("config/chefs") or supers
            for p in [s for s, ok in chefs.items() if ok is True and s in subs]:
                print("Album à verrouiller :", key, "→", p)
                auto_send(p, f"🔒 Album {lbl} à terminer", f"La saison est finie : ouvre l'album, page ★ Admin, et touche « Terminer l'album de la saison » pour figer prix, cartes et photos.", "./?n=vg#vignettes", f"albumlock-{key}")
    block("Album à verrouiller", do_album_lock)

    # ── événements du club : rappel à 18h, X jours avant (réglé à la création), à ceux qui viennent (ou peut-être), une fois
    def do_event_reminders():
        if now.hour != 18:
            return
        done = sent.get("evrem") or {}
        evs = req("events") or {}
        rsvp = req("eventRsvp") or {}
        for eid, ev in evs.items():
            if not isinstance(ev, dict) or ev.get("pub") is False or done.get(eid):
                continue
            rem = ev.get("rem", 1)
            try:
                rem = int(rem)
                day = datetime.date.fromisoformat(ev.get("d") or "")
            except (TypeError, ValueError):
                continue
            if rem <= 0 or (day - today).days != rem:
                continue
            mark(f"pushSent/evrem/{eid}")  # noté AVANT d'envoyer : jamais deux fois
            h = (ev.get("h") or "").replace(":", "h")
            quand = "C'est demain" if rem == 1 else f"C'est dans {rem} jours"
            body = f"{quand}{' à ' + h if h else ''}{' · ' + ev['loc'] if ev.get('loc') else ''}."
            for p, r in (rsvp.get(eid) or {}).items():
                if isinstance(r, dict) and r.get("s") in ("Y", "M") and p in subs:
                    print("Rappel événement :", ev.get("t"), "→", p)
                    auto_send(p, f"{ev.get('emo') or '📅'} {ev.get('t') or 'Événement'}"[:60], body[:200], "./", f"ev-{eid}")
    block("Événements", do_event_reminders)

    # ── Le Vestiaire : nouveaux messages
    block("Vestiaire", lambda: chat_push(subs, supers, sent, now_ms, send, allowed, prefs))
    block("Messagerie", lambda: dm_push(subs, supers, sent, now_ms, send, allowed))

    # ── propositions d'échange de vignettes reçues (une notification par proposition)
    def do_trades():
        seasons = sorted(k for k in (fetch(f"{DB}/vignettes.json?shallow=true") or {}) if "-" in k)
        if not seasons:
            return
        T = req(f"vignettes/{seasons[-1]}/_trades") or {}
        done = sent.get("trade") or {}
        for tid, t in T.items():
            if not isinstance(t, dict) or t.get("status") != "wait" or done.get(tid):
                continue
            if (t.get("at") or 0) < now_ms - 24 * 3600 * 1000:
                mark(f"pushSent/trade/{tid}")  # trop ancienne (premier passage) : on ne la notifie pas
                continue
            to, frm = t.get("to"), t.get("from")
            if not to or not allowed(to, "trades") or to not in subs:  # pas d'abonnement : rien à envoyer (la cloche l'affiche)
                mark(f"pushSent/trade/{tid}")
                continue
            n = len(t.get("give") or [])
            gift = not (t.get("get") or [])
            ask = not n  # demande de don : rien proposé en échange
            nq = len(t.get("get") or [])
            print("Échange :", frm, "→", to)
            if send(to, f"🎁 {frm} t'offre {'une carte' if n == 1 else f'{n} cartes'}" if gift else f"🙏 {frm} te demande {'une carte' if nq == 1 else f'{nq} cartes'} en don" if ask else f"🔄 {frm} te propose un échange", "À voir dans Vignettes · Échanges.", "./?n=trades#vignettes", f"trade-{tid}"):
                mark(f"pushSent/trade/{tid}")
    block("Échanges", do_trades)

    # ── boosters de vignettes : 7h00-7h59 (booster de minuit) et 18h00-18h59 (booster de midi, depuis le 28/11/2026)
    # passage raté = rien pour ce créneau
    NOON_FROM = (datetime.date(2026, 11, 28) - datetime.date(1970, 1, 1)).days
    noel_off, ny_off = req("config/noelOff") is True, req("config/nyOff") is True  # ★ Options, Jours spéciaux
    def cred_n(d, h):  # n° du dernier crédit (minuit, puis midi à partir de NOON_FROM) : même calcul que l'appli
        # 25 décembre 2026 : ni minuit ni midi (le calendrier de Noël les remplace)
        x = (datetime.date(2026, 12, 25) - datetime.date(1970, 1, 1)).days
        return d + ((d - NOON_FROM + h) if d >= NOON_FROM else 0) - (0 if noel_off else 2 if d > x else (1 + h) if d == x else 0)
    # 1er janvier 2027 : le crédit de minuit vaut 5 boosters au lieu d'un (même calcul que l'appli et le serveur)
    NY_CRED = cred_n((datetime.date(2027, 1, 1) - datetime.date(1970, 1, 1)).days, 0)
    def do_boost():
        pm = now.hour == 18
        am_h = 10 if day_iso == "2026-12-29" else 7  # rappel du matin à 7h depuis le 30/12/2026 (10h avant)
        if now.hour != am_h and not pm:
            return
        if pm and (today - datetime.date(1970, 1, 1)).days < NOON_FROM:
            return
        seasons = sorted(k for k in (fetch(f"{DB}/vignettes.json?shallow=true") or {}) if "-" in k)
        if not seasons:
            return
        season = seasons[-1]
        # saison des vignettes terminée (config/seasons, ★ Saisons) : boosters en pause, aucun rappel
        sy = int(season[:4])
        trades_end = ((req("config/seasons") or {}).get(str(sy)) or {}).get("tradesEnd") or f"{sy + 1}-07-31T23:59"
        if now.strftime("%Y-%m-%dT%H:%M") > trades_end:
            return
        V = req(f"vignettes/{season}") or {}
        day = (today - datetime.date(1970, 1, 1)).days
        slot = day_iso + ("-pm" if pm else "")
        done = (sent.get("boost") or {}).get(slot) or {}
        # ouvert depuis le dernier crédit (minuit pour 7h, midi pour 18h) : pas de rappel
        since = datetime.datetime.combine(today, datetime.time(12 if pm else 0, 0), PARIS).timestamp() * 1000
        logs = req(f"vignettesLog/{season}") or {}
        for p in subs:
            b = (V.get(p) or {}).get("boosters")
            if not b or done.get(p) or not allowed(p, "boosters"):
                continue
            # déjà ouvert un booster aujourd'hui (journal des ouvertures, hors échanges) : pas de rappel
            if any(isinstance(e, dict) and e.get("cards") and (e.get("at") or 0) >= since for e in (logs.get(p) or {}).values()):
                continue
            base = b.get("last") if b.get("lastDay") == b.get("day") and b.get("last") is not None else cred_n(b.get("day") or day, 0)
            cur = cred_n(day, 1 if pm else 0)
            ny = 1 if not ny_off and base < NY_CRED <= cur else 0
            stock = min(max(5, b.get("stock") or 0), (b.get("stock") or 0) + max(0, cur - base - ny)) + ny * 5
            if stock > 0:
                print("Boosters :", p, stock, "(18h)" if pm else "(matin)")
                mark(f"pushSent/boost/{slot}/{p}")
                title = "🎆 Bonne année ! Le club t'offre 5 boosters" if ny else "🎁 Ton nouveau booster est disponible !"
                auto_send(p, title, "Ouvre-le dans Vignettes." if stock == 1 else f"{stock} boosters t'attendent dans Vignettes.", "./?n=vg#vignettes", f"boost-{slot}")
    block("Boosters", do_boost)
    print(stats)


def functions_on():
    """True quand les Cloud Functions envoient le Vestiaire, la Messagerie, les messages et les tests."""
    try:
        return req("config/pushFunctions") is True
    except Exception:
        return False


def chat_push(subs, supers, sent, now_ms, send, allowed=lambda p, k: True, prefs=None):
    """Un push par salon et par personne, regroupant les messages arrivés depuis le dernier passage."""
    import re
    if functions_on():
        return
    open_all = req("config/chatOpen") is True
    rooms = req("chat/rooms") or {}
    rooms.setdefault("g", {})
    reads = req("chat/read") or {}
    mutes = req("chat/mute") or {}
    done = sent.get("chat") or {}
    allowed_people = set(subs) if open_all else {p for p in subs if supers.get(p) is True}
    window = now_ms - 2 * 3600 * 1000  # rien de plus vieux que 2 h (premier passage, panne de l'Action)
    for rid, room in rooms.items():
        if not isinstance(room, dict):
            continue
        gen = rid == "g"
        if not gen and not room.get("name"):
            continue
        name = "Le Vestiaire" if gen else room.get("name")
        members = allowed_people if gen else {p for p in (room.get("members") or {}) if p in allowed_people}
        if not members:
            continue
        msgs = fetch(f"{DB}/chat/msgs/{rid}.json?orderBy=%22$key%22&limitToLast=30") or {}
        L = sorted(((k, m) for k, m in msgs.items() if isinstance(m, dict)), key=lambda x: x[0])
        for p in members:
            read = max(window, (reads.get(p) or {}).get(rid) or 0, (reads.get(p) or {}).get("_init") or 0)
            last_push = (done.get(p) or {}).get(rid) or 0
            since = max(read, last_push)
            keep = lambda m: m.get("by") != p and m.get("sys") not in ("open", "club")
            new = [m for _, m in L if (m.get("at") or 0) > since and keep(m)]
            unread = [m for _, m in L if (m.get("at") or 0) > read and keep(m)]  # tout ce qui n'est pas lu : cumulé dans la même notification
            if not new:
                continue
            top = max(m.get("at") or 0 for m in new)
            ment = [m for m in new if (not m.get("sys") and re.search("@" + re.escape(p) + r"(?![\wÀ-ÿ])", m.get("text") or "")) or (m.get("sys") == "bday" and m.get("who") == p)]
            tous = [m for m in new if not m.get("sys") and re.search(r"@tous(?![\wÀ-ÿ])", m.get("text") or "", re.I)]
            # cloche coupée sur ce salon, ou notifications du Vestiaire désactivées : seulement les mentions et @tous
            only_ment = ((prefs or {}).get(p) or {}).get("chatMentions") is True
            if ((mutes.get(p) or {}).get(rid) or not allowed(p, "chat") or only_ment) and not ment and not tous:
                mark_val(f"pushSent/chat/{p}/{rid}", top)
                continue
            last = ment[-1] if ment else tous[-1] if tous else new[-1]
            fmt = lambda m: (m.get("text") or "") if m.get("sys") else f"{m.get('by')} : {m.get('text') or ''}"
            # une seule notification par salon (même étiquette) qui se remplace : compteur de non-lus et derniers messages
            line = fmt(last) if (ment or tous) else "\n".join(fmt(m)[:80] for m in unread[-3:])
            if ment and ment[-1].get("sys") == "bday":
                title = "🎂 Joyeux anniversaire !"
            elif ment:
                title = f"@ {ment[-1].get('by')} t'a mentionné · {name}"
            elif tous:
                title = f"📣 {tous[-1].get('by')} → tous · {name}"
            else:
                title = f"💬 {name}" + (f" · {len(unread)} nouveaux messages" if len(unread) > 1 else "")
            # sans mention, pas de nouvelle sonnerie si la notification précédente du salon date de moins de 10 min et n'est pas lue
            quiet = not ment and not tous and last_push > read and now_ms - last_push < 2 * 60 * 1000
            print("Vestiaire :", p, rid, len(new), "/", len(unread), "non lus", "mention" if ment else "", "discret" if quiet else "")
            if send(p, title[:60], line[:240], f"./?n=chat&r={rid}", f"chat-{rid}", quiet):
                mark_val(f"pushSent/chat/{p}/{rid}", top)


def dm_push(subs, supers, sent, now_ms, send, allowed=lambda p, k: True):
    """Messagerie (messages privés) : un push par conversation et par destinataire."""
    from urllib.parse import quote
    if functions_on():
        return
    open_all = req("config/chatOpen") is True
    idx = req("chat/dmIdx") or {}
    reads = req("chat/read") or {}
    done = (sent.get("dm") or {})
    window = now_ms - 2 * 3600 * 1000
    for p, convs in idx.items():
        if p not in subs or not isinstance(convs, dict) or not (open_all or supers.get(p) is True) or not allowed(p, "dm"):
            continue
        for k, c in convs.items():
            if not isinstance(c, dict) or (c.get("at") or 0) <= window:
                continue
            seen = max(window, (done.get(p) or {}).get(k) or 0, (reads.get(p) or {}).get("dm:" + k) or 0)
            if (c.get("at") or 0) <= seen:
                continue
            msgs = fetch(f"{DB}/chat/dm/{quote(k)}/msgs.json?orderBy=%22$key%22&limitToLast=20") or {}
            new = [m for _, m in sorted(msgs.items()) if isinstance(m, dict) and (m.get("at") or 0) > seen and m.get("by") != p]
            if not new:
                continue
            top = max(m.get("at") or 0 for m in new)
            who = new[-1].get("by") or c.get("with") or "?"
            read = max(window, (reads.get(p) or {}).get("dm:" + k) or 0)
            unread = [m for _, m in sorted(msgs.items()) if isinstance(m, dict) and (m.get("at") or 0) > read and m.get("by") != p]
            last_push = (done.get(p) or {}).get(k) or 0
            title = f"💬 {who}" + (f" · {len(unread)} messages" if len(unread) > 1 else "")
            quiet = last_push > read and now_ms - last_push < 2 * 60 * 1000
            print("Messagerie :", p, "←", who, len(new), "/", len(unread), "discret" if quiet else "")
            if send(p, title[:60], "\n".join((m.get("text") or "")[:80] for m in unread[-3:])[:240], f"./?n=chat&r={quote('dm:' + k)}", f"dm-{k}", quiet):
                mark_val(f"pushSent/dm/{p}/{k}", top)


def recap_headline(date, ms):
    """Même titre que la page Sessions (_crHeadline) : même classement, même tirage (empreinte FNV-1a de « date|h »)."""
    TL = {"Rouge": "Roses", "Vert": "Jaunes", "Bleue": "Bleus"}
    st = {}
    for m in ms:
        a, b, sa, sb = m.get("eqA"), m.get("eqB"), m.get("scoreA") or 0, m.get("scoreB") or 0
        for t in (a, b):
            st.setdefault(t, {"t": t, "pts": 0, "gf": 0, "ga": 0})
        st[a]["gf"] += sa; st[a]["ga"] += sb; st[b]["gf"] += sb; st[b]["ga"] += sa
        if sa > sb: st[a]["pts"] += 3
        elif sb > sa: st[b]["pts"] += 3
        else: st[a]["pts"] += 1; st[b]["pts"] += 1
    stand = sorted(st.values(), key=lambda x: (-x["pts"], -(x["gf"] - x["ga"]), -x["gf"]))
    if not stand:
        return "Soirée sans match"
    h = 2166136261
    for ch in date + "|h":
        h ^= ord(ch); h = (h * 16777619) & 0xFFFFFFFF
    pick = lambda L: L[h % len(L)]
    w, s2 = stand[0], (stand[1] if len(stand) > 1 else None)
    W, X = TL.get(w["t"], w["t"]), (TL.get(s2["t"], s2["t"]) if s2 else "")
    if s2 and s2["pts"] == w["pts"]:
        return pick([f"Coude à coude entre les {W} et les {X}", f"{W} et {X} se neutralisent", f"Impossible de départager les {W} et les {X}"])
    gap = w["pts"] - s2["pts"] if s2 else 99
    adj = {"Rouge": "rose", "Vert": "jaune", "Bleue": "bleue"}.get(w["t"], W.lower())
    if gap >= 6:
        L = [f"Les {W} écrasent la soirée", f"Récital des {W}", f"Personne n'arrête les {W}", f"Les {W} au-dessus du lot"]
    elif gap >= 3:
        L = [f"Les {W} raflent la mise", f"Soirée {adj} !", f"Les {W} prennent le pouvoir", f"Les {W} s'imposent"]
    else:
        L = [f"Les {W} l'emportent sur le fil", f"Les {W} gagnent d'un souffle", f"Victoire au finish pour les {W}"]
    return pick(L)


def mark_val(path, value):
    if DRY:
        print("  (simulation) marquer", path, value)
    else:
        req(path, "PUT", value)


def activity():
    """Empreinte légère de ce qui peut déclencher un envoi rapide (quelques Ko) :
    demandes des admins, dernier message de chaque salon, index de la Messagerie."""
    q = tuple(sorted((fetch(f"{DB}/pushQueue.json?shallow=true") or {}).keys())) + tuple(sorted((k, json.dumps(v, sort_keys=True)) for k, v in (fetch(f"{DB}/pushTest.json") or {}).items()))
    rooms = sorted(set((fetch(f"{DB}/chat/rooms.json?shallow=true") or {}).keys()) | {"g"})
    last = tuple((r, tuple((fetch(f"{DB}/chat/msgs/{urllib.parse.quote(r)}.json?orderBy=%22$key%22&limitToLast=1") or {}).keys())) for r in rooms)
    dm = json.dumps(fetch(f"{DB}/chat/dmIdx.json") or {}, sort_keys=True)
    t = datetime.datetime.now(PARIS).date()
    mon = t if t.weekday() == 0 else t + datetime.timedelta(days=7 - t.weekday())
    sv = fetch(f"{DB}/sessionVotes/{mon.isoformat()}/status.json")
    return (q, last, dm, sv)


def watch(seconds):
    """Reste éveillé ~9 min : regarde toutes les 15 s s'il se passe quelque chose et envoie aussitôt.
    cron-job.org relance l'Action toutes les 10 min : la surveillance est quasi continue."""
    if functions_on():  # les Cloud Functions envoient déjà tout cela à la seconde : inutile de rester éveillé
        print("Surveillance inutile : Cloud Functions actives.")
        return
    end = time.time() + seconds
    try:
        prev = activity()
    except Exception as e:
        print("Surveillance : erreur", type(e).__name__, str(e)[:200])
        prev = None
    n = 0
    while time.time() < end - 15:
        time.sleep(15)
        try:
            cur = activity()
        except Exception as e:
            print("Surveillance : erreur", type(e).__name__, str(e)[:200])
            continue
        if cur != prev:
            n += 1
            print(time.strftime("%H:%M:%S"), "→ activité, passage éclair")
            try:
                main(fast=True)
            except SystemExit:
                pass
            except Exception:
                traceback.print_exc()
            prev = cur
    print("Surveillance terminée :", n, "passage(s) éclair")


if __name__ == "__main__":
    # Notifications programmées passées sur Firebase (config/pushScheduled = true) : l'Action ne fait plus rien,
    # sauf un test demandé à la main (TEST_PLAYER) ou une simulation (DRY_RUN).
    try:
        if req("config/pushScheduled") is True and not os.environ.get("TEST_PLAYER", "").strip() and not DRY:
            print("Notifications programmées envoyées par Firebase (config/pushScheduled) : rien à faire ici.")
            sys.exit(0)
    except SystemExit:
        raise
    except Exception as e:
        print("Lecture de config/pushScheduled impossible :", type(e).__name__)
    try:
        main()
    except SystemExit:
        raise
    except Exception:  # panne générale (réseau, base) : écrite dans le journal, sans faire échouer l'Action
        traceback.print_exc()
    w = os.environ.get("WATCH", "").strip()
    if w.isdigit() and int(w) > 0 and not DRY and not os.environ.get("TEST_PLAYER", "").strip():
        watch(int(w))
