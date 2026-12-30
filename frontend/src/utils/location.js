// Sends the driver's position to ERPNext while they are logged in and the app is open.
// Browsers stop giving an app its location once the screen locks or another app is in front.

const QUEUE_KEY = 'van-location-queue';
const MAX_QUEUE = 2000; // positions kept while offline
const BATCH = 200;
const MIN_MOVE = 25; // metres
const HEARTBEAT = 2 * 60 * 1000; // a parked van is still reported this often

let send = null; // null = not tracking
let timer = null;
let queue = [];
let last = null; // newest position
let lastQueued = null;
let failing = false; // the newest attempt gave no position
let reading = null; // attempt in progress
let flushing = null;

const owner = () => localStorage.getItem('api_key');

const saveQueue = () => {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify({ owner: owner(), points: queue }));
  } catch {
    // Storage is full or blocked: positions are then only kept while the app is open
  }
};

const loadQueue = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(QUEUE_KEY));
    // Never send one driver's positions as another driver
    return saved?.owner === owner() && Array.isArray(saved.points) ? saved.points : [];
  } catch {
    return [];
  }
};

const metresBetween = (a, b) => {
  const rad = Math.PI / 180;
  const x = (b.longitude - a.longitude) * rad * Math.cos(((a.latitude + b.latitude) / 2) * rad);
  const y = (b.latitude - a.latitude) * rad;
  return Math.sqrt(x * x + y * y) * 6371000;
};

/** 'granted', 'denied', 'prompt' (not asked yet, or the browser cannot tell) or 'unavailable' */
export const getLocationPermission = async () => {
  if (!navigator.geolocation || !window.isSecureContext) return 'unavailable';
  try {
    return (await navigator.permissions.query({ name: 'geolocation' })).state;
  } catch {
    return 'prompt';
  }
};

/** One position, or an error code. Never rejects, and always answers within the timeout. */
export const readPosition = (timeout = 20000, maximumAge = 10000) =>
  new Promise((resolve) => {
    // Some phones never answer at all, so do not rely on the browser's own timeout
    const guard = setTimeout(() => resolve({ error: 3 }), timeout + 1000);
    const finish = (result) => {
      clearTimeout(guard);
      resolve(result);
    };
    try {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) =>
          finish({
            position: {
              time: Date.now(),
              latitude: coords.latitude,
              longitude: coords.longitude,
              accuracy: coords.accuracy,
            },
          }),
        (error) => finish({ error: error.code }),
        { enableHighAccuracy: true, timeout, maximumAge }
      );
    } catch {
      finish({ error: 2 });
    }
  });

const flush = () => {
  if (flushing || !send || !queue.length || !navigator.onLine) return flushing || Promise.resolve();
  flushing = (async () => {
    try {
      while (send && queue.length) {
        const batch = queue.slice(0, BATCH);
        const now = Date.now();
        const result = await send(
          batch.map(({ time, ...point }) => ({
            ...point,
            id: time,
            age: Math.max(0, Math.round((now - time) / 1000)),
          }))
        );
        if (!result.tracking) {
          stopTracking(); // switched off in ERPNext
          return;
        }
        queue = queue.slice(batch.length);
        saveQueue();
      }
    } catch {
      // Offline or server error: the positions stay queued for the next attempt
    } finally {
      flushing = null;
    }
  })();
  return flushing;
};

const track = () => {
  if (!send || reading || document.hidden) return;
  if (!owner()) {
    stopTracking(); // logged out
    return;
  }
  reading = readPosition().then(({ position }) => {
    reading = null;
    if (!send) return;
    failing = !position;
    if (position) {
      last = position;
      const moved = lastQueued && metresBetween(lastQueued, position);
      if (
        !lastQueued ||
        moved >= Math.max(MIN_MOVE, position.accuracy / 2) ||
        position.time - lastQueued.time >= HEARTBEAT
      ) {
        lastQueued = position;
        queue = [...queue, position].slice(-MAX_QUEUE);
        saveQueue();
      }
    }
    flush();
  });
};

export const startTracking = (sendPoints, intervalSeconds) => {
  if (send) return;
  send = sendPoints;
  queue = loadQueue();
  timer = setInterval(track, intervalSeconds * 1000);
  document.addEventListener('visibilitychange', track);
  window.addEventListener('online', flush);
  track();
};

export const stopTracking = () => {
  clearInterval(timer);
  document.removeEventListener('visibilitychange', track);
  window.removeEventListener('online', flush);
  send = null;
  timer = null;
  queue = [];
  last = null;
  lastQueued = null;
  failing = false;
  localStorage.removeItem(QUEUE_KEY);
};

/** Before logging out: send what is left, but do not keep the driver waiting. */
export const finishTracking = async () => {
  if (send) await Promise.race([flush(), new Promise((resolve) => setTimeout(resolve, 3000))]);
  stopTracking();
};

/**
 * Where an invoice is being made, or null. Never fails and waits at most a few seconds, because
 * an invoice must be saved with or without a location.
 */
export const getInvoiceLocation = async () => {
  try {
    if (!send) return null;
    const age = last ? Date.now() - last.time : Infinity;
    if (age > 60 * 1000 && !failing) {
      const { position } = await readPosition(3000, 60000);
      if (position) last = position;
      else failing = true; // the next invoice does not wait; tracking keeps trying
    }
    if (!last || Date.now() - last.time > 5 * 60 * 1000) return null;
    const { latitude, longitude, accuracy } = last;
    return { latitude, longitude, accuracy };
  } catch {
    return null;
  }
};
