export async function waitForPrecache(page, paths) {
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 60_000 });
  await page.waitForFunction(async assets => {
    const cached = new Set();
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) {
        cached.add(new URL(request.url).pathname);
      }
    }
    return assets.every(asset => cached.has(asset));
  }, paths, { timeout: 60_000 });
}
