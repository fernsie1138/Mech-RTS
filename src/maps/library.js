// Maps saved on this device (the editor's "Save to game"), so they can be picked under New Game. Kept in IndexedDB
// (database 'mechrts-maps': maps can be bigger than localStorage likes). Each entry: { id, name, savedAt, json }
// where json is the map file (maps/format.js serializeMap). Saving a map with the same name replaces it.
const DB = 'mechrts-maps', STORE = 'maps';

function open() {
  return new Promise((res, rej) => {
    const q = indexedDB.open(DB, 1);
    q.onupgradeneeded = () => q.result.createObjectStore(STORE, { keyPath: 'id' });
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
async function tx(mode, fn) {
  const d = await open();
  try {
    return await new Promise((res, rej) => {
      const t = d.transaction(STORE, mode), r = fn(t.objectStore(STORE));
      t.oncomplete = () => res(r?.result);
      t.onerror = () => rej(t.error);
    });
  } finally { d.close(); }
}

// An id from a map name: letters, digits and dashes.
export const libraryId = name => (name || 'map').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'map';

// Save a serialized map under its name. Returns { id, replaced }.
export async function saveToLibrary(json, name = json.name) {
  const id = libraryId(name), had = await tx('readonly', s => s.get(id));
  await tx('readwrite', s => s.put({ id, name, savedAt: new Date().toISOString(), json }));
  return { id, replaced: !!had };
}
// [{ id, name, savedAt }], newest first (without the map data).
export async function listLibrary() {
  const all = (await tx('readonly', s => s.getAll())) || [];
  return all.map(({ id, name, savedAt }) => ({ id, name, savedAt })).sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
}
export async function loadFromLibrary(id) {
  const e = await tx('readonly', s => s.get(id));
  if (!e) throw new Error(`No map "${id}" is saved on this device.`);
  return e.json;
}
export function deleteFromLibrary(id) { return tx('readwrite', s => s.delete(id)); }
