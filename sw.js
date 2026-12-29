// Happy Monday : service worker, UNIQUEMENT pour les notifications push.
// Aucun cache : le site est toujours chargé depuis le réseau, donc toujours à jour.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : "" }; }
  // Pastille sur l'icône de l'appli (écran d'accueil) : le nombre exact est recalé à l'ouverture du site
  const badge = self.navigator && self.navigator.setAppBadge ? self.navigator.setAppBadge().catch(() => {}) : Promise.resolve();
  // la notification d'abord : la pastille ne doit jamais la retarder
  e.waitUntil(Promise.all([badge, self.registration.showNotification(d.title || "Happy Monday", {
    body: d.body || "",
    icon: "icons/icon-192.png",
    badge: "icons/badge-ecusson.png", // silhouette blanche sur fond transparent (barre d'état Android)
    tag: d.tag || undefined,
    // même étiquette (un salon du Vestiaire) : la notification est remplacée ; elle sonne de nouveau sauf si « quiet »
    renotify: !!d.tag && !d.quiet,
    data: { url: d.url || "./" },
  })]));
});

// Le navigateur a remplacé ou supprimé l'abonnement (expiration, réinitialisation) : on se réabonne
// tout de suite avec la même clé ; la page enregistre le nouvel abonnement à la prochaine ouverture.
self.addEventListener("pushsubscriptionchange", e => {
  const opts = (e.oldSubscription && e.oldSubscription.options) || null;
  if (!opts || !opts.applicationServerKey) return;
  e.waitUntil(self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: opts.applicationServerKey }).catch(() => {}));
});

// Toucher la notification : ouvre (ou ramène) le site sur le bon écran
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) {
      if (c.url.startsWith(self.registration.scope) && "focus" in c) {
        return c.focus().then(w => (w || c).navigate(url)).catch(() => self.clients.openWindow(url));
      }
    }
    return self.clients.openWindow(url);
  }));
});
