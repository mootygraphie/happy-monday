/* Happy Monday : notifications instantanées (Firebase Cloud Functions, 2e génération).

   Chaque écriture dans la base déclenche l'envoi tout de suite, sans attendre la GitHub Action :
     - chat/msgs/{salon}/{id}      nouveau message du Vestiaire  → membres du salon
     - chat/dm/{conv}/msgs/{id}    nouveau message privé         → le destinataire
     - pushQueue/{id}              message d'un super admin      → les joueurs choisis
     - pushTest/{joueur}           « Tester » dans Mon compte    → le joueur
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
  await Promise.all(Object.entries(subsOfPlayer || {}).map(async ([sid, s]) => {
    if (!s || !s.endpoint || !s.keys) return;
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(payload), { TTL: 6 * 3600 });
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
    get("chat/read"), get("chat/mute"), get("pushPrefs"), get("pushSent/chat")]);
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
    if (await send(db, p, subs[p], { title: title.slice(0, 60), body: body.slice(0, 240), url: `./?n=chat&r=${rid}`, tag: `chat-${rid}`, quiet })) {
      await db.child(`pushSent/chat/${p}/${rid}`).set(m.at || now);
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
    get(`pushSubs/${p}`), get("config/superAdmins"), get("config/chatOpen"), get(`chat/read/${p}`), get(`pushPrefs/${p}`), get(`pushSent/dm/${p}/${k}`)]);
  if (!subsP || !(openAll === true || (supers || {})[p] === true) || (prefs || {}).dm === false) return;
  const now = Date.now(), read = Math.max(now - WINDOW, (reads || {})["dm:" + k] || 0);
  const recent = Object.values((await db.child(`chat/dm/${k}/msgs`).orderByKey().limitToLast(20).get()).val() || {})
    .filter(x => x && typeof x === "object" && (x.at || 0) > read && x.by !== p).sort((a, b) => (a.at || 0) - (b.at || 0));
  if (!recent.length) return;
  const title = `💬 ${m.by}` + (recent.length > 1 ? ` · ${recent.length} messages` : "");
  const quiet = (lastPush || 0) > read && now - (lastPush || 0) < QUIET;
  if (await send(db, p, subsP, { title: title.slice(0, 60), body: recent.slice(-3).map(x => (x.text || "").slice(0, 80)).join("\n").slice(0, 240), url: `./?n=chat&r=${encodeURIComponent("dm:" + k)}`, tag: `dm-${k}`, quiet })) {
    await db.child(`pushSent/dm/${p}/${k}`).set(m.at || now);
  }
});

// ── Messages des super admins (★ Options › Envoyer une notification)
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
  for (const p of targets) if (await send(db, p, subs[p], { title: (q.title || "Happy Monday").slice(0, 60), body: (q.body || "").slice(0, 200), url: `./?nq=${qid}`, tag: `msg-${qid}` })) count++;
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
