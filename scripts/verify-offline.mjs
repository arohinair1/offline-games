import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium } from "playwright";
import { preview } from "vite";

const exec = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const artifacts = "/opt/cursor/artifacts";
const port = 4173;
const base = `http://127.0.0.1:${port}`;

await exec("npm", ["run", "build"], { cwd: root });
await mkdir(artifacts, { recursive: true });

const server = await preview({
  preview: { host: "127.0.0.1", port, strictPort: true },
});
const browser = await chromium.launch();

try {
  await shotHome("desktop", { width: 1280, height: 800 }, "home_desktop.png");
  await playOfflineOnPhone();
  console.log("OFFLINE_OK");
} finally {
  await browser.close();
  await server.close();
}

async function shotHome(label, viewport, filename) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  try {
    await installAndGoOffline(context, page);
    await page.evaluate(() => document.fonts.ready);
    await dismissReadyToast(page);
    await page.screenshot({ path: resolve(artifacts, filename), fullPage: true });
    console.log(`screenshot ${label} -> ${filename}`);
  } finally {
    await context.close();
  }
}

async function playOfflineOnPhone() {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    recordVideo: { dir: "/tmp/aloft-video", size: { width: 390, height: 844 } },
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__aloftReadStore = (store) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open("aloft");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction(store);
          const all = tx.objectStore(store).getAll();
          all.onerror = () => reject(all.error);
          all.onsuccess = () => resolve(all.result);
        };
      });
  });
  let video;
  try {
    await installAndGoOffline(context, page);
    await page.evaluate(() => document.fonts.ready);
    await dismissReadyToast(page);
    await page.screenshot({
      path: resolve(artifacts, "home_mobile.png"),
      fullPage: true,
    });

    const manifest = await page.evaluate(async () => {
      const link = document.querySelector('link[rel="manifest"]');
      if (!link) return null;
      const response = await fetch(link.href);
      return response.json();
    });
    if (!manifest || manifest.name !== "Aloft" || manifest.display !== "standalone") {
      throw new Error(`Unexpected manifest: ${JSON.stringify(manifest)}`);
    }

    await page.goto(`${base}/play/parity`, { waitUntil: "load" });
    await page.getByRole("heading", { name: "Parity" }).waitFor();
    const shown = Number((await page.getByTestId("parity-number").textContent())?.trim());
    if (!Number.isInteger(shown)) throw new Error(`No parity number: ${shown}`);
    await page.getByRole("button", { name: shown % 2 === 0 ? "Even" : "Odd" }).click();
    await page.waitForFunction(async () => {
      const rows = await window.__aloftReadStore("moves");
      return rows.length > 0;
    });
    const { moves, sessions } = await page.evaluate(async () => {
      const [moveRows, sessionRows] = await Promise.all([
        window.__aloftReadStore("moves"),
        window.__aloftReadStore("sessions"),
      ]);
      return { moves: moveRows, sessions: sessionRows };
    });
    if (moves.length < 1) throw new Error("Parity did not log a move while offline");
    const move = moves[0];
    if (move.gameId !== "parity" || move.correct !== true) {
      throw new Error(`Unexpected move: ${JSON.stringify(move)}`);
    }
    if (typeof move.durationMs !== "number" || move.durationMs < 0) {
      throw new Error(`Move is missing a duration: ${JSON.stringify(move)}`);
    }
    if (!sessions.some((session) => session.id === move.sessionId && session.gameId === "parity")) {
      throw new Error("Move is not tied to a parity session");
    }

    await page.getByRole("button", { name: "Home" }).click();
    await page.getByRole("heading", { name: "Aloft" }).waitFor();
    await page.getByText("1 move saved on this device.").waitFor();
    await page.waitForTimeout(700);
    console.log("offline parity move", JSON.stringify(move));
  } finally {
    video = page.video();
    await context.close();
  }
  if (video) {
    const saved = await video.path();
    const target = resolve(artifacts, "offline_play.webm");
    const { copyFile } = await import("node:fs/promises");
    await copyFile(saved, target);
    console.log(`video -> ${target}`);
  }
}

async function installAndGoOffline(context, page) {
  await page.goto(`${base}/`, { waitUntil: "load" });
  await page.waitForFunction(async () => {
    if (!navigator.serviceWorker) return false;
    await navigator.serviceWorker.ready;
    return true;
  });
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const precache = await page.evaluate(async () => {
    const keys = await caches.keys();
    const urls = [];
    for (const key of keys) {
      const cache = await caches.open(key);
      for (const request of await cache.keys()) urls.push(new URL(request.url).pathname);
    }
    return { keys, urls };
  });
  const hasApp = precache.urls.some((url) => url.endsWith(".js") || url.includes("/assets/"));
  const hasShell = precache.urls.some((url) => url.endsWith("index.html") || url === "/");
  if (!hasApp || !hasShell) {
    throw new Error(`Precache is incomplete: ${JSON.stringify(precache.urls)}`);
  }
  console.log(`precache ${precache.urls.length} urls in ${precache.keys.length} cache(s)`);
  await context.setOffline(true);
  await page.reload({ waitUntil: "load" });
  await page.getByRole("heading", { name: "Aloft" }).waitFor();
}

async function dismissReadyToast(page) {
  const ok = page.getByRole("button", { name: "OK" });
  if (await ok.isVisible().catch(() => false)) await ok.click();
}
