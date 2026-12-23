const CACHE = "barbante-v21";
const ARQUIVOS = ["./", "index.html", "estilo.css", "app.js", "config.js", "manifest.webmanifest", "icons/icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("barbante-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Rede primeiro (para atualizar fácil); sem internet, usa a cópia guardada
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((r) => {
      if (r.ok) { const copia = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copia))); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});

// Chega mesmo com o app fechado. O iPhone exige mostrar um aviso a cada push.
self.addEventListener("push", (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { corpo: e.data?.text() || "Você recebeu um carinho." };
  }
  const instante = Number(d.timestamp) || Date.now();
  const opcoes = {
    body: d.corpo || "Puxaram o barbante. 🧵",
    icon: "icons/icon-192.png",
    badge: "icons/icon-192.png",
    tag: d.tag || "barbante-" + instante,
    renotify: true,
    timestamp: instante,
    vibrate: [180, 80, 180],
    requireInteraction: true,
    data: { url: d.url || "./", tipo: d.tipo || "toque" },
  };
  e.waitUntil((async () => {
    // O iOS exige uma notificação visível para cada push recebido.
    await self.registration.showNotification(d.titulo || "Barbante 💗", opcoes);
    const clientes = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    clientes.forEach((cliente) => cliente.postMessage({ tipo: "barbante-atualizar" }));
  })());
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const destino = new URL(e.notification.data?.url || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clientes) => {
    for (const cliente of clientes) {
      if ("focus" in cliente) {
        await cliente.focus();
        if ("navigate" in cliente) await cliente.navigate(destino);
        return;
      }
    }
    await self.clients.openWindow(destino);
  }));
});
