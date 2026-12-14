// Passes one photo between Focal and Shutterpath. Both are served from the same web address, so the file
// goes through this browser's own storage and is never uploaded. It is read once, then deleted.
const DB = 'deva-bridge', STORE = 'handoff', LIFE = 10 * 60 * 1000;
const open = () => new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function tx(mode, work) {
  const db = await open();
  try {
    return await new Promise((ok, no) => { const t = db.transaction(STORE, mode), out = work(t.objectStore(STORE)); t.oncomplete = () => ok(out?.result); t.onerror = t.onabort = () => no(t.error); });
  } finally { db.close(); }
}
/** Leave a photo for the other app. `to` is 'focal' or 'shutterpath'. */
export async function send(to, blob, name = 'photo.jpg') {
  const data = await blob.arrayBuffer(); // plain bytes: older Safari cannot always keep a File here
  await tx('readwrite', (s) => s.put({ data, type: blob.type, name, at: Date.now() }, to));
}
/** The photo waiting for `me`, as a File, or null. Taking it removes it. */
export async function take(me) {
  try {
    let found;
    await tx('readwrite', (s) => { const r = s.get(me); r.onsuccess = () => { found = r.result; s.delete(me); }; });
    return found && Date.now() - found.at < LIFE ? new File([found.data], found.name, { type: found.type }) : null;
  } catch { return null; }
}
