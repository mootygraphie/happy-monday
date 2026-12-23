/* 🐟 Poisson d'avril (1er avril 2027, heure de Paris) : fausse panne, puis chasse aux 10 poissons cachés.
   Ce fichier n'est chargé que ce jour-là (et les 3 suivants pour le message de fin), ou par « Tester » dans ★ Options.
   RIEN n'est effacé : pendant le dessin d'un écran (AV.mask), les feuilles de match sont remplacées par une copie sans le
   joueur connecté, puis les vraies sont remises aussitôt, dans la même exécution. Aucune copie n'est jamais enregistrée.
   Écritures en base, une fois les 10 poissons trouvés : eggs/{joueur}/pecheur (haut fait) et hunt/avril27-… (booster,
   crédité une seule fois par la fonction vgHunt, comme le ballon caché). Coupure : config/avrilOff = true. */
(() => {
  "use strict";
  if (window._avStart) return;
  const DAY = "2027-04-01", N = 10, LS = "hm_avril27", IMG = "https://cdn.jsdelivr.net/npm/@lobehub/fluent-emoji-3d@1.1.0/assets/";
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
  let S = null;      // partie en cours { me, test, step, found:Set, pick, pos }
  let tick = 0, gen = 0;

  /* ── scores à zéro, à l'affichage seulement ── */
  let wiped = new WeakMap();
  const wipe = (o, me) => typeof o === "string" ? (o === me ? "" : o) : Array.isArray(o) ? o.map(x => wipe(x, me))
    : o && typeof o === "object" ? Object.fromEntries(Object.entries(o).filter(([k]) => k !== me).map(([k, v]) => [k, wipe(v, me)])) : o;
  const AV = { on: false, in: false, mask(fn) {
    if (AV.in) return fn();
    if (!AV.on || !S || who() !== S.me) { AV.in = true; try { return fn(); } finally { AV.in = false; } }
    const real = SESSIONS.slice(), eg = _EGGS, cu = CUSTOM_ACH_AWARDS, fe = Object.assign({}, eg), fc = cu.filter(a => a.player !== S.me); delete fe[S.me];
    const fake = real.map(s => { let w = wiped.get(s); if (!w) wiped.set(s, w = wipe(s, S.me)); return w; });
    AV.in = true;
    try { SESSIONS.splice(0, SESSIONS.length, ...fake); _EGGS = fe; CUSTOM_ACH_AWARDS = fc; return fn(); }
    finally { SESSIONS.splice(0, SESSIONS.length, ...real); if (_EGGS === fe) _EGGS = eg; if (CUSTOM_ACH_AWARDS === fc) CUSTOM_ACH_AWARDS = cu; AV.in = false; if (S.step === "hunt") requestAnimationFrame(() => guard(fish)); /* remis avant l'affichage : pas de clignotement */ }
  } };
  const WR = ["renderStats", "renderJoueurs", "renderSessionResults", "openPlayerPanel"], orig = {};
  const hook = () => WR.forEach(n => { if (orig[n] || typeof window[n] !== "function") return; const f = orig[n] = window[n]; window[n] = function (...a) { return AV.mask(() => f.apply(this, a)); }; });
  const unhook = () => WR.forEach(n => { if (orig[n]) { window[n] = orig[n]; delete orig[n]; } });
  const mask = on => { AV.on = on; wiped = new WeakMap(); if (on) { window._AV = AV; hook(); } else { unhook(); window._AV = null; } };
  const redraw = () => { try { $(".main-tab.active")?.click(); } catch (e) { console.warn("avril:", e); } };
  const home = () => { try { $("#pp-close")?.click(); } catch (e) {} const t = $('.main-tab[data-tab="vote"]'); (t && t.style.display !== "none" ? t : $('.main-tab[data-tab="session"]'))?.click(); window.scrollTo(0, 0); };

  /* ── fenêtres : .sz-ov, donc la page derrière ne défile pas ── */
  let ov = null;
  const close = () => { gen++; if (ov) ov.remove(); ov = null; };
  const win = (cls, html, label) => { close(); ov = mk("div", "sz-ov av " + cls, html); ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", label); document.body.appendChild(ov);
    ov.addEventListener("click", e => { e.stopPropagation(); const b = e.target.closest("[data-av]"); if (b) guard(() => ACT[b.dataset.av]()); }); return ov; };
  // la moindre erreur arrête la blague et rend l'appli normale
  const guard = fn => { try { return fn(); } catch (e) { console.warn("avril:", e); stop(); } };
  const later = (fn, ms) => { const g = gen; setTimeout(() => { if (g === gen) guard(fn); }, ms); };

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
    S.step = "crash"; const H = innerHeight, W = innerWidth, NB = 13, h = H / NB, slow = calm();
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
  function upd() {
    const u = $(".av-tm", ov); u.innerHTML = `<p role="status"></p>`; const p = u.firstChild; let q = 0;
    const w = t => { p.textContent = `> update --force\n[${"#".repeat(Math.floor(q / 5)).padEnd(20, ".")}] ${q} %${t}`; }; w("");
    const st = () => { q = Math.min(99, q + 3 + R(9)); w(""); if (q < 99) return later(st, 120); later(() => w("\nÉCHEC : données illisibles"), 900); later(error, 2000); }; later(st, 120);
  }
  function error() {
    S.step = "err"; mask(true); redraw(); keep();
    const o = win("av-bug av-er", `<div class="av-cd" aria-hidden="true"></div><div class="av-sc"></div><div class="av-bx"><i class="k" style="left:-12px;right:38%;top:21%"></i><i class="k" style="left:46%;right:-12px;top:36%"></i><i class="k" style="left:-12px;right:55%;top:78%"></i>
      <div class="x" aria-hidden="true">x_x</div><h3>Erreur</h3><p>Vos données sont corrompues, il semble que tout soit effacé.</p><div class="t">Joueur    : ${esc(S.me)}\nButs      : 0\nPasses    : 0\nSoirées   : 0\nVignettes : 0</div><button type="button" class="tb" data-av="mission">&gt; clique ici pour les retrouver<span class="av-cu"></span></button></div>`, "Erreur");
    code($(".av-cd", o));
  }
  const box = (h, l) => win("av-ok", `<div class="av-bx">${h}</div>`, l);
  function mission() { S.step = "mission"; keep(); box(`${img("1f41f", "big")}<h3>Retrouve les 10 poissons</h3><p>Ils sont cachés un peu partout dans l'appli. Quand tu les auras tous, tes données reviendront.</p><button type="button" class="go" data-av="hunt">C'est parti !</button>`, "Retrouve les 10 poissons"); }

  /* ── la chasse : un poisson par écran, plus deux au hasard ; écrans et places propres à chaque joueur ── */
  const HOSTS = { home: () => $("#panel-vote"), sess: () => $("#panel-session"), rec: () => $("#panel-stats"), stat: () => $("#panel-dashboard"), eff: () => $("#panel-joueurs"),
    vig: () => $('.main-tab[data-tab="vignettes"]')?.style.display === "none" ? $("#panel-vote") : $("#panel-vignettes"), fic: () => $("#pp-body"),
    menu: () => document.body.classList.contains("bn-on") ? $("#bmenu .bm-in") : $("#panel-vote") };
  const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const draw = me => { const r = rng(hash(me + DAY)), L = Object.keys(HOSTS), X = ["home", "sess", "rec", "stat", "vig"].sort((a, b) => hash(a + me) - hash(b + me)); return L.concat(X.slice(0, N - L.length)).map((h, i) => ({ id: i, h, seed: Math.floor(r() * 4e9) })); };
  // choisit, parmi 24 places tirées pour ce joueur, celle qui gêne le moins (ni petit bouton ni texte dessous)
  function place(f, host) {
    const o = host.getBoundingClientRect(), W = o.width, H = Math.min(host.scrollHeight, 1700); if (W < 200 || H < 260) return null;
    const r = rng(f.seed), RC = []; for (const e of [...host.querySelectorAll("button,a,input,select,b,span,small,p,h3,em,td")].slice(0, 700)) { const q = e.getBoundingClientRect(); if (!q.width || !q.height) continue; const small = /^(BUTTON|A|INPUT|SELECT)$/.test(e.tagName); if (small && q.width * q.height > 16000) continue; if (!small && e.children.length) continue; RC.push([q.left - o.left, q.top - o.top + host.scrollTop, q.right - o.left, q.bottom - o.top + host.scrollTop, small ? 6 : 1]); }
    const near = Object.values(S.pos).filter(p => p.h === f.h); let best = null;
    for (let i = 0; i < 24; i++) { const x = 34 + r() * (W - 68), y = 84 + r() * Math.max(1, H - 84 - 64); let s = 0;
      for (const q of RC) if (x + 19 > q[0] && x - 19 < q[2] && y + 19 > q[1] && y - 19 < q[3]) s += q[4];
      if (near.some(p => Math.abs(p.y - y) < 70 && Math.abs(p.x * W - x) < 70)) s += 50;
      if (!best || s < best.s) best = { s, x, y }; if (!s) break; }
    return { h: f.h, x: best.x / W, y: best.y };
  }
  function fish() {
    if (!S || S.step !== "hunt" || ov) return;
    if (who() !== S.me) return stop();
    S.pick.forEach(f => { if (S.found.has(f.id)) return; const host = HOSTS[f.h](); if (!host || !host.offsetHeight) return;
      let b = document.getElementById("av-f" + f.id); if (b && host.contains(b) && b.offsetTop < host.scrollHeight) return; if (b) b.remove();
      let p = S.pos[f.id]; if (!p || p.y > host.scrollHeight - 40) { delete S.pos[f.id]; p = place(f, host); if (!p) return; S.pos[f.id] = p; }
      if (getComputedStyle(host).position === "static") host.style.position = "relative";
      b = mk("button", "av-f", img("1f41f")); b.type = "button"; b.id = "av-f" + f.id; b.setAttribute("aria-label", "Poisson caché"); b.style.cssText = `left:${p.x * 100}%;top:${p.y}px;--a:${f.seed % 50 - 25}deg`;
      b.addEventListener("click", e => { e.stopPropagation(); e.preventDefault(); guard(() => grab(f, b)); }); host.appendChild(b); });
  }
  function grab(f, b) {
    if (!S || S.found.has(f.id)) return; S.found.add(f.id); keep(); pill(); b.classList.add("got"); setTimeout(() => b.remove(), 600);
    const n = S.found.size; _showToast(n < N ? `🐟 Et de ${n} ! Plus que ${N - n}` : "🐟 Le dernier !"); if (n >= N) later(won, 1000);
  }
  const keep = () => { if (S && !S.test) save({ s: S.step, f: [...S.found] }); };
  function pill() {
    let p = $("#av-pill"); if (!S || S.step !== "hunt") return p && p.remove();
    if (!p) { p = mk("div"); p.id = "av-pill"; const h = $("body > header") || $("header"), y = h ? h.getBoundingClientRect().bottom : 0; if (y > 30 && y < 160) p.style.top = y - 16 + "px"; /* à cheval sous l'en-tête, sans cacher le titre */ document.body.appendChild(p); p.addEventListener("click", e => { const b = e.target.closest("[data-av]"); if (b) guard(() => ACT[b.dataset.av]()); }); }
    p.innerHTML = `<span role="status">${img("1f41f")}${String(S.found.size).padStart(2, "0")}/${N}</span>${S.test ? `<button type="button" data-av="won">Voir la fin</button><button type="button" data-av="quit" aria-label="Quitter le test">✕</button>` : ""}`;
  }
  function hunt() { close(); S.step = "hunt"; keep(); mask(true); redraw(); pill(); clearInterval(tick); tick = setInterval(() => guard(fish), 600); later(fish, 250); }
  const clear = () => { clearInterval(tick); document.querySelectorAll(".av-f").forEach(e => e.remove()); $("#av-pill")?.remove(); };

  /* ── la fin ── */
  const scores = () => { let b = 0, p = 0; const c = (a, i) => (a || []).filter(x => x === i).length; SESSIONS.forEach(s => (s.matchs || []).forEach(m => { b += c(m.buteursA, S.me) + c(m.buteursB, S.me); p += c(m.passeursA, S.me) + c(m.passeursB, S.me); })); return `<b>${b} but${b > 1 ? "s" : ""} et ${p} passe${p > 1 ? "s" : ""}</b>`; };
  const end = (h, l) => { mask(false); clear(); home(); box([8, 24, 41, 60, 77, 90].map((x, i) => `<img class="fl" src="${IMG}1f41f.webp" alt="" data-noemo style="left:${x}%;animation-delay:${i * -.55}s">`).join("") + h, l); };
  function won() {
    S.step = "won"; if (!S.test) { save({ s: "won", f: [...S.found] }); pay(); }
    end(`${img("1f41f", "big")}<h3>Poisson d'avril !</h3><p>Tes données n'ont jamais bougé.<br>${scores()} : tout est là.</p><button type="button" class="go" data-av="gift">Voir ma récompense</button>`, "Poisson d'avril !");
  }
  function gift() { box(`<h3>10 sur 10 !</h3><div class="hf">${img("1f3a3")}<b>Pêcheur !</b><span>A retrouvé les 10 poissons d'avril</span><em>${img("1f48e")}Haut fait Diamant</em></div><div class="bo"><div class="pq">${img("1f41f")}</div><div><b>+1 booster</b><span>Il t'attend dans tes Vignettes.</span></div></div>${S.test ? "<p><small>Mode test : rien n'a été enregistré.</small></p>" : ""}<button type="button" class="go" data-av="quit">Génial !</button>`, "Ta récompense"); }
  function midnight() { const n = S.found.size; if (!S.test) save({ s: "mid", f: [...S.found] }); S.step = "mid";
    end(`${img("1f41f", "big")}<h3>Poisson d'avril !</h3><p>Minuit a sonné, tu en étais à ${n}/${N}.<br>Tes données n'ont jamais bougé.<br>${scores()} : tout est là.</p><button type="button" class="go" data-av="quit">Ouf !</button>`, "Poisson d'avril !"); }
  function stop() { const live = S && AV.on; S = null; try { mask(false); } catch (e) {} close(); clear(); if (live) redraw(); }
  const ACT = { upd, mission, hunt, won: () => { S.pick.forEach(f => S.found.add(f.id)); won(); }, gift, quit: stop };

  /* haut fait et booster : redemandés tant que ce n'est pas confirmé (connexion coupée), jamais donnés deux fois */
  let busy = false;
  async function pay() {
    const me = who(), v = load(); if (busy || !me || !v || v.s !== "won" || v.ok || !_db) return; busy = true;
    try {
      if (!(await _db.ref(`eggs/${me}/pecheur`).once("value")).exists()) await _db.ref(`eggs/${me}/pecheur`).set(firebase.database.ServerValue.TIMESTAMP);
      const wk = "avril27-" + hash(me).toString(36), ref = _db.ref("hunt/" + wk);
      const r = await ref.transaction(c => c ? undefined : { by: me, at: firebase.database.ServerValue.TIMESTAMP }), h = r.snapshot.val() || {};
      if (h.by === me && !h.credited) await firebase.app().functions("europe-west1").httpsCallable("vgHunt")({ wk });
      if (who() === me) save({ ...v, ok: 1 });
    } catch (e) { console.warn("avril:", e); } finally { busy = false; }
  }

  /* ── départ ── */
  const free = () => !document.querySelector(".sz-ov, .ch-cf, .bgo-pop, .bgo-sheet, #push-compose, #pwa-guide") && document.visibilityState !== "hidden" && !document.documentElement.classList.contains("hm-boot") && !$("#panel-saisie.active, #panel-live.active");
  function begin(test, from) {
    const me = who(); if (!me || S) return; css();
    S = { me, test, step: "crash", found: new Set(from ? from.f : []), pick: draw(me), pos: {} };
    if (from && from.s === "hunt") return hunt();
    try { document.querySelector("#bmenu.open, #bmenu.on") && $("#bnav .bn-c")?.click(); } catch (e) {}
    home(); setTimeout(() => S && S.step === "crash" && !ov && guard(crash), 1200);
  }
  let off = null, egg = null;
  async function check() {
    const me = who(), d = today(), v = me && load();
    if (S) { if (!S.test && d !== DAY && !["won", "mid"].includes(S.step)) guard(midnight); return; }
    if (!me || !_db || !SESSIONS.length) return;
    if (v && v.s === "won") { if (!v.ok) pay(); return; }
    if (d !== DAY) { if (d > DAY && v && v.s !== "mid" && free()) { css(); S = { me, step: "mid", found: new Set(v.f), pick: [], pos: {} }; guard(midnight); } return; }
    if (off === null || !egg || egg.me !== me) { try { const [a, b] = await Promise.all([_db.ref("config/avrilOff").once("value"), _db.ref(`eggs/${me}/pecheur`).once("value")]); off = a.val() === true; egg = { me, y: b.exists() }; } catch (e) { return; } }
    if (!off && !egg.y && !S && who() === me && free()) guard(() => begin(false, v));
  }
  setInterval(() => check().catch(() => {}), 5000); document.addEventListener("visibilitychange", () => check().catch(() => {})); check().catch(() => {});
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
.av .hf{position:relative;overflow:hidden;border-radius:16px;padding:15px 12px;display:grid;justify-items:center;gap:5px;background:linear-gradient(135deg,rgba(167,243,255,.16),rgba(196,181,255,.16),rgba(252,165,165,.13)),#1a1a24;border:1.5px solid rgba(167,243,255,.55);color:#a5f3fc}.av .hf>img{width:74px}.av .hf b{font-size:27px;font-style:italic;text-transform:uppercase;line-height:1.1;background:linear-gradient(100deg,#a7f3ff,#c4b5ff 50%,#fca5a5);-webkit-background-clip:text;background-clip:text;color:transparent;padding:0 .12em}.av .hf span{font-size:14px;color:#d4d4de}.av .hf em{font-style:normal;font-size:14px;font-weight:700;display:flex;align-items:center;gap:5px}.av .hf em img{width:18px}.av .hf::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 35%,rgba(255,255,255,.28) 50%,transparent 65%);transform:translateX(-100%)}
.av .bo{display:flex;align-items:center;gap:15px;text-align:left;border-radius:16px;padding:12px 14px;background:#0f0f13;border:1px solid rgba(255,210,63,.45)}.av .bo b{display:block;font-size:19px;color:#ffd23f}.av .bo span{font-size:14px;color:#d4d4de}.av .pq{flex:none;position:relative;width:56px;height:80px;border-radius:7px;overflow:hidden;background:linear-gradient(160deg,#15151d,#2b2b3a 40%,#4a4a60 50%,#2b2b3a 60%,#15151d);border:1px solid #55556a;display:grid;place-items:center;transform:rotate(-6deg)}.av .pq::before{content:"";position:absolute;inset:0 0 auto;height:9px;background:linear-gradient(90deg,#8a6512,#ffe68a,#8a6512)}.av .pq img{width:32px;margin-top:8px}
.av .fl{position:absolute;top:-40px;width:26px;pointer-events:none;display:none;opacity:.45}
.av-f{position:absolute;z-index:40;width:50px;height:50px;margin:-25px 0 0 -25px!important;padding:0!important;border:0!important;background:none!important;display:grid;place-items:center;cursor:pointer;-webkit-tap-highlight-color:transparent}.av-f img{width:34px;height:34px;filter:drop-shadow(0 2px 4px rgba(0,0,0,.6));transform:rotate(var(--a))}.av-f.got{pointer-events:none}
#av-pill{position:fixed;z-index:2500;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top,0px) + 8px);display:flex;align-items:center;gap:6px;padding:4px;border-radius:24px;background:#fff;color:#16161c;box-shadow:0 4px 16px rgba(0,0,0,.45);font:700 16px "Google Sans",system-ui,sans-serif;white-space:nowrap}#av-pill span{display:flex;align-items:center;gap:6px;padding:3px 10px 3px 7px;font-variant-numeric:tabular-nums}#av-pill img{width:22px;height:22px}#av-pill button{border:0;border-radius:18px;background:#e9e9ef;color:#16161c;font:700 13px "Google Sans",system-ui,sans-serif;min-width:36px;height:36px;padding:0 11px;cursor:pointer}
@media(prefers-reduced-motion:no-preference){.av-cu{animation:avb 1.06s steps(1) infinite}@keyframes avb{50%{opacity:0}}.av-er .av-bx{animation:avh 2.9s steps(1) infinite}@keyframes avh{0%,58%,100%{transform:none}61%{transform:translateX(-9px) skewX(3deg)}65%{transform:translateX(8px)}69%{transform:none}84%{transform:translateX(5px) skewX(-4deg)}88%{transform:none}}.av-bx i.k{animation:avk 2.9s steps(1) infinite}@keyframes avk{0%,55%,100%{opacity:0}58%,72%{opacity:1}76%{opacity:0}84%{opacity:1}88%{opacity:0}}.av .hf::after{animation:avs 2.2s ease-in-out infinite}@keyframes avs{60%,100%{transform:translateX(100%)}}.av .fl{display:block;animation:avf 3.2s linear infinite}@keyframes avf{to{transform:translateY(700px) rotate(320deg)}}.av-f.got img{animation:avg .5s forwards}@keyframes avg{40%{transform:scale(2) rotate(160deg)}to{transform:scale(.2) rotate(360deg) translateY(-120px);opacity:0}}}`;
    document.head.append(s);
  }
})();
