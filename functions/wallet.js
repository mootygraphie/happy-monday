/* Happy Monday : carte de joueur dans Google Wallet (Android).

   - walletPass (appel depuis Mon compte) : enregistre la carte du joueur connecté, crée ou met à jour son passe
     Google Wallet et renvoie le lien « Ajouter à Google Wallet ». Débloque le haut fait « Vos papiers ! ».
   - walletSync (base) : quand l'appli d'un super admin publie les cartes à jour (vgCardInfo/{saison}/{joueur}),
     le passe des joueurs qui l'ont ajouté est mis à jour tout seul (stats, note, rareté, images).
   - walletImg (lien public) : dessine les images du passe (bandeau et vignette) en Google Sans, comme l'appli.

   L'identifiant d'émetteur (Google Pay & Wallet Console) est WALLET_ISSUER dans functions/.env.
   Tant qu'il est vide, rien ne se passe et le bouton reste caché. La clé du compte de service est le secret HM_SA. */
const crypto = require("crypto"), fs = require("fs"), path = require("path");
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { onValueWritten } = require("firebase-functions/v2/database");
const { defineSecret } = require("firebase-functions/params");
const { logger } = require("firebase-functions/v2");
const admin = require("firebase-admin");

const HM_SA = defineSecret("HM_SA");
const ISSUER = String(process.env.WALLET_ISSUER || "").trim();
const SITE = "https://happy-monday.club/";
const IMG_URL = "https://europe-west1-happy-monday-a2404.cloudfunctions.net/walletImg";
const API = "https://walletobjects.googleapis.com/walletobjects/v1";
const DB_URL = "https://happy-monday-a2404-default-rtdb.europe-west1.firebasedatabase.app";
const INSTANCE = process.env.HM_DB_INSTANCE || "happy-monday-a2404-default-rtdb";
const CLASS_ID = () => `${ISSUER}.hmft_joueur_v1`;
const objId = p => `${ISSUER}.p_${crypto.createHash("sha1").update(p).digest("hex").slice(0, 20)}`;
const rootDb = () => (process.env.FUNCTIONS_EMULATOR === "true" ? admin.database() : admin.app().database(DB_URL)).ref();

const CLUB = "Happy Monday Football Team";
// Couleurs des raretés (mêmes que l'album)
const RAR = {
  L: { n: "Légendaire", bg: "#3a2c06", acc: "#f5c842", fr: ["#9c6d05", "#ffe680", "#f5c842", "#fffbe6", "#d9a521", "#9c6d05"] },
  E: { n: "Épique", bg: "#26164a", acc: "#b892ff", fr: ["#4b1fa8", "#d9c2ff", "#8657f2", "#f0e6ff", "#6a3bd4", "#4b1fa8"] },
  R: { n: "Rare", bg: "#0b2f45", acc: "#4fc3f7", fr: ["#0f5a99", "#8fe0ff", "#2a8fd6", "#8fe0ff", "#0c3f72", "#0c3f72"] },
  C: { n: "Commune", bg: "#24272d", acc: "#c3c8d2", fr: ["#5d616c", "#c3c7d0", "#7b808c", "#c3c7d0", "#4b4f59", "#4b4f59"] },
};
const STATS = ["ATT", "DEF", "FID", "PAS", "VIC", "GAR"]; // ordre d'affichage demandé

/** Carte envoyée par l'appli : on ne garde que des valeurs propres. */
function clean(c) {
  if (!c || typeof c !== "object") return null;
  const r = String(c.r || ""); if (!RAR[r]) return null;
  const num = v => Math.max(0, Math.min(100, Math.round(+v || 0)));
  const s = {}; STATS.forEach(k => { s[k] = num((c.s || {})[k]); });
  const t = String(c.t || "").slice(0, 24).replace(/[<>&"]/g, "");
  return { r, o: num(c.o), t, s };
}
const verOf = c => crypto.createHash("sha1").update(JSON.stringify([c.r, c.o, c.t, STATS.map(k => c.s[k])])).digest("hex").slice(0, 10);

// ── Jeton d'accès et signature avec le compte de service (secret HM_SA, format JSON)
const b64u = x => Buffer.from(x).toString("base64url");
function sa() { const j = JSON.parse(HM_SA.value()); j.private_key = String(j.private_key).replace(/\\n/g, "\n"); return j; }
function jwt(payload, key) { const h = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" })), b = b64u(JSON.stringify(payload));
  return `${h}.${b}.${crypto.createSign("RSA-SHA256").update(`${h}.${b}`).sign(key).toString("base64url")}`; }
let TOK = null;
async function token() {
  if (TOK && TOK.exp > Date.now() + 60000) return TOK.t;
  const k = sa(), now = Math.floor(Date.now() / 1000);
  const r = await fetch("https://oauth2.googleapis.com/token", { signal: AbortSignal.timeout(15000), method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt({ iss: k.client_email, scope: "https://www.googleapis.com/auth/wallet_object.issuer", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }, k.private_key) }) });
  const j = await r.json(); if (!j.access_token) throw new Error("jeton Wallet : " + JSON.stringify(j).slice(0, 200));
  TOK = { t: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 }; return TOK.t;
}
async function api(method, url, body) {
  const r = await fetch(API + url, { signal: AbortSignal.timeout(15000), method, headers: { Authorization: "Bearer " + await token(), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const txt = await r.text(); return { status: r.status, body: txt ? (() => { try { return JSON.parse(txt); } catch (e) { return txt; } })() : null };
}
const lv = v => ({ defaultValue: { language: "fr", value: v } });

// ── Classe commune : rareté sous le prénom sur la carte ; dans le détail, la vignette d'abord
async function ensureClass() {
  const id = CLASS_ID(), g = await api("GET", `/genericClass/${id}`);
  if (g.status === 200) { // classe existante : nom du club mis à jour si besoin
    if (g.body && g.body.issuerName !== CLUB) await api("PATCH", `/genericClass/${id}`, { issuerName: CLUB });
    return; }
  const base = { id, issuerName: CLUB };
  const tpl = { classTemplateInfo: {
    cardTemplateOverride: { cardRowTemplateInfos: [{ oneItem: { item: { firstValue: { fields: [{ fieldPath: "object.textModulesData['rar']" }] } } } }] },
    detailsTemplateOverride: { detailsItemInfos: [{ item: { firstValue: { fields: [{ fieldPath: "object.imageModulesData['vig']" }] } } }] } } };
  let r = await api("POST", "/genericClass", { ...base, ...tpl });
  if (r.status >= 400 && r.status !== 409) { logger.warn("classe Wallet (modèle refusé, sans modèle de détail)", r.body);
    r = await api("POST", "/genericClass", { ...base, classTemplateInfo: { cardTemplateOverride: tpl.classTemplateInfo.cardTemplateOverride } }); }
  if (r.status >= 400 && r.status !== 409) throw new Error("classe Wallet : " + JSON.stringify(r.body).slice(0, 300));
}
function objectOf(p, c, season) {
  const R = RAR[c.r], v = verOf(c), q = `p=${encodeURIComponent(p)}&v=${v}`;
  return { id: objId(p), classId: CLASS_ID(), state: "ACTIVE",
    logo: { sourceUri: { uri: SITE + "icons/icon-192.png" }, contentDescription: lv(CLUB) },
    cardTitle: lv(CLUB),
    header: lv(p),
    hexBackgroundColor: R.bg,
    textModulesData: [{ id: "rar", header: `Saison ${season}`, body: `★ ${R.n}` }],
    heroImage: { sourceUri: { uri: `${IMG_URL}?t=hero&${q}` }, contentDescription: lv(`Stats de ${p}`) },
    imageModulesData: [{ id: "vig", mainImage: { sourceUri: { uri: `${IMG_URL}?t=vig&${q}` }, contentDescription: lv(`Vignette de ${p}`) } }],
    linksModuleData: { uris: [{ id: "app", uri: SITE, description: "Ouvrir l'appli Happy Monday" }] } };
}
async function upsert(p, c, season) {
  await ensureClass();
  const o = objectOf(p, c, season), g = await api("GET", `/genericObject/${o.id}`);
  const r = g.status === 200 ? await api("PUT", `/genericObject/${o.id}`, o) : await api("POST", "/genericObject", o);
  if (r.status >= 400) throw new Error("passe Wallet : " + JSON.stringify(r.body).slice(0, 300));
  return o.id;
}

/** Bouton « Ajouter à Google Wallet » de Mon compte. data = { action: "status" } ou { card, season } */
exports.walletPass = onCall({ region: "europe-west1", maxInstances: 3, memory: "256MiB", timeoutSeconds: 60, secrets: [HM_SA] }, async req => {
  const t0 = Date.now();
  try { return await walletPassRun(req); }
  catch (e) { // toute erreur est notée dans walletLog/_dernier (lu par le diagnostic)
    try { await rootDb().child("walletLog/_dernier").set({ at: Date.now(), ms: Date.now() - t0, code: e.code || "", err: String(e.stack || e.message || e).slice(0, 1500) }); } catch (x) {}
    if (e instanceof HttpsError) throw e;
    // super admin : la réponse exacte de Google est ajoutée au message, pour la corriger
    let why = "";
    try { const pl = req.auth && (await rootDb().child(`users/${req.auth.uid}/player`).get()).val();
      if (pl && (await rootDb().child(`config/superAdmins/${pl}`).get()).val() === true) why = " [" + String(e.message || e).slice(0, 400) + "]"; } catch (x) {}
    throw new HttpsError("unavailable", "Google Wallet ne répond pas pour l'instant : réessaie plus tard." + why);
  }
});
async function walletPassRun(req) {
  const d = req.data || {};
  if (d.action === "status") return { on: !!ISSUER };
  if (!ISSUER) throw new HttpsError("failed-precondition", "La carte Wallet n'est pas encore disponible.");
  if (!req.auth) throw new HttpsError("unauthenticated", "Connecte-toi d'abord.");
  const db = rootDb(), p = (await db.child(`users/${req.auth.uid}/player`).get()).val();
  if (!p || typeof p !== "string") throw new HttpsError("permission-denied", "Aucune fiche liée à ce compte.");
  const season = /^\d{4}-\d{2}$/.test(String(d.season || "")) ? d.season : "2026-27";
  // la version publiée par les super admins fait foi ; sinon celle calculée par l'appli du joueur
  const pub = clean((await db.child(`vgCardInfo/${season}/${p}`).get()).val()), c = pub || clean(d.card);
  if (!c) throw new HttpsError("failed-precondition", "Ta carte n'est pas encore prête : joue une soirée d'abord.");
  // données enregistrées AVANT la création du passe : Google télécharge les images (walletImg) pendant la création
  await db.child(`walletCards/${p}`).set({ ...c, season, v: verOf(c), at: Date.now() });
  let id;
  try { id = await upsert(p, c, season); }
  catch (e) { logger.error("walletPass", p, e.message); throw e; }
  const now = Date.now(), first = !(await db.child(`eggs/${p}/papiers`).get()).exists();
  await db.update({ [`walletPasses/${p}`]: { id, at: now }, ...(first ? { [`eggs/${p}/papiers`]: now } : {}) });
  const k = sa();
  const url = "https://pay.google.com/gp/v/save/" + jwt({ iss: k.client_email, aud: "google", typ: "savetowallet", iat: Math.floor(now / 1000),
    origins: ["https://happy-monday.club", "https://www.happy-monday.club", "https://mootygraphie.github.io"], payload: { genericObjects: [{ id }] } }, k.private_key);
  return { url, egg: first };
}

/** Cartes republiées par l'appli d'un super admin : passe mis à jour s'il existe et si quelque chose a changé. */
exports.walletSync = onValueWritten({ ref: "/vgCardInfo/{season}/{player}", instance: INSTANCE, region: "europe-west1", maxInstances: 2, memory: "256MiB", timeoutSeconds: 60, secrets: [HM_SA] }, async ev => {
  if (!ISSUER) return;
  const { season, player } = ev.params, c = clean(ev.data.after.val()); if (!c) return;
  const db = ev.data.after.ref.root;
  if (!(await db.child(`walletPasses/${player}`).get()).exists()) return;
  const cur = (await db.child(`walletCards/${player}`).get()).val();
  if (cur && cur.v === verOf(c) && cur.season === season) return;
  try { await db.child(`walletCards/${player}`).set({ ...c, season, v: verOf(c), at: Date.now() }); await upsert(player, c, season); logger.info("passe Wallet mis à jour", player); }
  catch (e) { logger.error("walletSync", player, e.message); }
});

// ── Images du passe, dessinées en SVG puis converties en PNG (Google Sans, comme l'appli)
const FONTS = fs.readdirSync(path.join(__dirname, "fonts")).filter(f => f.endsWith(".ttf")).map(f => path.join(__dirname, "fonts", f));
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[ch]));
async function portrait(p) {
  for (const ext of ["jpeg", "jpg", "png"]) {
    try { const r = await fetch(`${SITE}portraits/${encodeURIComponent(p)}.${ext}`); if (r.ok) return `data:image/${ext === "png" ? "png" : "jpeg"};base64,${Buffer.from(await r.arrayBuffer()).toString("base64")}`; } catch (e) {}
  }
  return null;
}
const grad = (id, cols, x2 = "1", y2 = "1") => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${cols.map((c, i) => `<stop offset="${(i / (cols.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join("")}</linearGradient>`;
function table(c, R, x0, x1, yl, yv, fl, fv) {
  const w = (x1 - x0) / STATS.length;
  return STATS.map((k, i) => { const x = x0 + w * (i + .5);
    return `<text x="${x}" y="${yl}" text-anchor="middle" font-family="Google Sans" font-weight="700" font-size="${fl}" letter-spacing="${fl * .08}" fill="${R.acc}">${k}</text>`
      + `<text x="${x}" y="${yv}" text-anchor="middle" font-family="Google Sans" font-style="italic" font-weight="700" font-size="${String(c.s[k]).length > 2 ? Math.round(fv * .7) : fv}" fill="#ffffff">${c.s[k]}</text>`; }).join("");
}
exports.svgHero = (p, c, img) => { const R = RAR[c.r];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1032" height="336" viewBox="0 0 1032 336"><defs>
  <linearGradient id="fade" x1="0" y1="0" x2="1" y2="0"><stop offset="0.7" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <mask id="m"><rect width="430" height="336" fill="url(#fade)"/></mask>${grad("fr", R.fr, "1", "0")}</defs>
  <rect width="1032" height="336" fill="${R.bg}"/>
  ${Array.from({ length: 18 }, (_, i) => `<circle cx="1032" cy="400" r="${120 + i * 34}" fill="none" stroke="${R.acc}" stroke-opacity=".10" stroke-width="2"/>`).join("")}
  ${img ? `<image href="${img}" x="0" y="0" width="430" height="336" preserveAspectRatio="xMidYMin slice" mask="url(#m)"/>` : ""}
  <rect x="0" y="330" width="1032" height="6" fill="url(#fr)"/>
  ${table(c, R, 420, 1020, 145, 220, 24, 56)}</svg>`; };
exports.svgVig = (p, c, img) => { const R = RAR[c.r], W = 1032, cx = 136, cy = 60, cw = 760, ch = 1000;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="1560" viewBox="0 0 ${W} 1560"><defs>${grad("fr", R.fr)}
  <clipPath id="ph"><rect x="${cx + 16}" y="${cy + 16}" width="${cw - 32}" height="${ch - 32}" rx="26"/></clipPath>
  <linearGradient id="sh" x1="0" y1="0" x2="0" y2="1"><stop offset="0.62" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".75"/></linearGradient></defs>
  <rect width="${W}" height="1560" fill="${R.bg}"/>
  <rect x="${cx}" y="${cy}" width="${cw}" height="${ch}" rx="40" fill="url(#fr)"/>
  <rect x="${cx + 16}" y="${cy + 16}" width="${cw - 32}" height="${ch - 32}" rx="26" fill="#111"/>
  ${img ? `<image href="${img}" x="${cx + 16}" y="${cy + 16}" width="${cw - 32}" height="${ch - 32}" preserveAspectRatio="xMidYMin slice" clip-path="url(#ph)"/>` : ""}
  <rect x="${cx + 16}" y="${cy + 16}" width="${cw - 32}" height="${ch - 32}" rx="26" fill="url(#sh)"/>
  <rect x="${cx + 44}" y="${cy + 44}" width="200" height="170" rx="24" fill="#000" fill-opacity=".55" stroke="${R.acc}" stroke-width="3"/>
  <text x="${cx + 144}" y="${cy + 150}" text-anchor="middle" font-family="Google Sans" font-style="italic" font-weight="700" font-size="96" fill="#fff">${c.o}</text>
  <text x="${cx + 144}" y="${cy + 192}" text-anchor="middle" font-family="Google Sans" font-weight="700" font-size="22" letter-spacing="2" fill="${R.acc}">${esc(c.t.toUpperCase())}</text>
  <text x="${W / 2}" y="1190" text-anchor="middle" font-family="Google Sans" font-style="italic" font-weight="700" font-size="104" fill="#fff">${esc(p.toUpperCase())}</text>
  <rect x="${W / 2 - 170}" y="1222" width="340" height="62" rx="31" fill="none" stroke="${R.acc}" stroke-width="3"/>
  <text x="${W / 2}" y="1264" text-anchor="middle" font-family="Google Sans" font-weight="700" font-size="28" letter-spacing="6" fill="${R.acc}">${esc(R.n.toUpperCase())}</text>
  ${table(c, R, 60, 972, 1390, 1484, 30, 84)}</svg>`; };
exports.render = svg => { const { Resvg } = require("@resvg/resvg-js");
  return new Resvg(svg, { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: "Google Sans" } }).render().asPng(); };

exports.walletImg = onRequest({ region: "europe-west1", maxInstances: 3, memory: "512MiB", timeoutSeconds: 30 }, async (req, res) => {
  try {
    const p = String(req.query.p || ""), t = req.query.t === "vig" ? "vig" : "hero";
    const c = p && clean((await rootDb().child(`walletCards/${p}`).get()).val());
    if (!c) { res.status(404).send("introuvable"); return; }
    const img = await portrait(p), png = exports.render(t === "vig" ? exports.svgVig(p, c, img) : exports.svgHero(p, c, img));
    res.set("Cache-Control", "public, max-age=604800").type("png").send(png);
  } catch (e) { logger.error("walletImg", e.message); res.status(500).send("erreur"); }
});
