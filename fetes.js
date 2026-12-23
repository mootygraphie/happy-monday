/* Fêtes 2027 (heure de Paris) : 2 février (crêpe), 14 février (âme sœur), 28 mars (œufs). Chargé seulement ces jours-là (et 3 jours de plus
   pour enregistrer une récompense en attente), ou par l'œil de ★ Options : dans ce cas rien n'est enregistré.
   Aucune donnée de match n'est touchée. Écritures, une fois la fête réussie : eggs/{joueur}/crepe, ames ou oeufs (haut fait et carte), et pour
   Pâques hunt/oeufs27-… (booster, crédité une fois par vgHunt). Coupure en direct : config/crepeOff, amesOff, oeufsOff = true. */
(() => {
"use strict";
if (window._ftStart) return;
const IMG = "https://cdn.jsdelivr.net/npm/@lobehub/fluent-emoji-3d@1.1.0/assets/", N = 20;
const DAYS = { "2027-02-02": "crepe", "2027-02-14": "ames", "2027-03-28": "oeufs" }, DATE = Object.fromEntries(Object.entries(DAYS).map(([d, k]) => [k, d]));
const PILL = { crepe: ["1f95e", "La crêpe"], ames: ["1f49d", "Âme sœur"] };
const $ = (q, r) => (r || document).querySelector(q), mk = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
const who = () => (typeof _accPlayer === "function" && _accPlayer()) || null, esc = x => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(_liveNow()));
const calm = matchMedia("(prefers-reduced-motion:reduce)").matches, pl = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;
const img = (c, cls) => `<img src="${IMG}${c}.webp" alt="" data-noemo${cls ? ` class="${cls}"` : ""}>`, im = (c, w, cls) => `<img src="${IMG}${c}.webp" alt="" data-noemo class="${cls || ""}" style="width:${w}px">`;
const key = id => `hm_ft27_${id}:${who()}`, load = id => { try { return JSON.parse(localStorage.getItem(key(id))) || null; } catch (e) { return null; } }, save = (id, v) => { try { localStorage.setItem(key(id), JSON.stringify(v)); } catch (e) {} };
const hash = s => [...s].reduce((a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
let S = null, ov = null, gen = 0, tick = 0; // S = { me, id, test, step, … }

/* ── fenêtres : .sz-ov, donc la page derrière ne défile pas ; la moindre erreur ferme tout ── */
const close = () => { gen++; if (ov) ov.remove(); ov = null; };
const stop = () => { S = null; close(); clear(); };
const guard = fn => { try { return fn(); } catch (e) { console.warn("fetes:", e); stop(); } };
const later = (fn, ms) => { const g = gen; setTimeout(() => { if (g === gen) guard(fn); }, ms); };
const win = (html, label) => { close(); ov = mk("div", "sz-ov ft", html); ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", label); document.body.appendChild(ov);
  ov.addEventListener("click", e => { e.stopPropagation(); const b = e.target.closest("[data-ft]"); if (b) guard(() => ACT[b.dataset.ft]()); }); return ov; };
const full = (cls, label) => { win(`<div class="ft-in ${cls}"></div><button type="button" class="ft-x" data-ft="hide" aria-label="Fermer">✕</button>`, label); const g = gen, el = $(".ft-in", ov); return [el, { on: () => g === gen, later }]; };
const head = (h, p) => `<h3>${h}</h3><p class="sb">${p}</p>`;
const anim = (e, k, o) => calm ? Promise.resolve() : e.animate(k, o).finished.catch(() => {});
const hf = (i, n, d, c) => `<div class="hf ${c || ""}">${img(i)}<b>${n}</b><span>${d}</span>${c && /att/.test(c) ? "" : `<em>${img("1f48e")}Haut fait Diamant</em>`}</div>`;
const note = () => S.test ? `<p class="nt">Mode test : rien n'est enregistré.</p>` : "";
const win1 = v => { S.step = "won"; if (!S.test) { save(S.id, { s: "won", v }); pay(); } }; // réussi

/* ── 2 février : la crêpe vue de dessus. Le doigt marche d'office ; la secousse s'ajoute quand le téléphone le permet ── */
const T=460,TEX={};
const bruit=(s,f)=>{const n=f+2,g=Array.from({length:n*n},()=>s());return(x,y)=>{x*=f;y*=f;const i=x|0,j=y|0,u=x-i,v=y-j,a=u*u*(3-2*u),b=v*v*(3-2*v),k=j*n+i;return(g[k]*(1-a)+g[k+1]*a)*(1-b)+(g[k+n]*(1-a)+g[k+n+1]*a)*b}};
// une face de crêpe : pâte dorée, taches de cuisson, bord croustillant ; dragon : l'écusson du club grillé dessus
const texture=(dragon)=>new Promise(ok=>{const key=dragon?"d":"p";if(TEX[key])return ok(TEX[key]);let q=dragon?77:31;const r=()=>{q=q+0x6D2B79F5|0;let t=Math.imul(q^q>>>15,1|q);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296},c=document.createElement("canvas");c.width=c.height=T;const x=c.getContext("2d"),I=x.createImageData(T,T),D=I.data;
 const n1=bruit(r,5),n2=bruit(r,13),n3=bruit(r,34),n4=bruit(r,90),w=bruit(r,6);
 for(let j=0;j<T;j++)for(let i=0;i<T;i++){const u=i/T,v=j/T,dx=u-.5,dy=v-.5,R=.478+(w(u,v)-.5)*.03,d=Math.hypot(dx,dy)/R,k=(j*T+i)*4;if(d>1)continue;
  const base=n1(u,v)*.5+n2(u,v)*.3+n3(u,v)*.2;const bord=Math.max(0,(d-.86)/.14),b=Math.min(1,bord*bord*(.6+n3(u,v)*.9));
  let C=[250-26*base,214-46*base,140-58*base];const mix=(A,m)=>C=C.map((c,z)=>c+(A[z]-c)*m);mix([150,78,22],b*.85);const l=1.06-(dx+dy)*.22+(n4(u,v)-.5)*.07;
  D[k]=C[0]*l;D[k+1]=C[1]*l;D[k+2]=C[2]*l;D[k+3]=Math.min(1,(1-d)*60)*255}
 x.putImageData(I,0,0);TEX[key]=c;
 // taches de cuisson : petites bulles brunes, plus serrées par endroits, seulement sur la crêpe
 x.globalCompositeOperation="source-atop";for(let k=0;k<(dragon?150:420);k++){const a=r()*6.283,m=Math.sqrt(r())*T*.45,X=T/2+Math.cos(a)*m,Y=T/2+Math.sin(a)*m,z=n1(X/T,Y/T);if(z<.42&&r()<.75)continue;const R=3+r()*r()*(dragon?13:20),g=x.createRadialGradient(X,Y,R*.15,X,Y,R),o=.22+r()*.5;g.addColorStop(0,`rgba(176,100,34,${o})`);g.addColorStop(.6,`rgba(158,84,24,${o*.85})`);g.addColorStop(1,"rgba(158,84,24,0)");x.save();x.translate(X,Y);x.rotate(a*3);x.scale(1,.65+r()*.35);x.translate(-X,-Y);x.fillStyle=g;x.fillRect(X-R,Y-R,R*2,R*2);x.restore()}x.globalCompositeOperation="source-over";if(!dragon)return ok(c);
 const im=new Image();im.onerror=()=>ok(c);im.onload=()=>{const o=document.createElement("canvas"),W=T*.6,H=W*im.height/im.width;o.width=W;o.height=H;const y=o.getContext("2d");y.drawImage(im,0,0,W,H);y.globalCompositeOperation="source-in";y.fillStyle="#5a2708";y.fillRect(0,0,W,H);x.globalAlpha=.35;for(const[a,b]of[[3,0],[-3,0],[0,3],[0,-3]])x.drawImage(o,(T-W)/2+a,(T-H)/2+b);x.globalAlpha=.8;x.drawImage(o,(T-W)/2,(T-H)/2);x.globalAlpha=1;ok(c)};im.src="icons/dragon.png"});
const poele=()=>`<div class="pl"><div class="man"><img src="icons/ecusson-hmft.png" alt=""></div><div class="cul"></div><div class="omb"></div><div class="crp"><canvas width="${T}" height="${T}"></canvas><canvas class="dos" width="${T}" height="${T}"></canvas></div><div class="ann"></div></div>`;
const poser=async el=>{const[a,b]=await Promise.all([texture(false),texture(true)]),c=el.querySelectorAll(".crp canvas");if(c.length){c[0].getContext("2d").drawImage(a,0,0);c[1].getContext("2d").drawImage(b,0,0)}};
// saut : la crêpe grossit vers nous, tourne, et retombe ; demi = nombre de demi-tours
const saut=async(el,haut,demi,ms)=>{const c=el.querySelector(".crp"),o=el.querySelector(".omb"),p=el.querySelector(".pl"),r0=+(c.dataset.r||0),r1=r0+demi*180;c.dataset.r=r1;const f=(s,r,y=0)=>`translateY(${y}px) scale(${s}) rotateX(${r}deg)`;
 anim(p,[{transform:"none"},{transform:"translateY(16px)",offset:.1},{transform:"translateY(-14px)",offset:.22},{transform:"none",offset:.45},{transform:"none",offset:.94},{transform:"translateY(9px)",offset:.97},{transform:"none"}],{duration:ms});
 anim(o,[{transform:"scale(1)",opacity:.55},{transform:`translateY(${haut*46}px) scale(.72)`,opacity:.25,offset:.5},{transform:"scale(1)",opacity:.55}],{duration:ms});
 await anim(c,[{transform:f(1,r0),easing:"cubic-bezier(.15,.7,.4,1)"},{transform:f(1+haut*.62,(r0+r1)/2,-haut*70),offset:.5,easing:"cubic-bezier(.6,0,.85,.3)"},{transform:f(1,r1)}],{duration:ms});c.style.transform=`rotateX(${r1}deg)`};
const eclat=el=>{if(calm)return;const p=el.querySelector(".pl");for(let i=0;i<18;i++){const s=document.createElement("i");s.className="ecl";p.append(s);const a=i/18*6.283,d=170+Math.random()*70;anim(s,[{transform:`rotate(${a}rad) translateX(105px) scaleX(.4)`,opacity:1},{transform:`rotate(${a}rad) translateX(${d}px) scaleX(1)`,opacity:0}],{duration:650,easing:"ease-out"}).then(()=>s.remove())}};
const gagne=(el,o)=>{eclat(el);win1();o.later(()=>{el.innerHTML=head("Quelle crêpe !","Retournée comme un chef")+`<div class="sce">${hf("1f95e","Frank Suzette","A fait sauter la crêpe à la Chandeleur","plein")}</div>${note()}<button type="button" class="go" data-ft="card">Voir ma carte</button>`},1500)};
// capteur : force hors gravité. Android : direct. iPhone : Apple impose un accord, d'où le bouton, facultatif
const capteur=(el,o,f)=>{const D=window.DeviceMotionEvent;if(!D||!matchMedia("(pointer:coarse)").matches)return;
 const mv=e=>{if(!o.on())return removeEventListener("devicemotion",mv);const a=e.acceleration,g=e.accelerationIncludingGravity;let k;if(a&&a.x!=null)k=Math.hypot(a.x,a.y,a.z);else if(g&&g.x!=null)k=Math.abs(Math.hypot(g.x,g.y,g.z)-9.81);else return;f(k)};
 if(!D.requestPermission)return addEventListener("devicemotion",mv);
 const b=mk("button","lk cap","Jouer aussi en secouant");b.type="button";el.append(b);b.onclick=async()=>{try{if(await D.requestPermission()!=="granted")throw 0;addEventListener("devicemotion",mv);b.textContent="Secousse activée"}catch(x){b.textContent="Pas grave, joue au doigt"}b.disabled=true}};
const geste=(z,f)=>{let p=null;z.style.touchAction="none";z.addEventListener("pointerdown",e=>{p=[e.clientY,performance.now()];z.setPointerCapture(e.pointerId)});z.addEventListener("pointerup",e=>{if(!p)return;const d=p[0]-e.clientY,v=d/Math.max(40,performance.now()-p[1]);p=null;f(d,v)});z.addEventListener("pointercancel",()=>p=null)};
function crepeJeu(el,o){el.innerHTML=head("Étale la pâte","Du doigt, jusqu'au bord de la poêle")+`<div class="sce">${poele()}</div>`;const p=el.querySelector(".pl"),crp=el.querySelector(".crp"),om=el.querySelector(".omb"),sb=el.querySelector(".sb"),z=el.querySelector(".sce");crp.style.opacity=0;om.style.opacity=0;poser(el);
 const c=document.createElement("canvas");c.width=c.height=T;c.className="pate";p.append(c);const x=c.getContext("2d");let reste=[];for(let i=20;i<T;i+=20)for(let j=20;j<T;j+=20)if(Math.hypot(i-T/2,j-T/2)<T*.44)reste.push([i,j]);const N=reste.length;let etat=0,last=[T/2,T/2];
 x.save();x.beginPath();x.arc(T/2,T/2,T*.475,0,7);x.clip();const g=x.createRadialGradient(T*.4,T*.35,20,T/2,T/2,T*.5);g.addColorStop(0,"#fff3d0");g.addColorStop(1,"#f3d999");x.fillStyle=g;const goutte=(a,b,r)=>{x.beginPath();x.arc(a,b,r,0,7);x.fill();reste=reste.filter(q=>Math.hypot(q[0]-a,q[1]-b)>r)};goutte(T/2,T/2,78);
 const etale=(a,b)=>{if(etat)return;const d=Math.hypot(a-last[0],b-last[1]),k=Math.ceil(d/16)||1;for(let i=1;i<=k;i++)goutte(last[0]+(a-last[0])*i/k,last[1]+(b-last[1])*i/k,46+Math.random()*7);last=[a,b];if(reste.length<N*.07)cuire()};
 const cuire=async()=>{etat=1;x.beginPath();x.arc(T/2,T/2,T*.475,0,7);x.fill();el.querySelector("h3").textContent="Ça cuit…";sb.textContent="Sens-moi cette odeur";crp.style.opacity=1;om.style.opacity="";await anim(c,[{opacity:1},{opacity:0}],{duration:1500});if(calm)await new Promise(r=>setTimeout(r,600));c.remove();if(!o.on())return;etat=2;el.querySelector("h3").textContent="Fais-la sauter !";sb.textContent="Un coup sec vers le haut"};
 const pos=e=>{const r=c.getBoundingClientRect();return[(e.clientX-r.left)/r.width*T,(e.clientY-r.top)/r.height*T]},go=async()=>{if(etat!==2)return;etat=3;await saut(el,1.05,1,1350);if(!o.on())return;sb.textContent="Le dragon est servi !";gagne(el,o)};
 z.addEventListener("pointerdown",e=>{if(!etat){last=pos(e);etale(...last)}});z.addEventListener("pointermove",e=>{if(!etat&&e.buttons)etale(...pos(e))});geste(z,d=>{if(d>20)go()});capteur(el,o,k=>{if(k>14)go()})}
const crepeGo = () => { const [el, o] = full("crepe", "La crêpe de la Chandeleur"); crepeJeu(el, o); };

/* ── 14 février : l'âme sœur. Buts à deux, sinon victoires, sinon matchs, sinon tirage au sort, sinon Célibattant(e) ── */
const face = n => `<span class="fa">${portraitImg(n)}</span>`;
function amesGo() {
  const [el, o] = full("ames", "Ton âme sœur du lundi"), A = S.me, B = S.duo || (S.duo = _duoBest(A) || _duoLot(A)), w = B.w, d = B.d || {}, solo = _duoSub(A), row = (t, n) => `<div><span>${t}</span><b>${n}</b></div>`;
  el.innerHTML = head("Ton âme sœur du lundi", "Quelqu'un ici te comprend mieux que les autres") + `<div class="sce"><button type="button" class="ht" aria-label="Découvrir ton âme sœur">${im("1f496", 210)}<span>Touche le cœur</span></button></div>`;
  $(".ht", el).onclick = async e => { const b = e.currentTarget; b.disabled = true; await anim(b, [{ transform: "scale(1)" }, { transform: "scale(1.18)" }, { transform: "scale(.96)" }, { transform: "scale(1.3)" }, { transform: "scale(0)" }], { duration: 1500 }); if (!o.on()) return; guard(() => {
    const det = B.k === "b" ? `<div class="nb"><b>${d.b}</b> but${d.b > 1 ? "s" : ""} à deux</div><div class="fl2">${row(`Passe de ${esc(w)}, but de ${esc(A)}`, d.de)}${row(`Passe de ${esc(A)}, but de ${esc(w)}`, d.vers)}</div>`
      : B.k === "v" ? `<div class="nb"><b>${d.v}</b> victoire${d.v > 1 ? "s" : ""} ensemble</div><div class="fl2">${row("Matchs dans la même équipe", d.m)}${row("Buts à deux", "Bientôt")}</div>`
      : B.k === "m" ? `<div class="nb"><b>${d.m}</b> match${d.m > 1 ? "s" : ""} ensemble</div><div class="fl2">${row("Victoires ensemble", "Bientôt")}${row("Buts à deux", "Bientôt")}</div>`
      : B.k === "t" ? `<div class="fl2"><div><span>Vous n'avez encore joué avec personne : le tirage au sort vous a réunis.</span></div></div>`
      : `<div class="fl2"><div><span>Tu n'as pas encore trouvé chaussure à crampons à ton pied. Mais ça ne va pas tarder&nbsp;!</span></div></div>`;
    el.innerHTML = head(w ? `${esc(A)} et ${esc(w)}` : solo + " !", w ? B.k === "t" ? "Le hasard fait bien les choses" : "Vous étiez faits pour jouer ensemble" : "Le terrain est plein de belles rencontres") + `<div class="sce du">${face(A)}${im("2764-fe0f", 66, "mid")}${w ? face(w) : `<span class="fa inq">${img("1f45f")}</span>`}</div>${det}<button type="button" class="go">Ouvrir mon cadeau</button>`;
    const f = el.querySelectorAll(".fa"), E = { duration: 600, easing: "cubic-bezier(.2,1.4,.4,1)" }; anim(f[0], [{ transform: "translateX(-200px)" }, { transform: "none" }], E); anim(f[1], [{ transform: "translateX(200px)" }, { transform: "none" }], E);
    $(".go", el).onclick = () => guard(() => { win1(w ? { w, k: B.k, at: _liveNow() } : { k: "c", at: _liveNow() });
      el.innerHTML = head(w ? "Âmes sœurs" : solo, w ? "Votre carte est dans ton album" : "Ta carte est dans ton album") + `<div class="sce cs"><div class="vgc grand">${window._ftCard(A, w)}</div></div>${w ? hf("1f49d", "Âmes sœurs", "A trouvé sa moitié sur le terrain", "lg2") : hf("1f49d", "Âmes sœurs", "Se débloque dès que tu as joué avec quelqu'un", "lg2 att")}${note()}<button type="button" class="go" data-ft="end">Génial !</button>`;
      anim($(".grand", el), [{ transform: "scale(.2) rotateY(540deg)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 900, easing: "cubic-bezier(.2,.9,.3,1)" }); });
  }); };
}

/* ── 28 mars : 20 œufs, 10 gros et 10 petits, écrans et places propres à chaque joueur ── */
  const HOSTS = { home: () => $("#panel-vote"), sess: () => $("#panel-session"), rec: () => $("#panel-stats"), stat: () => $("#panel-dashboard"), eff: () => $("#panel-joueurs"),
    vig: () => $('.main-tab[data-tab="vignettes"]')?.style.display === "none" ? $("#panel-vote") : $("#panel-vignettes"), fic: () => $("#pp-body"),
    menu: () => document.body.classList.contains("bn-on") ? $("#bmenu .bm-in") : $("#panel-vote") };
  const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const draw = me => { const r = rng(hash(me + "oeufs27")), L = Object.keys(HOSTS), X = ["home", "sess", "rec", "stat"], P = [...L, ...L, ...X].map((h, i) => ({ id: i, h, seed: Math.floor(r() * 4e9) })), sm = new Set(P.map(f => [r(), f.id]).sort((a, b) => a[0] - b[0]).slice(0, 10).map(x => x[1])); P.forEach(f => f.p = sm.has(f.id)); return P; };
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
  function eggs() {
    if (!S || S.step !== "hunt" || ov) return;
    if (who() !== S.me) return stop();
    S.pick.forEach(f => { if (S.found.has(f.id)) return; const host = HOSTS[f.h](); if (!host || !host.offsetHeight) return;
      let b = document.getElementById("ft-e" + f.id); if (b && host.contains(b) && b.offsetTop < host.scrollHeight) return; if (b) b.remove();
      let p = S.pos[f.id]; if (!p || p.y > host.scrollHeight - 40) { delete S.pos[f.id]; p = place(f, host); if (!p) return; S.pos[f.id] = p; }
      if (getComputedStyle(host).position === "static") host.style.position = "relative";
      b = mk("button", "ft-e" + (f.p ? " pt" : ""), img("1f95a")); b.type = "button"; b.id = "ft-e" + f.id; b.setAttribute("aria-label", "Œuf caché"); b.style.cssText = `left:${p.x * 100}%;top:${p.y}px;--a:${f.seed % 70 - 35}deg`;
      b.addEventListener("click", e => { e.stopPropagation(); e.preventDefault(); guard(() => grab(f, b)); }); host.appendChild(b); });
  }
  function grab(f, b) {
    if (!S || S.found.has(f.id)) return; S.found.add(f.id); keep(); pill(); b.classList.add("got"); setTimeout(() => b.remove(), 600);
    const n = S.found.size; _showToast(n < N ? `🥚 Et de ${n} ! Plus que ${N - n}` : "🥚 Le dernier !"); if (n >= N) later(panier, 1000);
  }
const keep = () => { if (S && !S.test) save("oeufs", { s: S.step, f: [...S.found] }); };
const rain = i => [8, 24, 41, 60, 77, 90].map((x, n) => `<img class="fl" src="${IMG}${i}.webp" alt="" data-noemo style="left:${x}%;animation-delay:${n * -.55}s">`).join(""), box = (h, l) => win(`<div class="ft-bx">${h}</div>`, l);
const oeufsGo = () => { S.found = S.found || new Set((load("oeufs") || {}).f || []); S.pick = draw(S.me); S.pos = {}; if (!S.test && S.found.size) return hunt();
  box(`${rain("1f514")}${img("1f95a", "big")}<h3>Les cloches sont passées !</h3><p>Elles ont caché <b>20 œufs</b> un peu partout dans l'appli, dont 10 tout petits. Trouve-les tous avant minuit.</p><button type="button" class="go" data-ft="hunt">Je les cherche</button>`, "Les œufs de Pâques"); };
function hunt() { close(); S.step = "hunt"; keep(); pill(); clearInterval(tick); tick = setInterval(() => guard(eggs), 600); later(eggs, 250); }
const toHome = () => { try { $("#pp-close")?.click(); } catch (e) {} };
function panier() { clear(); toHome(); S.found = new Set(S.pick.map(f => f.id)); win1();
  box(`${rain("1f95a")}<h3>20 œufs sur 20 !</h3>${hf("1f423", "Chasseur d'œufs", "A vidé le jardin à Pâques")}<div class="bo">${img("1f381")}<div><b>+1 booster</b><span>Il t'attend dans tes Vignettes.</span></div></div>${note()}<button type="button" class="go" data-ft="card">Voir ma carte</button>`, "20 œufs sur 20"); }
function tard(n) { clear(); S.step = "mid"; if (!S.test) save("oeufs", { s: "mid" }); box(`${img("1f430", "big")}<h3>Minuit a sonné</h3><p>Tu as trouvé ${pl(n, "œuf")} sur 20. Le lapin a mangé les autres. À l'année prochaine !</p><button type="button" class="go" data-ft="end">Fermer</button>`, "Minuit a sonné"); }

/* ── pastille en haut : compteur des œufs, ou retour à la fête fermée trop vite ── */
function pill() {
  let p = $("#ft-pill"); if (!S || ov && S.step !== "hunt" || !["hunt", "hid"].includes(S.step)) return p && p.remove();
  if (!p) { p = mk("div"); p.id = "ft-pill"; const h = $("body > header") || $("header"), y = h ? h.getBoundingClientRect().bottom : 0; if (y > 30 && y < 160) p.style.top = y - 16 + "px"; document.body.appendChild(p); p.addEventListener("click", e => { const b = e.target.closest("[data-ft]"); if (b) guard(() => ACT[b.dataset.ft]()); }); }
  p.innerHTML = S.step === "hunt" ? `<span class="l" role="status">${img("1f95a")}${String(S.found.size).padStart(2, "0")}/${N}</span>${S.test ? `<button type="button" class="x" data-ft="panier">Voir la fin</button><button type="button" class="x" data-ft="end" aria-label="Quitter le test">✕</button>` : ""}`
    : `<button type="button" class="l" data-ft="open">${img(PILL[S.id][0])}${PILL[S.id][1]}</button><button type="button" class="x" data-ft="bye" aria-label="Plus tard">✕</button>`;
}
const clear = () => { clearInterval(tick); document.querySelectorAll(".ft-e").forEach(e => e.remove()); $("#ft-pill")?.remove(); };
let seen = ""; // déjà proposée depuis l'ouverture de l'appli
const GO = { crepe: crepeGo, ames: amesGo, oeufs: oeufsGo };
const ACT = { hunt, panier, end: stop, bye: stop, open: () => { clear(); S.step = "on"; GO[S.id](); },
  hide: () => { if (S.test || S.step === "won") return stop(); close(); S.step = "hid"; pill(); },
  card: () => { const id = S.id, t = S.test; stop(); if (t) return _showToast("Mode test : rien n'a été enregistré."); later(() => window._ftReveal(id), 50); } };

/* ── récompenses : redemandées tant que ce n'est pas confirmé (connexion coupée), jamais données deux fois ── */
let busy = false;
async function pay() {
  if (busy || !who() || !_db) return; busy = true;
  try { for (const id of Object.keys(DATE)) { const me = who(), v = load(id); if (!v || v.s !== "won" || v.ok) continue;
    if (!(await window._ftSave(id, v.v))) continue;
    if (id === "oeufs") { const wk = "oeufs27-" + hash(me).toString(36), r = await _db.ref("hunt/" + wk).transaction(c => c ? undefined : { by: me, at: firebase.database.ServerValue.TIMESTAMP }), h = r.snapshot.val() || {}; if (h.by === me && !h.credited) await firebase.app().functions("europe-west1").httpsCallable("vgHunt")({ wk }); }
    if (who() === me) save(id, { ...v, ok: 1 }); } } catch (e) { console.warn("fetes:", e); } finally { busy = false; }
}

/* ── départ ── */
const free = () => !document.querySelector(".sz-ov, .ch-cf, .bgo-pop, .bgo-sheet, #push-compose, #pwa-guide, .wo") && document.visibilityState !== "hidden" && !document.documentElement.classList.contains("hm-boot") && !$("#panel-saisie.active, #panel-live.active");
let cssP = null; const css = () => cssP || (cssP = new Promise((ok, ko) => { const l = mk("link"); l.rel = "stylesheet"; l.href = "fetes.css?v=314"; l.onload = ok; l.onerror = () => { l.remove(); cssP = null; ko(new Error("style")); }; document.head.append(l); }));
async function begin(id, test) { await css(); const me = who(); if (!me || S || (!test && !free())) return; S = { me, id, test, step: "on" }; if (!test) seen = me + id; guard(GO[id]); }
let off = {}, egg = null, sub = "";
async function check() {
  const me = who(), d = today(), id = DAYS[d];
  if (S) { if (S.test) return; if (me !== S.me) return stop(); if (id !== S.id && !["won", "mid"].includes(S.step)) { if (S.step === "hunt") guard(() => tard(S.found.size)); else stop(); } return; }
  if (!me || !_db || !SESSIONS.length) return; pay();
  const e = load("oeufs"); if (d > DATE.oeufs && e && e.s === "hunt" && free()) { await css(); if (S || who() !== me) return; S = { me, id: "oeufs", step: "mid" }; return guard(() => tard((e.f || []).length)); }
  if (!id || seen === me + id) return;
  if (sub !== id) { sub = id; _db.ref(`config/${id}Off`).on("value", s => { off[id] = s.val() === true; if (off[id] && S && !S.test && S.id === id) stop(); }, () => { sub = ""; }); return; }
  if (off[id] !== false || (load(id) || {}).s === "won") return;
  if (!egg || egg.k !== me + id) { const o = await _db.ref(`eggs/${me}/${id}`).once("value"); egg = { k: me + id, y: o.exists() }; }
  if (!egg.y && !S && who() === me && free()) await begin(id, false);
}
let run = false; const go = async () => { if (run) return; run = true; try { await check(); } catch (e) { console.warn("fetes:", e); } run = false; };
setInterval(go, 3000); document.addEventListener("visibilitychange", go); go();
window._ftStart = id => { if (S) stop(); toHome(); begin(id, true).catch(() => _showToast("Impossible de charger le test : vérifie ta connexion.")); };
window._ftStop = stop;
})();
