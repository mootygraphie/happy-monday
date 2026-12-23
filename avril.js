/* 1er avril 2027 (heure de Paris). Ce fichier n'est chargé que ce jour-là (et les 3 suivants), ou par l'œil de ★ Options.
   RIEN n'est modifié dans les données : ce ne sont que des fenêtres par-dessus l'appli. Recharger ramène au début, à l'énigme si on y
   était, ou à l'écran bloqué après une mauvaise réponse (aussi noté dans eggs/{joueur}/ko27, valable sur tous ses appareils).
   Écritures : eggs/{joueur}/pecheur (haut fait), hunt/avril27-… (booster, crédité une fois par vgHunt), eggs/{joueur}/ko27.
   Coupure immédiate pour tout le monde : config/avrilOff = true. */
(() => {
  "use strict";
  if (window._avStart) return;
  const DAY = "2027-04-01", LS = "hm_avril27", IMG = "https://cdn.jsdelivr.net/npm/@lobehub/fluent-emoji-3d@1.1.0/assets/";
  const $ = (q, r) => (r || document).querySelector(q), mk = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const who = () => (typeof _accPlayer === "function" && _accPlayer()) || null;
  const esc = x => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(_liveNow()));
  const calm = () => matchMedia("(prefers-reduced-motion:reduce)").matches;
  const img = (c, cls) => `<img src="${IMG}${c}.webp" alt="" data-noemo${cls ? ` class="${cls}"` : ""}>`;
  const key = () => LS + ":" + who();
  const load = () => { try { return JSON.parse(localStorage.getItem(key())) || null; } catch (e) { return null; } };
  const save = v => { try { localStorage.setItem(key(), JSON.stringify(v)); } catch (e) {} };
  const hash = s => [...s].reduce((a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  let S = null;      // partie en cours { me, test, step, rep }
  let gen = 0;

  /* ── fenêtres : .sz-ov, donc la page derrière ne défile pas ── */
  let ov = null;
  const close = () => { gen++; if (ov) ov.remove(); ov = null; };
  const win = (cls, html, label) => { close(); ov = mk("div", "sz-ov av " + cls, html); ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", label); if (S && S.test) { const q = mk("button", "av-q", "✕ Test"); q.type = "button"; q.dataset.av = "quit"; q.setAttribute("aria-label", "Quitter le test"); ov.append(q); } document.body.appendChild(ov);
    ov.addEventListener("click", e => { e.stopPropagation(); const b = e.target.closest("[data-av]"); if (b) guard(() => ACT[b.dataset.av]()); }); return ov; };
  // la moindre erreur arrête la blague et rend l'appli normale
  const guard = fn => { try { return fn(); } catch (e) { console.warn("avril:", e); stop(); } };
  const later = (fn, ms) => { const g = gen; setTimeout(() => { if (g === gen) guard(fn); }, ms); };

  const home = () => { try { $("#pp-close")?.click(); } catch (e) {} const t = $('.main-tab[data-tab="vote"]'); (t && t.style.display !== "none" ? t : $('.main-tab[data-tab="session"]'))?.click(); window.scrollTo(0, 0); };

  /* ── la fausse panne ── */
  const R = n => Math.floor(Math.random() * n), pk = a => a[R(a.length)], hx = (n = 6) => R(16 ** n).toString(16).padStart(n, "0");
  const SRC = () => { const m = S.me.toLowerCase(); return `async function loadPlayer(id) {
  const snap = await db.ref("players/" + id).once("value");
  if (!snap.exists()) throw new Error("E_NOT_FOUND " + id);
  return Object.assign({}, DEFAULTS, snap.val());
}
> loadPlayer("${m}")
  Uncaught Error: E_NOT_FOUND ${m}
    at loadPlayer (core/players.js:214:31)
    at async boot (core/main.js:88:5)
for (const s of sessions) {
  const row = s.stats["${m}"];
  goals   += row.goals;
  assists += row.assists;
}
  TypeError: Cannot read properties of undefined (reading 'goals')
[db] retry 1/5 ... timeout
[db] retry 2/5 ... timeout
[db] retry 3/5 ... checksum mismatch 0x${hx()} != 0x${hx()}
0x${hx(8)}  ${hx(4)} ${hx(4)} ${hx(4)} ${hx(4)} ${hx(4)} ${hx(4)}  |..${m}....|
0x${hx(8)}  ${hx(4)} ${hx(4)} ${hx(4)} 0000 0000 0000  |............|
0x${hx(8)}  0000 0000 0000 0000 0000 0000  |............|
SELECT goals, assists FROM stats WHERE player = '${m}';
  0 rows in set (0.00 sec)
SELECT card_id FROM album WHERE player = '${m}';
  0 rows in set (0.00 sec)
[gc] freeing block ${R(900)} .. ${900 + R(900)}
[gc] freeing block ${2000 + R(900)} .. ${3000 + R(900)}
try { restore(backup.latest) } catch (e) { panic(e) }
  panic: backup.latest is empty
render(<Home player={null} />)
  Warning: player is null, using fallback
memcpy(0x${hx()}, 0x${hx()}, ${R(8192)});
segfault at 0x${hx(8)} ip 0x${hx(8)} sp 0x${hx(8)}
[sync] ${m}/goals ........ LOST
[sync] ${m}/assists ...... LOST
[sync] ${m}/sessions ..... LOST
[sync] ${m}/album ........ LOST`.split("\n"); };
  const WAIT = ["reconnexion au serveur...", "lecture de la sauvegarde...", "analyse du disque...", "en attente de réponse..."];
  const junk = (t, p) => [...t].map(c => c !== " " && Math.random() < p ? pk("█▓▒░#%&/<>01_") : c).join("");
  // code qui défile : rafales, puis pauses où une ligne se tape lentement
  function code(cd, onBurst, onPause) {
    const g = gen, ok = () => g === gen && cd.isConnected, slow = calm(), cu = mk("span", "av-cu"); let Q = [];
    const next = () => { if (!Q.length) { Q = SRC(); const c = R(Q.length); Q = Q.slice(c).concat(Q.slice(0, c)); } return Q.shift(); };
    const line = t => { const e = mk("div"); e.append(t, cu); cd.append(e); while (cd.children.length > 72) cd.firstChild.remove(); return e.firstChild; };
    for (let i = 0; i < 68; i++) line(next());
    const burst = () => { if (!ok()) return; onBurst && onBurst(); let k = 12 + R(30); const go = () => { if (!ok()) return; line(next()); if (!R(3)) line(next()); if (--k > 0) setTimeout(go, slow ? 400 : 30 + R(34)); else pause(); }; go(); };
    const pause = () => { onPause && onPause(); const w = pk(WAIT), t = line(""); let i = 0; const ty = () => { if (!ok()) return; t.data = w.slice(0, ++i); if (i < w.length) setTimeout(ty, i > w.length - 3 ? 320 : 34); else setTimeout(burst, 650 + R(900)); }; setTimeout(ty, 350); };
    setTimeout(burst, 900);
  }
  function crash() {
    S.step = "crash"; keep("bug"); const H = innerHeight, W = innerWidth, NB = 13, h = H / NB, slow = calm();
    // photo de l'écran : en-tête, page, barre du bas, sans ce qui est hors de l'écran
    const parts = [$("body > header") || $("header"), $(".tab-panel.active"), $("#bnav")].filter(e => e && e.offsetHeight).map(e => {
      const r = e.getBoundingClientRect(), c = e.cloneNode(true), a = [...e.querySelectorAll("*")], b = [...c.querySelectorAll("*")];
      for (let i = a.length - 1; i >= 0; i--) { if (b[i].tagName === "SCRIPT" || b[i].tagName === "IFRAME" || a[i].getBoundingClientRect().top > H + 4) b[i].remove(); }
      c.style.cssText += ";position:static;inset:auto;margin:0;transform:none;width:100%;visibility:visible";
      const w = mk("div"); w.style.cssText = `position:absolute;left:${r.left}px;top:${r.top}px;width:${r.width}px`; w.append(c); return { w, t: r.top, b: Math.min(H, r.bottom) }; });
    const band = (t, hh) => { const d = mk("div", "av-sl"), n = mk("div", "in"); d.style.cssText = `top:${t}px;height:${hh}px`; n.style.cssText = `top:${-t}px;height:${H}px`;
      parts.forEach(p => { if (p.b > t && p.t < t + hh) n.append(p.w.cloneNode(true)); }); d.append(n); d.inert = true; return d; };
    const o = win("av-bug", `<div class="av-cd" aria-hidden="true"></div><div class="av-gl" aria-hidden="true"></div><div class="av-sc"></div><div class="av-tm"><p>ERREUR : l'application ne répond plus</p><button type="button" data-av="upd">&gt; forcer la mise à jour de l'application<span class="av-cu"></span></button></div>`, "L'application a planté");
    const gl = $(".av-gl", o), B = Array.from({ length: NB }, (_, i) => band(i * h, h + .5)), gr = band(H * .28, H * .2), gc = band(H * .5, H * .2), Z = Array.from({ length: 9 }, () => mk("i", "av-nz"));
    gr.classList.add("gh", "r", "of"); gc.classList.add("gh", "c", "of"); gl.append(...B, gr, gc, ...Z);
    const TX = B.flatMap(d => { const w = document.createTreeWalker(d, 4), a = []; while (w.nextNode()) if (w.currentNode.data.trim() && w.currentNode.parentNode.tagName !== "STYLE") a.push([w.currentNode, w.currentNode.data]); return a; });
    let hot = false, n = 0; const g = gen, low = B.slice(-5);
    const tear = () => { if (g !== gen) return; n++; const p = Math.min(1, .25 + n / 28), k = hot ? 1 : .16;
      B.forEach(e => { if (Math.random() < .5 * k) { const x = (R(2) ? 1 : -1) * (4 + R(26 + 70 * p)); e.style.transform = Math.random() < .3 ? "" : `translateX(${x}px) skewX(${R(5) ? 0 : R(50) - 25}deg) scaleX(${R(6) ? 1 : 1 + R(9) / 10})`; }
        if (Math.random() < .34 * k) e.classList.toggle("of", Math.random() < .15 + p * .5); });
      low.forEach((e, i) => e.classList.toggle("of", !hot || i > 1 || R(3) > 0));
      for (let i = 0; TX.length && i < 10 * k; i++) { const [t, v] = pk(TX); t.data = Math.random() < .3 ? v : junk(v, .12 + p * .5); }
      if (hot) { [[gr, 1], [gc, -1]].forEach(([e, d]) => { e.classList.toggle("of", !R(3)); e.style.transform = `translate(${d * (5 + R(18))}px,${R(H * .24) - H * .12}px)`; });
        Z.forEach(e => { e.style.cssText = R(3) ? "display:none" : `left:${R(90)}%;top:${R(78)}%;width:${8 + R(W * .3)}px;height:${2 + R(12)}px;background:${pk(["#fff", "#fff", "#e30b0b", "#00e5ff", "#000", "#000", "#ff2d95"])};opacity:${.6 + R(4) / 10}`; });
        gl.style.transform = R(9) ? "" : `translateY(${(R(2) ? -1 : 1) * (20 + R(70))}px)`; }
      setTimeout(tear, hot ? 110 + R(90) : 380); };
    const rest = () => { hot = false; gl.style.transform = ""; B.forEach(e => { if (Math.random() < .25) e.style.transform = ""; }); [gr, gc].forEach(e => e.classList.add("of")); Z.forEach(e => e.style.display = "none"); };
    if (slow) { B.forEach((e, i) => { e.style.transform = `translateX(${[14, -22, 6, 0, -30, 18][i % 6]}px)`; e.classList.toggle("of", i % 4 === 2); }); low.forEach(e => e.classList.add("of")); } else setTimeout(tear, 500);
    code($(".av-cd", o), () => { hot = !slow; }, rest);
  }
  /* ── la mise à jour qui échoue : une vingtaine de secondes ── */
  function upd() {
    S.step = "load"; const slow = calm();
    const o = win("av-bug", `<div class="ld"><div class="lo" aria-hidden="true"></div><b>0 %</b><u><i></i></u><div class="nf" role="status">&gt; ne fermez pas l'application<span class="av-cu"></span></div></div>`, "Mise à jour");
    const box = $(".ld", o), b = $("b", o), i = $("u i", o), p = $(".lo", o); let last = -1;
    const LOG = { 0: "> update --force", 8: "> connexion au serveur ..... ok", 22: "> téléchargement .......... ok", 38: "> installation ............ ok", 50: `> lecture du compte ${S.me}`, 61: "> comptage des buts ....... ?", 78: "> comptage des passes ..... ?", 90: "> comptage des vignettes .. ?", 99: "> finalisation..." };
    const dit = (t, c) => { const d = mk("div", c); d.textContent = t; p.append(d); while (p.children.length > 11) p.firstChild.remove(); };
    const set = n => { b.textContent = n + " %"; i.style.width = n + "%"; for (const k in LOG) if (+k > last && +k <= n) dit(LOG[k]); last = n; };
    const choc = n => { box.dataset.e = n; if (!slow) box.animate([{ transform: "none" }, { transform: `translate(${-4 - 3 * n}px,3px)` }, { transform: `translate(${5 + 3 * n}px,-4px) skewX(${n}deg)` }, { transform: `translate(${-3 - 2 * n}px,2px)` }, { transform: "none" }], { duration: 260 + 40 * n, easing: "steps(5)" }); };
    for (let n = 0; n <= 50; n++) later(() => set(n), n * 55);
    [[61, 4400], [75, 4900], [78, 5300], [88, 5800], [90, 6200], [92, 6600], [96, 7100], [97, 7500], [98, 8000], [99, 8700]].forEach(([n, t]) => later(() => set(n), t));
    let t = 11000;
    [["", 1900], ["buts ............ PERDUS", 2000], ["passes .......... PERDUES", 1900], ["soirées ......... PERDUES", 1700], ["vignettes ....... PERDUES", 1500]].forEach(([x, d], k) => {
      if (x) later(() => dit("> " + x, "pe"), t); later(() => { dit("> Échec. Nouvelle tentative...", "ec"); choc(k + 1); }, t + (x ? 450 : 0)); t += d; });
    later(() => { dit("> Échec.", "ec"); choc(6); $(".nf", o).textContent = "> aucune sauvegarde trouvée"; }, t);
    later(() => { box.innerHTML = ""; }, t + 1700); later(error, t + 2500);
  }
  const BK = `<i class="k" style="left:-12px;right:38%;top:21%"></i><i class="k" style="left:46%;right:-12px;top:36%"></i><i class="k" style="left:-12px;right:55%;top:78%"></i>`;
  const bug = (h, l) => { const o = win("av-bug av-er", `<div class="av-cd" aria-hidden="true"></div><div class="av-sc"></div><div class="av-bx">${BK}${h}</div>`, l); code($(".av-cd", o)); return o; };
  function error() {
    S.step = "err";
    bug(`<div class="x" aria-hidden="true">x_x</div><h3>Erreur</h3><p>Vos données sont corrompues, il semble que tout soit effacé.</p><div class="t">Joueur    : ${esc(S.me)}\nButs      : 0\nPasses    : 0\nSoirées   : 0\nVignettes : 0</div><button type="button" class="tb" data-av="enig">&gt; clique ici pour les retrouver<span class="av-cu"></span></button>`, "Erreur");
  }

  /* ── l'énigme : un seul essai ── */
  const dec = t => new TextDecoder().decode(Uint8Array.from(atob(t), c => c.charCodeAt(0)));
  const Q = "T24gcGV1dCBtZSB0cm91dmVyIGVuIGbDqXZyaWVyIG91IGVuIG1hcnMsIGVuIGJvw650ZSwgZW4gYm91bGUsIGVuIGJhbmMgb3UgYXUgYm91dCBkZSBsYSBsaWduZS4gUXVpIHN1aXMtamUgPw==", OK = new Set([4003981772, 4065139769, 3241641417, 410270441, 3091929169, 1901393837, 1872129794, 2330433151, 819749423, 1458002875, 3728348191, 519890375]);
  const net = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]+/g, " ").trim();
  function enig() {
    S.step = "enig"; keep("enig"); const T = dec(Q), slow = calm();
    const o = bug(`<p class="lg">&gt; sauvegarde de ${esc(S.me)} trouvée\n&gt; verrouillée par une énigme</p><p class="eq" aria-label="${esc(T)}"></p><form class="rp"><label>&gt;<input name="reponse" aria-label="Ta réponse" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send" maxlength="60" placeholder="ta réponse"></label><button class="tb">&gt; valider<span class="av-cu"></span></button></form><p class="lg" role="status">1 seul essai. Réfléchis bien.</p>`, "L'énigme");
    const e = $(".eq", o), f = $("form", o), a = $("input", o), l = $("[role=status]", o); let i = slow ? T.length : 0;
    const ty = () => { e.textContent = T.slice(0, i); if (i++ < T.length) later(ty, /[,.]/.test(T[i - 2] || "") ? 260 : 32); }; ty();
    f.addEventListener("submit", ev => { ev.preventDefault(); const v = a.value.trim(), n = net(v); if (a.disabled) return; if (!n) { l.textContent = "Écris une réponse d'abord."; return; }
      const good = OK.has(hash(n)); S.rep = v; a.blur(); a.disabled = true; $("button", f).disabled = true; l.textContent = "> vérification...";
      if (!good) { keep("lock"); if (!S.test) _db.ref(`eggs/${S.me}/ko27`).set(firebase.database.ServerValue.TIMESTAMP).catch(() => {}); } // noté tout de suite : recharger pendant la vérification n'offre pas de second essai
      later(good ? won : lock, 1500); });
  }
  function lock() {
    S.step = "lock"; keep("lock");
    const o = bug(`<div class="x" aria-hidden="true">x_x</div><h3>Mauvaise réponse</h3><p>espérons que tu sois plus chanceux demain...</p><p class="lg">${S.rep ? `&gt; ta réponse : ${esc(S.rep)}\n` : ""}&gt; application verrouillée\n&gt; prochain essai de réparation dans</p><div class="cdn" role="timer"></div>`, "Mauvaise réponse"), c = $(".cdn", o);
    const t = () => { const p = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(_liveNow())).filter(x => x.type !== "literal").map(x => +x.value), n = 86400 - p[0] * 3600 - p[1] * 60 - p[2];
      c.textContent = [n / 3600, n % 3600 / 60, n % 60].map(x => String(Math.floor(x)).padStart(2, "0")).join(":"); later(t, 1000); }; t();
  }
  const keep = s => { if (S && !S.test) save({ s, r: S.rep || "" }); };
  const box = (h, l) => win("av-ok", `<div class="av-bx">${h}</div>`, l);

  /* ── la fin ── */
  const scores = () => { let b = 0, p = 0; const c = (a, i) => (a || []).filter(x => x === i).length; SESSIONS.forEach(s => (s.matchs || []).forEach(m => { b += c(m.buteursA, S.me) + c(m.buteursB, S.me); p += c(m.passeursA, S.me) + c(m.passeursB, S.me); })); return `<b>${b} but${b > 1 ? "s" : ""} et ${p} passe${p > 1 ? "s" : ""}</b>`; };
  const end = (h, l) => { home(); box([8, 24, 41, 60, 77, 90].map((x, i) => `<img class="fl" src="${IMG}1f41f.webp" alt="" data-noemo style="left:${x}%;animation-delay:${i * -.55}s">`).join("") + h, l); };
  function won() {
    S.step = "won"; keep("won"); if (!S.test) pay();
    end(`${img("1f41f", "big")}<h3>Poisson d'avril !</h3><p>Bien vu, c'était bien lui. Tes données n'ont jamais bougé :<br>${scores()}, tout est là.</p><p><b>Ne dis rien aux autres.</b></p><button type="button" class="go" data-av="gift">Voir ma récompense</button>`, "Poisson d'avril !");
  }
  function gift() { box(`<h3>Belle prise !</h3><div class="hf">${img("1f3a3")}<b>Pêcheur !</b><span>A trouvé le poisson d'avril</span><em>${img("1f48e")}Haut fait Diamant</em></div><div class="bo"><div class="pq">${img("1f41f")}</div><div><b>+1 booster</b><span>Il t'attend dans tes Vignettes.</span></div></div>${S.test ? "<p><small>Mode test : rien n'a été enregistré.</small></p>" : ""}<button type="button" class="go" data-av="fin">Génial !</button>`, "Ta récompense"); }
  function midnight(r) { S.step = "mid"; keep("mid");
    end(`${img("1f41f", "big")}<h3>Poisson d'avril !</h3><p>${r ? "La réponse était : <b>un poisson</b>.<br>" : ""}Tes données n'ont jamais bougé.<br>${scores()} : tout est là.</p><button type="button" class="go" data-av="quit">Ouf !</button>`, "Poisson d'avril !"); }
  function stop() { S = null; close(); }
  function fin() { const t = S && S.test; stop(); if (!t) try { window._ftReveal("pecheur"); } catch (e) {} } // la carte de l'album
  const ACT = { upd, enig, gift, quit: stop, fin };

  /* haut fait et booster : redemandés tant que ce n'est pas confirmé (connexion coupée), jamais donnés deux fois */
  let busy = false;
  async function pay() {
    const me = who(), v = load(); if (busy || !me || !v || v.s !== "won" || v.ok || !_db) return; busy = true;
    try {
      if (!(await window._ftSave("pecheur"))) throw new Error("haut fait non enregistré");
      const wk = "avril27-" + hash(me).toString(36), ref = _db.ref("hunt/" + wk);
      const r = await ref.transaction(c => c ? undefined : { by: me, at: firebase.database.ServerValue.TIMESTAMP }), h = r.snapshot.val() || {};
      if (h.by === me && !h.credited) await firebase.app().functions("europe-west1").httpsCallable("vgHunt")({ wk });
      if (who() === me) save({ ...v, ok: 1 });
    } catch (e) { console.warn("avril:", e); } finally { busy = false; }
  }

  /* ── départ ── */
  const free = () => !document.querySelector(".sz-ov, .ch-cf, .bgo-pop, .bgo-sheet, #push-compose, #pwa-guide") && document.visibilityState !== "hidden" && !document.documentElement.classList.contains("hm-boot") && !$("#panel-saisie.active, #panel-live.active");
  function begin(test, from) {
    const me = who(); if (!me || S) return; css(); veil(false);
    S = { me, test, step: "crash", rep: (from && from.r) || "" };
    if (from && from.s === "lock") return lock();
    if (from && from.s === "enig") return enig();
    try { document.querySelector("#bmenu.open, #bmenu.on") && $("#bnav .bn-c")?.click(); } catch (e) {}
    home(); setTimeout(() => S && S.step === "crash" && !ov && guard(crash), from ? 350 : 1200);
  }
  // déjà commencé sur ce téléphone : écran noir pendant la connexion, l'appli normale n'est pas accessible entre-temps
  let vl = null; const veil = on => { if (vl) { vl.remove(); vl = null; } if (on) { css(); vl = mk("div", "sz-ov av av-bug"); document.body.appendChild(vl); setTimeout(() => veil(false), 12000); } };
  try { if (today() === DAY && Object.keys(localStorage).some(k => k.startsWith(LS + ":") && ["bug", "enig", "lock"].includes((JSON.parse(localStorage.getItem(k)) || {}).s))) veil(true); } catch (e) {}
  let off = null, egg = null, sub = false;
  async function check() {
    const me = who(), d = today(), v = me && load();
    if (!me && vl && typeof _accUser !== "undefined" && _accUser === null && document.querySelector("#loading-screen")?.style.display === "none") veil(false);
    if (!sub && me && _db) { sub = true; _db.ref("config/avrilOff").on("value", s => { off = s.val() === true; if (off && S && !S.test) stop(); if (off) veil(false); }, () => { sub = false; }); } // coupure en direct
    if (S) { if (!S.test && who() !== S.me) return stop(); if (!S.test && d !== DAY && !["won", "mid"].includes(S.step)) guard(() => midnight(S.step === "lock")); return; }
    if (!me || !_db) return;
    if (v && v.s === "won") { veil(false); if (!v.ok) pay(); return; }
    if (d !== DAY) { veil(false); if (d > DAY && v && v.s !== "mid" && SESSIONS.length && free()) { css(); S = { me, step: "mid" }; guard(() => midnight(v.s === "lock")); } return; }
    if (off) return veil(false);
    if (v && v.s === "lock") return guard(() => begin(false, v));
    if (!egg || egg.me !== me) { try { const e = (await _db.ref(`eggs/${me}`).once("value")).val() || {}; egg = { me, y: !!e.pecheur, ko: !!e.ko27 }; } catch (e) { return; } }
    if (egg.y) return veil(false);
    if (off !== false || S || who() !== me) return;
    if (egg.ko) return guard(() => begin(false, { s: "lock" }));
    if (v && v.s === "enig") return guard(() => begin(false, v));
    if (SESSIONS.length && free()) guard(() => begin(false, v)); else if (SESSIONS.length) veil(false);
  }
  let run = false; const go = async () => { if (run) return; run = true; try { await check(); } catch (e) { console.warn("avril:", e); } run = false; };
  setInterval(go, 1500); document.addEventListener("visibilitychange", go); go();
  window._avStart = () => { if (S) stop(); begin(true); };
  window._avStop = stop;

  function css() {
    if ($("#av-css")) return;
    const f = mk("link"); f.rel = "stylesheet"; f.href = "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700&display=swap"; document.head.append(f);
    const M = '"JetBrains Mono",ui-monospace,Menlo,Consolas,monospace', s = mk("style"); s.id = "av-css"; s.textContent = `
.av{z-index:9000!important;color:#fff;text-align:left}.av *{box-sizing:border-box}
.av-bug{padding:0!important;display:block!important;overflow:hidden;background:#000!important;font-family:${M};font-variant-ligatures:none}
.av-cd{position:absolute;inset:0 0 calc(118px + env(safe-area-inset-bottom,0px));padding:8px 9px;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end;font-size:9.5px;line-height:1.42}.av-cd div{white-space:pre;flex:none;min-height:1.42em}
.av-cu{display:inline-block;width:.62em;height:1.1em;margin-left:1px;background:#fff;vertical-align:-.2em}
.av-gl{position:absolute;inset:0;pointer-events:none}.av-sl{position:absolute;left:0;right:0;overflow:hidden;background:var(--bg);font-family:"Google Sans",system-ui,sans-serif;color:var(--text)}.av-sl .in{position:absolute;left:0;right:0;transform:translateZ(0)}.av-sl.of{visibility:hidden}.av-sl *{animation:none!important;transition:none!important}
.av-sl.gh{opacity:.72}.av-sl.gh::after{content:"";position:absolute;inset:0;mix-blend-mode:multiply;background:#ff2b3a}.av-sl.gh.c::after{background:#00d8ff}
.av-nz{position:absolute}.av-sc{position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(transparent 0 2px,rgba(0,0,0,.28) 2px 3px)}
.av-tm{position:absolute;left:0;right:0;bottom:0;min-height:calc(118px + env(safe-area-inset-bottom,0px));padding:10px 14px calc(16px + env(safe-area-inset-bottom,0px));background:#000;border-top:1px solid #fff;font-size:12px;line-height:1.5;display:grid;gap:9px;align-content:start}.av-tm p{margin:0;white-space:pre-wrap}
.av-tm button,.av .tb{border:1px solid #fff;border-radius:0;background:#000;color:#fff;font:700 13.5px/1.35 ${M};min-height:52px;padding:8px 10px;text-align:left;cursor:pointer;width:100%}.av-tm button:active,.av .tb:active{background:#fff;color:#000}.av-tm button:active .av-cu,.av .tb:active .av-cu{background:#000}
.av-er{display:grid!important;place-items:center;padding:16px!important}.av-er .av-cd{inset:0;opacity:.55}
.av-bx{width:100%;max-width:400px;max-height:calc(100dvh - 32px);overflow:hidden auto;border-radius:20px;border:1px solid var(--border2);background:var(--bg2);color:var(--text);padding:24px 20px 20px;text-align:center;display:grid;gap:12px;position:relative;font-family:"Google Sans",system-ui,sans-serif}.av-bx h3{margin:0;font-size:27px;line-height:1.08;font-style:italic;text-transform:uppercase;font-weight:700}.av-bx p{margin:0;font-size:16px;line-height:1.4}.av-bx .go{border:0;border-radius:14px;background:#e30b0b;color:#fff;min-height:52px;font:700 17px "Google Sans",system-ui,sans-serif;margin-top:4px;cursor:pointer}.av-bx .big{width:104px;margin:auto}.av-bx>:not(.fl):not(.k){position:relative;z-index:1}
.av-er .av-bx{overflow:visible;box-shadow:-5px 0 0 rgba(227,11,11,.75),5px 0 0 rgba(0,229,255,.55),0 0 50px 20px #000}.av .x{font-size:70px;line-height:1.15;margin-top:-20px;font-weight:700;color:#ff4a3d;text-shadow:-4px 0 #00e5ff,4px 0 #fff}.av .t{background:#000;border:1px solid #fff;color:#fff;font:13px/1.6 ${M};white-space:pre;text-align:left;padding:11px 13px}.av-bx i.k{opacity:0;position:absolute;z-index:2;background:#000;height:7px}
.ld{position:absolute;inset:0;background:#000;color:#fff;font-family:${M};display:flex;flex-direction:column;justify-content:center;gap:16px;padding:22px 18px;overflow:hidden}.av .ld b{font-size:92px;line-height:1;font-variant-numeric:tabular-nums;margin-left:-4px}.ld .lo{font-size:14px;line-height:1.6;white-space:pre-wrap;height:17.6em;display:flex;flex-direction:column;justify-content:flex-end}.ld .ec{background:#e30b0b;color:#fff;font-weight:700;width:max-content;padding:0 6px 0 0}.ld .pe{color:#ff6a5e}.ld[data-e="3"] b,.ld[data-e="4"] b{text-shadow:-3px 0 #00e5ff,3px 0 #ff2b3a}.ld[data-e="5"] b,.ld[data-e="6"] b{color:#ff4a3d;text-shadow:-6px 0 #00e5ff,6px 0 #fff}.ld[data-e="5"] u,.ld[data-e="6"] u{border-color:#ff4a3d}.ld u{display:block;height:26px;border:2px solid #fff;padding:3px;text-decoration:none}.ld u i{display:block;height:100%;width:0;background:repeating-linear-gradient(90deg,#fff 0 9px,transparent 9px 12px)}
.av .eq{margin:0;font:700 18px/1.45 ${M};text-align:left;min-height:7.3em;white-space:pre-wrap}.av .lg{white-space:pre-line;font:14px/1.5 ${M}!important;text-align:left}.av .rp{display:grid;gap:10px;margin:0}.av .rp label{display:flex;align-items:center;gap:9px;border:1px solid #fff;padding:0 11px;font:700 17px ${M}}.av .rp input{flex:1;width:100%;min-width:0;border:0;outline:0;border-radius:0;background:none;color:#fff;font:inherit;min-height:52px;padding:0}.av .rp label:focus-within{outline:2px solid #fff;outline-offset:2px}.av .cdn{font:700 34px/1 ${M};font-variant-numeric:tabular-nums}
.av-er .av-bx{background:#0f0f13;color:#fff}.av-q{position:fixed;z-index:9;right:10px;top:calc(env(safe-area-inset-top,0px) + 8px);border:1px solid #fff;border-radius:18px;background:#fff;color:#16161c;font:700 13px "Google Sans",system-ui,sans-serif;min-height:36px;padding:0 12px;cursor:pointer}
.av .hf{position:relative;overflow:hidden;border-radius:16px;padding:15px 12px;display:grid;justify-items:center;gap:5px;background:linear-gradient(135deg,rgba(167,243,255,.16),rgba(196,181,255,.16),rgba(252,165,165,.13)),#1a1a24;border:1.5px solid rgba(167,243,255,.55);color:#a5f3fc}.av .hf>img{width:74px}.av .hf b{font-size:27px;font-style:italic;text-transform:uppercase;line-height:1.1;background:linear-gradient(100deg,#a7f3ff,#c4b5ff 50%,#fca5a5);-webkit-background-clip:text;background-clip:text;color:transparent;padding:0 .12em}.av .hf span{font-size:14px;color:#d4d4de}.av .hf em{font-style:normal;font-size:14px;font-weight:700;display:flex;align-items:center;gap:5px}.av .hf em img{width:18px}.av .hf::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 35%,rgba(255,255,255,.28) 50%,transparent 65%);transform:translateX(-100%)}
.av .bo{display:flex;align-items:center;gap:15px;text-align:left;border-radius:16px;padding:12px 14px;background:#0f0f13;border:1px solid rgba(255,210,63,.45)}.av .bo b{display:block;font-size:19px;color:#ffd23f}.av .bo span{font-size:14px;color:#d4d4de}.av .pq{flex:none;position:relative;width:56px;height:80px;border-radius:7px;overflow:hidden;background:linear-gradient(160deg,#15151d,#2b2b3a 40%,#4a4a60 50%,#2b2b3a 60%,#15151d);border:1px solid #55556a;display:grid;place-items:center;transform:rotate(-6deg)}.av .pq::before{content:"";position:absolute;inset:0 0 auto;height:9px;background:linear-gradient(90deg,#8a6512,#ffe68a,#8a6512)}.av .pq img{width:32px;margin-top:8px}
.av .fl{position:absolute;top:-40px;width:26px;pointer-events:none;display:none;opacity:.45}
@media(prefers-reduced-motion:no-preference){.av-cu{animation:avb 1.06s steps(1) infinite}@keyframes avb{50%{opacity:0}}.av-er .av-bx{animation:avh 2.9s steps(1) infinite}@keyframes avh{0%,58%,100%{transform:none}61%{transform:translateX(-9px) skewX(3deg)}65%{transform:translateX(8px)}69%{transform:none}84%{transform:translateX(5px) skewX(-4deg)}88%{transform:none}}.av-bx i.k{animation:avk 2.9s steps(1) infinite}@keyframes avk{0%,55%,100%{opacity:0}58%,72%{opacity:1}76%{opacity:0}84%{opacity:1}88%{opacity:0}}.av .hf::after{animation:avs 2.2s ease-in-out infinite}@keyframes avs{60%,100%{transform:translateX(100%)}}.av .fl{display:block;animation:avf 3.2s linear infinite}@keyframes avf{to{transform:translateY(700px) rotate(320deg)}}}`;
    document.head.append(s);
  }
})();
