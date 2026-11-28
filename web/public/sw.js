// Nirmala Water Supplier (NWS) Service Worker for Web Push Notifications & Background Delivery Updates
const CACHE_NAME = "nws-v1";

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "Nirmala Water Supplier Delivery Alert",
    message: "New update on your water delivery.",
    url: "/orders",
  };

  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload.message = event.data.text();
    }
  }

  const options = {
    body: payload.message || payload.body || "Tap to view update",
    icon: "/nws-mark.svg",
    badge: "/nws-mark.svg",
    vibrate: [100, 50, 100],
    data: {
      url: payload.url || "/orders",
      dateOfArrival: Date.now(),
    },
    actions: [
      { action: "explore", title: "View Details" },
      { action: "close", title: "Dismiss" },
    ],
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  if (event.action === "close") {
    return;
  }

  const destination = event.notification.data?.url || "/orders";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(destination) && "focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(destination);
      }
    })
  );
});
