/* Happy Monday : notifications instantanées (Firebase Cloud Functions, 2e génération).

   Chaque écriture dans la base déclenche l'envoi tout de suite, sans attendre la GitHub Action :
     - chat/msgs/{salon}/{id}      nouveau message du Vestiaire  → membres du salon
     - chat/dm/{conv}/msgs/{id}    nouveau message privé         → le destinataire
     - pushQueue/{id}              message d'un admin      → les joueurs choisis
     - pushTest/{joueur}           « Tester » dans Mon compte    → le joueur
     - sessionVotes/{date}         sondage complet à 15 / place libérée → tous, ou admins + non-répondants
                                   (actif même sans config/pushFunctions ; coupé si config/pollAutoFull = false)
   Fonctions appelables (onCall) « vg* » : vignettes côté serveur (boosters, Noël, bingo, chasse, cadeaux, échanges),
   et wallet* : carte de membre Apple/Google Wallet (voir wallet.js).
   Mêmes règles que .github/scripts/send_push.py (salons coupés, préférences, mentions, regroupement par salon,
   abonnements expirés supprimés). Tant que config/pushFunctions n'est pas à true, ces fonctions ne font rien :
   la GitHub Action garde la main, il n'y a jamais de doublon.
   La clé privée d'envoi est le secret VAPID_PRIVATE_KEY (Secret Manager), jamais dans le code. */
const { onValueCreated, onValueWritten } = require("firebase-functions/v2/database");
const { setGlobalOptions, logger } = require("firebase-functions/v2");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const webpush = require("web-push");
const crypto = require("crypto");

admin.initializeApp();
const VAPID_PRIVATE_KEY = defineSecret("VAPID_PRIVATE_KEY");
const VAPID_PUBLIC = "BGxfqQdoByJuJgkMHi-mXdgMK7LayFhva1K8-2p0v952HOsTxOHTVwsKw2uqWRJcHpdj6495CgZGqiRWVVK5Rv0";
const INSTANCE = process.env.HM_DB_INSTANCE || "happy-monday-a2404-default-rtdb"; // réglable pour les tests (émulateur)
const WINDOW = 2 * 3600 * 1000; // rien de plus vieux que 2 h
const DAY = 24 * 3600;
const QUIET = 10 * 60 * 1000;   // regroupement : pas de nouvelle sonnerie pendant 10 min si rien n'a été lu

// garde-fous de coût : peu d'instances, peu de mémoire, temps limité
setGlobalOptions({ region: process.env.HM_REGION || "europe-west1", // même région que la base (europe-west1) ; réglable pour l'émulateur
  maxInstances: 3, memory: "256MiB", timeoutSeconds: 60 });
const opts = ref => ({ ref, instance: INSTANCE, secrets: [VAPID_PRIVATE_KEY] });

// toutes les lectures et écritures passent par la base qui a déclenché la fonction (db = ev.data.ref.root)
const getter = db => async p => (await db.child(p).get()).val();
const mentionRe = name => new RegExp("@" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\wÀ-ÿ])");
const tousRe = /@tous(?![\wÀ-ÿ])/i;

// La clé est enregistrée au format PEM (celui du script Python de l'Action) : web-push veut la clé brute (32 octets, base64url).
let rawKey = null;
function vapidKey() {
  if (rawKey) return rawKey;
  const k = String(VAPID_PRIVATE_KEY.value() || "").trim().replace(/\\n/g, "\n");
  rawKey = k.includes("BEGIN") ? crypto.createPrivateKey(k).export({ format: "jwk" }).d : k;
  return rawKey;
}

/** Envoie à tous les appareils d'un joueur. Renvoie true si au moins un envoi a réussi. */
async function send(db, player, subsOfPlayer, payload) {
  webpush.setVapidDetails("https://mootygraphie.github.io", VAPID_PUBLIC, vapidKey());
  let ok = false;
  const { ttl, ...data } = payload; // ttl : durée de garde (s) par Google / Apple si le téléphone est éteint
  // urgence « high » : sans elle, Android garde la notification tant que le téléphone est en veille
  const once = s => webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(data), { TTL: ttl || 6 * 3600, urgency: "high", timeout: 10000 });
  await Promise.all(Object.entries(subsOfPlayer || {}).map(async ([sid, s]) => {
    if (!s || !s.endpoint || !s.keys) return;
    try {
      for (let i = 0; ; i++) {
        try { await once(s); break; }
        catch (e) { // panne passagère du service d'envoi (réseau, 429, 5xx) : deux nouvelles tentatives
          const c = e && e.statusCode;
          if (i >= 2 || (c && c !== 429 && c < 500)) throw e;
          await new Promise(r => setTimeout(r, i ? 4000 : 1000));
        }
      }
      ok = true;
      await db.child(`pushSubs/${player}/${sid}/ok`).set(Date.now());
    } catch (e) {
      const code = e && e.statusCode;
      if (code === 404 || code === 410) { // abonnement expiré : le téléphone se réabonnera à sa prochaine ouverture
        await db.child(`pushSubs/${player}/${sid}`).remove();
        await db.child(`pushDead/${player}/${sid}`).set(Date.now());
      } else {
        logger.warn("échec", player, code, String(e && e.body || e).slice(0, 200));
        await db.child(`pushSubs/${player}/${sid}/err`).set({ at: Date.now(), code: code || "?" });
      }
    }
  }));
  return ok;
}

const line = m => m.sys ? (m.text || "") : `${m.by} : ${m.text || ""}`;

// ── Vestiaire : un nouveau message dans un salon
exports.vestiaire = onValueCreated(opts("chat/msgs/{rid}/{mid}"), async ev => {
  const db = ev.data.ref.root, get = getter(db);
  if ((await get("config/pushFunctions")) !== true) return;
  const m = ev.data.val(), rid = ev.params.rid;
  if (!m || m.sys === "open" || m.sys === "club") return;
  const [subs, supers, openAll, room, reads, mutes, prefs, done] = await Promise.all([
    get("pushSubs"), get("config/superAdmins"), get("config/chatOpen"), get(`chat/rooms/${rid}`),
    get("chat/read"), get("chat/mute"), get("pushPrefs"), get("pushSent/ring/chat")]);
  if (!subs) return;
  const gen = rid === "g";
  if (!gen && !(room && room.name)) return;
  const name = gen ? "Le Vestiaire" : room.name;
  const allowedPeople = Object.keys(subs).filter(p => openAll === true || (supers || {})[p] === true);
  const members = gen ? allowedPeople : allowedPeople.filter(p => ((room && room.members) || {})[p]);
  const now = Date.now();
  const recent = Object.entries((await db.child(`chat/msgs/${rid}`).orderByKey().limitToLast(30).get()).val() || {})
    .filter(([, x]) => x && typeof x === "object").sort((a, b) => a[0] < b[0] ? -1 : 1).map(([, x]) => x);
  await Promise.all(members.filter(p => p !== m.by).map(async p => {
    const ment = (!m.sys && mentionRe(p).test(m.text || "")) || (m.sys === "bday" && m.who === p);
    const tous = !m.sys && tousRe.test(m.text || "");
    const pr = (prefs || {})[p] || {};
    if (((mutes || {})[p] || {})[rid] || pr.chat === false || pr.chatMentions === true) { if (!ment && !tous) return; }
    const rd = (reads || {})[p] || {}, read = Math.max(now - WINDOW, rd[rid] || 0, rd._init || 0);
    const lastPush = ((done || {})[p] || {})[rid] || 0;
    const unread = recent.filter(x => (x.at || 0) > read && x.by !== p && x.sys !== "open" && x.sys !== "club");
    if (!unread.length) return;
    let title;
    if (ment && m.sys === "bday") title = "🎂 Joyeux anniversaire !";
    else if (ment) title = `@ ${m.by} t'a mentionné · ${name}`;
    else if (tous) title = `📣 ${m.by} → tous · ${name}`;
    else title = `💬 ${name}` + (unread.length > 1 ? ` · ${unread.length} nouveaux messages` : "");
    const body = ment || tous ? line(m) : unread.slice(-3).map(x => line(x).slice(0, 80)).join("\n");
    const quiet = !ment && !tous && lastPush > read && now - lastPush < QUIET;
    if (await send(db, p, subs[p], { title: title.slice(0, 60), body: body.slice(0, 240), url: `./?n=chat&r=${rid}`, tag: `chat-${rid}`, quiet, ttl: DAY })) {
      await db.child(`pushSent/chat/${p}/${rid}`).set(m.at || now);
      if (!quiet) await db.child(`pushSent/ring/chat/${p}/${rid}`).set(now); // dernière VRAIE sonnerie : une longue discussion sonne toutes les 10 min
    }
  }));
});

// ── Messagerie : un nouveau message privé (conversation « A~B »)
exports.messagerie = onValueCreated(opts("chat/dm/{k}/msgs/{mid}"), async ev => {
  const db = ev.data.ref.root, get = getter(db);
  if ((await get("config/pushFunctions")) !== true) return;
  const m = ev.data.val(), k = ev.params.k;
  if (!m || !m.by) return;
  const p = k.split("~").find(x => x !== m.by);
  if (!p) return;
  const [subsP, supers, openAll, reads, prefs, lastPush] = await Promise.all([
    get(`pushSubs/${p}`), get("config/superAdmins"), get("config/chatOpen"), get(`chat/read/${p}`), get(`pushPrefs/${p}`), get(`pushSent/ring/dm/${p}/${k}`)]);
  if (!subsP || !(openAll === true || (supers || {})[p] === true) || (prefs || {}).dm === false) return;
  const now = Date.now(), read = Math.max(now - WINDOW, (reads || {})["dm:" + k] || 0);
  const recent = Object.values((await db.child(`chat/dm/${k}/msgs`).orderByKey().limitToLast(20).get()).val() || {})
    .filter(x => x && typeof x === "object" && (x.at || 0) > read && x.by !== p).sort((a, b) => (a.at || 0) - (b.at || 0));
  if (!recent.length) return;
  const title = `💬 ${m.by}` + (recent.length > 1 ? ` · ${recent.length} messages` : "");
  const quiet = (lastPush || 0) > read && now - (lastPush || 0) < QUIET;
  if (await send(db, p, subsP, { title: title.slice(0, 60), body: recent.slice(-3).map(x => (x.text || "").slice(0, 80)).join("\n").slice(0, 240), url: `./?n=chat&r=${encodeURIComponent("dm:" + k)}`, tag: `dm-${k}`, quiet, ttl: DAY })) {
    await db.child(`pushSent/dm/${p}/${k}`).set(m.at || now);
    if (!quiet) await db.child(`pushSent/ring/dm/${p}/${k}`).set(now);
  }
});

// ── Sondage complet à 15 (présents + dépanneurs, comme la feuille de match)
// 15ᵉ présent → full: true + « Complet pour lundi ! » à tout le monde (la 1re fois), « Complet à nouveau » aux admins ensuite.
// Désistement après un complet → full retiré + « Une place s'est libérée » aux admins et à ceux qui n'ont pas répondu
// (même étiquette : plusieurs désistements remplacent la notif par « N places se sont libérées »).
// L'appli bloque elle-même les nouveaux présents à 15 (transaction) ; ici on ne fait que l'état et les notifs.
const MAXP = 15;
const nPres = d => Object.values((d && d.votes) || {}).filter(x => x === "P").length + Object.keys((d && d.plus) || {}).length;
const presSet = d => new Set([...Object.entries((d && d.votes) || {}).filter(([, v]) => v === "P").map(([k]) => k), ...Object.values((d && d.plus) || {}).map(x => x && x.n).filter(Boolean)]);
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const dayLbl = iso => { const [, m, d] = iso.split("-").map(Number); return `lundi ${d} ${MOIS[m - 1]}`; };
/* ══════════ Sondage « Complet à 15 » ══════════
   Passage à 15 présents (votes P + dépanneurs « plus ») : full = true, notif « Complet » à tous la 1re fois
   (aux admins ensuite). Retour sous 15 après une notif : freedAt, notif « place libérée » aux admins
   et à ceux qui n'ont pas répondu (hors dépanneurs, inactifs et celui qui s'est désisté). */
exports.complet = onValueWritten(opts("sessionVotes/{date}"), async ev => {
  const b = ev.data.before.val(), a = ev.data.after.val(), date = ev.params.date, ref = ev.data.after.ref;
  if (!a || a.status !== "open" || Date.now() >= (a.closesAt || 0)) return;
  const nb = b && b.status === "open" ? nPres(b) : 0, na = nPres(a);
  if (na === nb) return;
  const db = ref.root, get = getter(db);
  if ((await get("config/pollAutoFull")) === false) return; // ★ Options › Sondage complet à 15 : désactivé
  const sendAll = async (targets, payload) => { const subs = (await get("pushSubs")) || {}; let n = 0; for (const p of targets) if (subs[p] && await send(db, p, subs[p], payload)) n++; return n; };
  const supers = Object.keys((await get("config/superAdmins")) || {});
  if (na >= MAXP && nb < MAXP) {
    const r = await ref.child("full").transaction(cur => cur ? undefined : true); if (!r.committed) return; // une seule fois, même si deux réponses arrivent ensemble
    await ref.update({ fullAt: Date.now(), freedAt: null });
    if (!a.fullNotified) {
      await ref.child("fullNotified").set(true);
      const all = Object.keys((await get("pushSubs")) || {});
      const n = await sendAll(all, { title: "✅ Complet pour lundi !", body: `${na} présents pour ${dayLbl(date)}. Le sondage est fermé aux nouveaux présents.`, url: "./?n=vote#vote", tag: `full-${date}` });
      logger.info("complet", date, na, n);
    } else {
      const neu = [...presSet(a)].filter(x => !presSet(b).has(x))[0];
      await sendAll(supers, { title: "✅ Complet à nouveau", body: `${neu ? neu + " a pris la place libérée" : "La place a été reprise"} : ${na} présents pour ${dayLbl(date)}.`, url: "./?n=vote#vote", tag: `full-${date}` });
    }
  } else if (na < nb && na < MAXP && a.fullNotified) {
    await ref.child("full").transaction(cur => cur ? null : undefined);
    await ref.child("freedAt").set(Date.now());
    const gone = [...presSet(b)].filter(x => !presSet(a).has(x)), k = MAXP - na;
    const subs = Object.keys((await get("pushSubs")) || {}), votes = a.votes || {};
    const lst = v => new Set(Array.isArray(v) ? v : Object.values(v || {}));
    const [abs, ina] = await Promise.all([get("config/absents"), get("config/inactifs")]), skip = new Set([...lst(abs), ...lst(ina)]); // dépanneurs (sur invitation) et inactifs : pas « sans réponse »
    const targets = [...new Set([...supers, ...subs.filter(p => !votes[p] && !skip.has(p))])].filter(p => !gone.includes(p));
    const n = await sendAll(targets, { title: k > 1 ? `🟢 ${k} places se sont libérées !` : "🟢 Une place s'est libérée !",
      body: `${gone.length ? gone.join(", ") + (gone.length > 1 ? " se sont désistés" : " s'est désisté") : "Désistement"} pour ${dayLbl(date)} : ${na}/${MAXP}. Premier arrivé, premier servi.`, url: "./?n=vote#vote", tag: `free-${date}` });
    logger.info("place libérée", date, na, n);
  }
});

// ── Messages des admins (★ Options › Envoyer une notification)
exports.annonces = onValueCreated(opts("pushQueue/{qid}"), async ev => {
  const db = ev.data.ref.root, get = getter(db);
  if ((await get("config/pushFunctions")) !== true) return;
  const q = ev.data.val(), qid = ev.params.qid;
  if (!q || q.sentAt) return;
  const [subs, supers] = await Promise.all([get("pushSubs"), get("config/superAdmins")]);
  if ((supers || {})[q.by] !== true) { await ev.data.ref.update({ sentAt: Date.now(), count: 0, refused: true }); return; }
  const all = Object.keys(subs || {});
  const targets = q.to === "__all" ? all : (Array.isArray(q.to) ? q.to : q.to && typeof q.to === "object" ? Object.values(q.to) : [q.to]).filter(p => all.includes(p));
  let count = 0;
  for (const p of targets) if (await send(db, p, subs[p], { title: (q.title || "Happy Monday").slice(0, 60), body: (q.body || "").slice(0, 200), url: `./?nq=${qid}`, tag: `msg-${qid}`, ttl: DAY })) count++;
  await ev.data.ref.update({ sentAt: Date.now(), count, players: targets });
});

// ── « Tester » dans Mon compte
exports.test = onValueWritten(opts("pushTest/{p}"), async ev => {
  const db = ev.data.after.ref.root, get = getter(db);
  if ((await get("config/pushFunctions")) !== true) return;
  const t = ev.data.after.val(), p = ev.params.p;
  if (!t || t.done) return;
  const subsP = await get(`pushSubs/${p}`);
  const n = Object.keys(subsP || {}).length;
  try {
    const ok = n ? await send(db, p, subsP, { title: "✅ Test réussi", body: "Tes notifications Happy Monday fonctionnent sur cet appareil.", url: "./", tag: `test-${t.at}` }) : false;
    await ev.data.after.ref.set({ at: t.at || 0, done: Date.now(), sent: ok ? n : 0, via: "functions" });
  } catch (e) { // la cause reste lisible dans la base (pushTest/{joueur}/err) pour le diagnostic
    await ev.data.after.ref.set({ at: t.at || 0, done: Date.now(), sent: 0, via: "functions", err: String(e && e.message || e).slice(0, 200) });
  }
});

/* ══════════ Vignettes côté serveur (anti-triche) ══════════
   Tout ce qui ajoute, retire ou déplace des cartes passe par ces fonctions : crédit et ouverture des boosters
   (tirage fait ici), bonus du ballon caché, cadeaux du club, propositions et réponses aux échanges.
   Les règles de la base interdisent ensuite aux téléphones d'écrire eux-mêmes les cartes et les boosters.
   Liste des cartes tirables : vgPool/{saison} = { p|h|n: { L|E|R|C: [clés] }, pan: [clés] }, publiée par
   l'appli d'un admin (mêmes calculs que l'album). Mêmes chances que l'appli : 3 joueurs, 1 haut fait,
   1 fait notable ; légendaire 5 %, épique 12 %, rare 30 %, commune 53 % ; au moins une rare ; 1 % de légende. */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { ServerValue } = require("firebase-admin/database");
const SEASON_DEFAULTS = { 2026: { start: "2026-08-24", end: "2027-07-19", tradesEnd: "2027-07-31T23:59", albumStart: "2026-09-01T00:00" } };
const ODDS = [["L", .05], ["E", .12], ["R", .30], ["C", .53]];
const NOON_FROM = Math.round(Date.parse("2026-11-28T00:00:00Z") / 86400000);
const TR_MAX = 3, TR_TTL = 3 * 86400000, TRK = "_trades";
// base explicite (europe-west1) ; dans l'émulateur, celle qu'il fournit
const DB_URL = "https://happy-monday-a2404-default-rtdb.europe-west1.firebasedatabase.app";
const rootDb = () => (process.env.FUNCTIONS_EMULATOR === "true" ? admin.database() : admin.app().database(DB_URL)).ref();

function parisParts(t = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return { iso: `${p.year}-${p.month}-${p.day}T${p.hour === "24" ? "00" : p.hour}:${p.minute}`, day: Math.round(Date.parse(`${p.year}-${p.month}-${p.day}T00:00:00Z`) / 86400000), half: +p.hour >= 12 ? 1 : 0 };
}
// 🎄 25 décembre 2026 : ni le booster de minuit ni celui de midi (le calendrier de Noël les remplace) ; même calcul dans l'appli
const XMAS_DAY = Math.round(Date.parse("2026-12-25T00:00:00Z") / 86400000);
// off : Noël coupé dans ★ Options (config/noelOff), boosters habituels ce jour-là
const credN = (d, h, off) => d + (d >= NOON_FROM ? d - NOON_FROM + (h ? 1 : 0) : 0) - (off ? 0 : d > XMAS_DAY ? 2 : d === XMAS_DAY ? 1 + (h ? 1 : 0) : 0);
// 🎆 1er janvier 2027 : le crédit de minuit vaut 5 boosters au lieu d'un, sans plafond (même calcul dans l'appli)
const NY_DAY = Math.round(Date.parse("2027-01-01T00:00:00Z") / 86400000), NY_GIFT = 5; // coupé : config/nyOff
function boostStock(b, P) { if (!b) return 5; const base = b.lastDay === b.day && b.last != null ? b.last : credN(b.day || P.day, 0, P.noelOff), now = credN(P.day, P.half, P.noelOff), nc = credN(NY_DAY, 0, P.noelOff), ny = !P.nyOff && base < nc && now >= nc ? 1 : 0;
  return Math.min(Math.max(5, b.stock || 0), (b.stock || 0) + Math.max(0, now - base - ny)) + ny * NY_GIFT; }
const boostMark = P => ({ day: P.day, lastDay: P.day, last: credN(P.day, P.half, P.noelOff) });

/** Saison d'album en cours (mêmes règles que l'appli) : clé « 2026-27 » et ouverte ou non. */
async function season() {
  const [cf, xo, no] = await Promise.all(["seasons", "noelOff", "nyOff"].map(k => rootDb().child("config/" + k).get()));
  const cfg = cf.val() || {}, P = { ...parisParts(), noelOff: xo.val() === true, nyOff: no.val() === true };
  const all = {}; [...new Set([...Object.keys(SEASON_DEFAULTS), ...Object.keys(cfg)])].forEach(k => { all[k] = { ...(SEASON_DEFAULTS[k] || {}), ...(cfg[k] || {}) }; });
  const defs = Object.entries(all).map(([sy, v]) => ({ sy: +sy, ...v })).filter(x => x.start && x.end).sort((a, b) => a.sy - b.sy);
  const started = defs.filter(x => (x.albumStart || x.start) <= P.iso), cur = started.length ? started[started.length - 1] : defs[0];
  const sy = cur ? cur.sy : new Date().getFullYear();
  return { key: `${sy}-${String((sy + 1) % 100).padStart(2, "0")}`, open: !cur || !cur.tradesEnd || P.iso <= cur.tradesEnd, P };
}
/** Joueur connecté (fiche liée au compte). */
async function playerOf(req) {
  if (!req.auth) throw new HttpsError("unauthenticated", "Connecte-toi d'abord.");
  const p = (await rootDb().child(`users/${req.auth.uid}/player`).get()).val();
  if (!p || typeof p !== "string") throw new HttpsError("permission-denied", "Aucune fiche liée à ce compte.");
  return p;
}
const callOpts = { region: "europe-west1", maxInstances: 5, memory: "256MiB", timeoutSeconds: 30 };

// ── crédit des boosters (minuit et midi, heure de Paris ; 5 offerts à l'ouverture de l'album)
exports.vgSync = onCall(callOpts, async req => {
  const me = await playerOf(req), S = await season(), ref = rootDb().child(`vignettes/${S.key}/${me}/boosters`);
  if (!S.open) return { boosters: (await ref.get()).val(), open: false, season: S.key };
  const res = await ref.transaction(b => {
    if (!b) return { stock: 5, ...boostMark(S.P), welcome: true };
    const mk = boostMark(S.P);
    if (b.day === mk.day && b.lastDay === mk.lastDay && b.last === mk.last) return; // rien à créditer
    return { ...b, stock: boostStock(b, S.P), ...mk };
  });
  // valeur relue dans la base : le snapshot d'une transaction annulée (rien à créditer) a déjà renvoyé un faux
  // « 5 offerts » (1er passage sur un cache vide), que l'appli affichait à tort
  return { boosters: res.committed ? res.snapshot.val() : (await ref.get()).val(), open: true, season: S.key };
});

// ── ouvrir un booster : retire 1 booster, tire 5 cartes, les ajoute à l'album et au journal
const rnd = n => crypto.randomInt(0, n);
const roll = () => { let x = crypto.randomInt(0, 1e6) / 1e6; for (const [r, p] of ODDS) { if ((x -= p) < 0) return r; } return "C"; };
function pickOf(pool, ty, r) {
  const order = ["L", "E", "R", "C"], i = order.indexOf(r), T = (pool && pool[ty]) || {};
  for (const rr of [r, ...order.slice(i + 1), ...order.slice(0, i).reverse()]) {
    const L = T[rr] || [];
    if (L.length) return { k: L[rnd(L.length)], r: rr };
  }
  return null;
}
function drawKeys(pool) {
  const pan = Array.isArray(pool.pan) ? pool.pan : [];
  const out = ["p", "p", "p", "h", "n"].map(t => t === "p" && pan.length && crypto.randomInt(0, 100) < 1 ? { k: pan[rnd(pan.length)], r: "M" } : pickOf(pool, t, roll())).filter(Boolean);
  if (!out.some(c => c.r !== "C")) { const x = pickOf(pool, "p", crypto.randomInt(0, 100) < 25 ? "E" : "R"); if (x) out[0] = x; }
  return out.map(c => c.k);
}
exports.vgOpen = onCall(callOpts, async req => {
  if (req.data && req.data.ping) return { ok: true }; // réveil (appli ouverte) : rien d'autre
  const me = await playerOf(req), S = await season();
  if (!S.open) throw new HttpsError("failed-precondition", "La saison des vignettes est terminée.");
  const pool = (await rootDb().child(`vgPool/${S.key}`).get()).val();
  if (!pool || !pool.p) throw new HttpsError("unavailable", "Boosters momentanément indisponibles. Réessaie dans un instant.");
  let consumed = false;
  const bRes = await rootDb().child(`vignettes/${S.key}/${me}/boosters`).transaction(b => {
    consumed = false;
    const stock = boostStock(b, S.P);
    if (stock < 1) return;
    consumed = true;
    return { ...(b || {}), stock: stock - 1, ...boostMark(S.P) };
  });
  if (!bRes.committed || !consumed) throw new HttpsError("failed-precondition", "Pas de booster disponible pour l'instant.");
  const keys = drawKeys(pool);
  try {
    if (keys.length !== 5) throw new Error("tirage incomplet");
    await rootDb().child(`vignettes/${S.key}/${me}/cards`).transaction(cur => { cur = cur || {}; keys.forEach(k => { cur[k] = (cur[k] || 0) + 1; }); return cur; });
    await rootDb().child(`vignettesLog/${S.key}/${me}`).push({ at: ServerValue.TIMESTAMP, cards: keys });
  } catch (e) { // le booster n'est jamais perdu : on le rend
    logger.error("vgOpen", me, String(e));
    await rootDb().child(`vignettes/${S.key}/${me}/boosters/stock`).transaction(n => (n || 0) + 1);
    throw new HttpsError("internal", "Ouverture impossible pour l'instant : ton booster t'a été rendu.");
  }
  const opened = Object.values((await rootDb().child(`vignettesLog/${S.key}/${me}`).get()).val() || {}).filter(x => x && x.cards).length;
  return { cards: keys, boosters: bRes.snapshot.val(), opened, season: S.key };
});

// ── 🎄 calendrier de Noël 2026 (le 25 décembre seulement) : 9 cases à ouvrir dans l'ordre.
// Cases 1 à 8 : un booster chacune (tiré comme un booster normal, sans toucher au stock).
// Case 9 : une carte Mythique que le joueur n'a pas, au hasard (sinon un booster en plus).
// Avancement : xmas/2026/{joueur} = { n: dernière case ouverte }.
const XMAS = { from: "2026-12-25", to: "2026-12-25" }; // le 25 décembre seulement
exports.vgXmas = onCall(callOpts, async req => {
  const me = await playerOf(req), S = await season(), day = S.P.iso.slice(0, 10), ask = !!(req.data && req.data.test === true), open = !ask && !S.P.noelOff && day >= XMAS.from && day <= XMAS.to;
  // essai à blanc (admin, hors des dates ou demandé par l'œil de ★ Options) : même parcours, rien n'est donné, avancement dans xmas/test/{joueur}
  const dry = !open && (await rootDb().child(`config/superAdmins/${me}`).get()).val() === true;
  if (!open && !dry) throw new HttpsError("failed-precondition", "Le calendrier de Noël n'est pas ouvert.");
  const ref = rootDb().child(`xmas/${dry ? "test" : "2026"}/${me}`);
  const n = Number((req.data || {}).n);
  if (!Number.isInteger(n) || n < 1 || n > 9) throw new HttpsError("invalid-argument", "Case inconnue.");
  const pool = (await rootDb().child(`vgPool/${S.key}`).get()).val();
  if (!pool || !pool.p) throw new HttpsError("unavailable", "Calendrier momentanément indisponible. Réessaie dans un instant.");
  let ok = false;
  const t = await ref.transaction(x => { ok = false; if (x === null && n > 1) return null; /* valeur pas encore connue, Firebase relance avec la vraie : abandonner ici bloquerait la case 2 */ const c = (x && x.n) || 0; if (c !== n - 1 && !(dry && n === 1)) return; ok = true; return { n, at: Date.now() }; });
  if (!t.committed || !ok) throw new HttpsError("failed-precondition", "Ouvre les cases dans l'ordre, de 1 à 9.");
  const undo = async e => { logger.error("vgXmas", me, n, String(e)); await ref.set(n > 1 ? { n: n - 1, at: Date.now() } : null); throw new HttpsError("internal", "Ouverture impossible pour l'instant : la case est restée fermée."); };
  const cardsRef = rootDb().child(`vignettes/${S.key}/${me}/cards`);
  if (dry) { // essai : tirage montré, rien n'est écrit ; à la case 9 on repart de zéro
    if (n < 9) return { n, cards: drawKeys(pool), dry: true };
    const mine = (await cardsRef.get()).val() || {}, miss = (Array.isArray(pool.pan) ? pool.pan : []).filter(k => !mine[k]);
    await ref.remove();
    return miss.length ? { n, k: miss[rnd(miss.length)], dry: true } : { n, booster: true, dry: true };
  }
  if (n < 9) {
    const keys = drawKeys(pool);
    try {
      if (keys.length !== 5) throw new Error("tirage incomplet");
      await cardsRef.transaction(cur => { cur = cur || {}; keys.forEach(k => { cur[k] = (cur[k] || 0) + 1; }); return cur; });
      await rootDb().child(`vignettesLog/${S.key}/${me}`).push({ at: ServerValue.TIMESTAMP, cards: keys, xmas: n });
    } catch (e) { await undo(e); }
    return { n, cards: keys };
  }
  try {
    const mine = (await cardsRef.get()).val() || {}, miss = (Array.isArray(pool.pan) ? pool.pan : []).filter(k => !mine[k]);
    if (!miss.length) { // déjà toutes les Mythiques : un booster en plus
      await rootDb().child(`vignettes/${S.key}/${me}/boosters`).transaction(b => ({ ...(b || {}), stock: boostStock(b, S.P) + 1, ...boostMark(S.P) }));
      return { n, booster: true };
    }
    const k = miss[rnd(miss.length)];
    await cardsRef.transaction(cur => { cur = cur || {}; cur[k] = (cur[k] || 0) + 1; return cur; });
    await rootDb().child(`vignettesLog/${S.key}/${me}`).push({ at: ServerValue.TIMESTAMP, gift: k, xmas: 9 });
    return { n, k };
  } catch (e) { await undo(e); }
});

// ── 🎄 Bingo de Noël : la case cadeau du centre, débloquée par un admin pendant la soirée (config/bingo/ctr).
// Chaque présent de la soirée (config/bingo/pres) reçoit une fois une carte Mythique qu'il n'a pas (sinon un booster en plus).
// Une seule fois par joueur et par soirée : bingoGift/{date}/{joueur}.
exports.vgBingo = onCall(callOpts, async req => {
  const me = await playerOf(req), S = await season();
  const bg = (await rootDb().child("config/bingo").get()).val() || {};
  if (bg.on !== true || !bg.ctr || !bg.date) throw new HttpsError("failed-precondition", "La case cadeau n'est pas encore débloquée.");
  // présent = « Présent » dans la Saisie de la soirée ; à défaut, la liste figée à l'activation
  const live = (await rootDb().child("config/draft/presences").get()).val() || {};
  const isLive = Object.values(live).some(v => v && v.statut === "Présent");
  const ok = isLive ? !!(live[me] && live[me].statut === "Présent") : !!(bg.pres && bg.pres[me] === true);
  if (!ok) throw new HttpsError("permission-denied", "La case cadeau est réservée aux présents de la soirée.");
  const date = String(bg.date).replace(/[^0-9-]/g, "").slice(0, 10), mark = rootDb().child(`bingoGift/${date}/${me}`);
  let first = false;
  await mark.transaction(x => { first = false; if (x) return; first = true; return { at: Date.now() }; });
  if (!first) return { already: true };
  try {
    const pool = (await rootDb().child(`vgPool/${S.key}`).get()).val() || {};
    const cardsRef = rootDb().child(`vignettes/${S.key}/${me}/cards`), mine = (await cardsRef.get()).val() || {};
    const miss = (Array.isArray(pool.pan) ? pool.pan : []).filter(k => !mine[k]);
    if (!miss.length) {
      await rootDb().child(`vignettes/${S.key}/${me}/boosters`).transaction(b => ({ ...(b || {}), stock: boostStock(b, S.P) + 1, ...boostMark(S.P) }));
      await mark.update({ booster: true });
      return { booster: true };
    }
    const k = miss[rnd(miss.length)];
    await cardsRef.transaction(cur => { cur = cur || {}; cur[k] = (cur[k] || 0) + 1; return cur; });
    await rootDb().child(`vignettesLog/${S.key}/${me}`).push({ at: ServerValue.TIMESTAMP, gift: k, bingo: date });
    await mark.update({ k });
    return { k };
  } catch (e) { // rien n'est perdu : le joueur pourra réessayer
    logger.error("vgBingo", me, String(e)); await mark.remove();
    throw new HttpsError("internal", "Case cadeau indisponible pour l'instant : réessaie dans un instant.");
  }
});

// ── ballon caché trouvé : +1 booster bonus (6 au maximum), une seule fois par ballon
exports.vgHunt = onCall(callOpts, async req => {
  const me = await playerOf(req), wk = String((req.data || {}).wk || "");
  if (!/^[\w-]{1,20}$/.test(wk)) throw new HttpsError("invalid-argument", "Ballon inconnu.");
  const h = await rootDb().child(`hunt/${wk}`).transaction(x => { if (x === null) return null; if (x.by !== me || x.credited) return; return { ...x, credited: Date.now() }; }); // null : valeur pas encore connue, Firebase relance
  if (!h.committed || !(h.snapshot.val() || {}).credited) throw new HttpsError("failed-precondition", "Ce ballon n'est pas à toi, ou son bonus a déjà été donné.");
  const S = await season();
  const res = await rootDb().child(`vignettes/${S.key}/${me}/boosters`).transaction(x => { const cur = boostStock(x, S.P); return { ...(x || {}), stock: Math.max(cur, Math.min(6, cur + 1)), ...boostMark(S.P) }; });
  return { boosters: (await rootDb().child(`vignettes/${S.key}/${me}/boosters`).get()).val() };
});

// ── comptes : seuls les admins créent les comptes (plus d'inscription libre dans l'appli).
// Crée l'identifiant (pseudo@happymonday.local + mot de passe provisoire) et le relie directement à la fiche.
const ACC_DOMAIN = "happymonday.local";
exports.accCreate = onCall(callOpts, async req => {
  const me = await playerOf(req);
  if ((await rootDb().child(`config/superAdmins/${me}`).get()).val() !== true) throw new HttpsError("permission-denied", "Réservé aux admins.");
  const d = req.data || {}, player = String(d.player || "").trim(), pseudo = String(d.pseudo || "").trim().toLowerCase(), pwd = String(d.pwd || "");
  if (!player || player.length > 60 || /[.#$\[\]\/]/.test(player)) throw new HttpsError("invalid-argument", "Fiche joueur invalide.");
  if (!/^[a-z0-9._-]{3,20}$/.test(pseudo)) throw new HttpsError("invalid-argument", "Pseudo : 3 à 20 caractères (lettres sans accent, chiffres, point, tiret).");
  if (pwd.length < 6 || pwd.length > 64) throw new HttpsError("invalid-argument", "Mot de passe : 6 caractères minimum.");
  const db = rootDb();
  if ((await db.child(`playerAccounts/${player}`).get()).exists()) throw new HttpsError("already-exists", `${player} a déjà un compte.`);
  let u;
  try { u = await admin.auth().createUser({ email: `${pseudo}@${ACC_DOMAIN}`, password: pwd }); }
  catch (e) { throw new HttpsError(e.code === "auth/email-already-exists" ? "already-exists" : "internal", e.code === "auth/email-already-exists" ? "Ce pseudo est déjà pris." : "Création impossible : " + (e.message || e.code)); }
  const t = await db.child(`playerAccounts/${player}`).transaction(x => (x ? undefined : u.uid));
  if (!t.committed) { await admin.auth().deleteUser(u.uid).catch(() => {}); throw new HttpsError("already-exists", `${player} a déjà un compte.`); }
  await db.child(`users/${u.uid}`).set({ player, pseudo, createdAt: ServerValue.TIMESTAMP, createdBy: me });
  logger.info("accCreate", me, "→", player, pseudo);
  return { uid: u.uid, player, pseudo };
});

// ── admin : modifier le pseudo de connexion d'un joueur (le mot de passe et toutes ses données restent)
exports.accRename = onCall(callOpts, async req => {
  const me = await playerOf(req);
  if ((await rootDb().child(`config/superAdmins/${me}`).get()).val() !== true) throw new HttpsError("permission-denied", "Réservé aux admins.");
  const d = req.data || {}, player = String(d.player || "").trim(), pseudo = String(d.pseudo || "").trim().toLowerCase();
  if (!player || player.length > 60 || /[.#$\[\]\/]/.test(player)) throw new HttpsError("invalid-argument", "Fiche joueur invalide.");
  if (!/^[a-z0-9._-]{3,20}$/.test(pseudo)) throw new HttpsError("invalid-argument", "Pseudo : 3 à 20 caractères (lettres sans accent, chiffres, point, tiret).");
  const db = rootDb(), uid = (await db.child(`playerAccounts/${player}`).get()).val();
  if (!uid || typeof uid !== "string") throw new HttpsError("not-found", `${player} n'a pas de compte.`);
  // compte d'un super admin (config/chefs) : seul un super admin y touche
  const chefs = (await db.child("config/chefs").get()).val() || {};
  if (chefs[player] === true && chefs[me] !== true) throw new HttpsError("permission-denied", "Réservé aux super admins.");
  const email = `${pseudo}@${ACC_DOMAIN}`;
  let u;
  try { u = await admin.auth().getUser(uid); } catch (e) { throw new HttpsError("not-found", "Compte introuvable."); }
  if ((u.email || "").toLowerCase() === email) return { uid, player, pseudo, same: true };
  try { await admin.auth().updateUser(uid, { email }); }
  catch (e) { throw new HttpsError(e.code === "auth/email-already-exists" ? "already-exists" : "internal", e.code === "auth/email-already-exists" ? "Ce pseudo est déjà pris." : "Modification impossible : " + (e.message || e.code)); }
  await db.child(`users/${uid}`).update({ pseudo, pseudoBy: me, pseudoAt: ServerValue.TIMESTAMP });
  logger.info("accRename", me, "→", player, (u.email || "").split("@")[0], "→", pseudo);
  return { uid, player, pseudo };
});

// ── cadeau du club (vgGifts/{joueur}/{id}, préparé par un admin) : la carte entre dans l'album
exports.vgGift = onCall(callOpts, async req => {
  const me = await playerOf(req), id = String((req.data || {}).id || "");
  if (!/^[\w-]{1,40}$/.test(id)) throw new HttpsError("invalid-argument", "Cadeau inconnu.");
  let k = null;
  const g = await rootDb().child(`vgGifts/${me}/${id}`).transaction(x => { k = null; if (x === null) return null; if (!x.k || x.done) return; k = x.k; return { ...x, done: Date.now() }; });
  if (!g.committed || !k) throw new HttpsError("failed-precondition", "Ce cadeau a déjà été reçu.");
  const S = await season();
  await rootDb().child(`vignettes/${S.key}/${me}/cards`).transaction(cur => { cur = cur || {}; cur[k] = (cur[k] || 0) + 1; return cur; });
  return { k };
});

// ── échanges : proposer, accepter, refuser, annuler
const keyOk = k => typeof k === "string" && /^[a-z]:[^.#$/[\]]{1,60}$/.test(k);
exports.vgTrade = onCall(callOpts, async req => {
  if (req.data && req.data.ping) return { ok: true }; // réveil (appli ouverte) : rien d'autre
  const me = await playerOf(req), d = req.data || {}, S = await season();
  if (!S.open) throw new HttpsError("failed-precondition", "Les échanges de la saison sont terminés.");
  const R = rootDb().child(`vignettes/${S.key}`);
  if (d.action === "propose") {
    const to = String(d.to || ""), give = Array.isArray(d.give) ? d.give : [], get = Array.isArray(d.get) ? d.get : [];
    // give vide = demande de don (rien en échange) ; il faut au moins une carte d'un côté
    if (!to || to === me || (!give.length && !get.length) || give.length > TR_MAX || get.length > TR_MAX || ![...give, ...get].every(keyOk)) throw new HttpsError("invalid-argument", "Proposition invalide.");
    const mine = (await R.child(`${me}/cards`).get()).val() || {};
    if (!give.every(k => (mine[k] || 0) >= 2)) throw new HttpsError("failed-precondition", "Une de tes cartes n'est plus en double.");
    const ref = await R.child(TRK).push({ from: me, to, give, get, at: ServerValue.TIMESTAMP, status: "wait" });
    return { id: ref.key };
  }
  const id = String(d.id || "");
  if (!/^[\w-]{1,40}$/.test(id)) throw new HttpsError("invalid-argument", "Échange inconnu.");
  if (d.action === "refuse" || d.action === "cancel") {
    const who = d.action === "refuse" ? "to" : "from", status = d.action === "refuse" ? "ko" : "cancel";
    const r = await R.child(`${TRK}/${id}`).transaction(t => { if (t === null) return null; if (t.status !== "wait" || t[who] !== me) return; return { ...t, status, doneAt: Date.now() }; });
    if (!r.committed || !r.snapshot.exists() || (r.snapshot.val() || {}).status !== status) throw new HttpsError("failed-precondition", "Cette proposition n'est plus valable.");
    return { ok: true };
  }
  if (d.action !== "accept") throw new HttpsError("invalid-argument", "Action inconnue.");
  let out = null;
  const res = await R.transaction(root => {
    out = null;
    if (!root) return root;
    const T = root[TRK] && root[TRK][id];
    if (!T || T.to !== me || T.status !== "wait") { out = "gone"; return; }
    if (Date.now() > (T.at || 0) + TR_TTL) { out = "exp"; return; }
    const give = T.give || [], get = T.get || [];
    const A = root[T.from] && root[T.from].cards, B = root[me] && root[me].cards;
    if (!A || !B || !give.every(k => (A[k] || 0) >= 2) || !get.every(k => (B[k] || 0) >= 2)) { out = "stale"; return; }
    const got = give.map(k => [k, !B[k]]);
    give.forEach(k => { A[k]--; B[k] = (B[k] || 0) + 1; });
    get.forEach(k => { B[k]--; A[k] = (A[k] || 0) + 1; });
    T.status = "ok"; T.doneAt = Date.now();
    out = { got, T: { from: T.from, give, get } };
    return root;
  });
  if (!res.committed || !out || !out.got) throw new HttpsError("failed-precondition", out === "stale" ? "Une des cartes n'est plus disponible : échange impossible." : out === "exp" ? "Cette proposition a expiré." : "Cette proposition n'est plus valable.");
  const at = ServerValue.TIMESTAMP, T = out.T;
  await Promise.all([
    rootDb().child(`vignettesLog/${S.key}/${me}`).push({ at, trade: id, with: T.from, got: T.give, gave: T.get }),
    rootDb().child(`vignettesLog/${S.key}/${T.from}`).push({ at, trade: id, with: me, got: T.get, gave: T.give })]);
  return { got: out.got, T, cards: ((res.snapshot.val() || {})[me] || {}).cards || {} };
});

// ── Carte de joueur dans Google Wallet (Android) : voir wallet.js
const W = require("./wallet");
exports.walletPass = W.walletPass;
exports.walletSync = W.walletSync;
exports.walletImg = W.walletImg;
