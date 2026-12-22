/**
 * The family's photos, for Jigsaw and Memory Match: { id, name, dataUrl }. They're
 * kept on this device only (in the browser's own database) and never sent anywhere.
 */
const DB_NAME = 'jigsawPhotoDB', DB_VER = 1, STORE = 'photos';
function openDB() {
  return new Promise((res, rej) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = e => e.target.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = e => res(e.target.result);
    req.onerror = e => rej(e.target.error);
  });
}
async function idbOp(mode, fn) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = e => res(e.target.result);
    req.onerror = e => rej(e.target.error);
  });
}
export const getPhotos = ()  => idbOp('readonly',  s => s.getAll());
export const savePhoto = p   => idbOp('readwrite', s => s.put(p));
export const deletePhoto = id  => idbOp('readwrite', s => s.delete(id));

const MAX_PHOTO_PX = 1600;   // longest side kept; plenty for the board and much faster to cut

/** Read an image file and scale it down so its longest side is at most MAX_PHOTO_PX. */
export function shrinkPhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, MAX_PHOTO_PX / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * scale);
      cv.height = Math.round(img.height * scale);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      resolve(cv.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image')); };
    img.src = url;
  });
}

export const alertPhotoError = () =>
  window.alert("Sorry, that picture couldn't be opened. Please try a different photo.");
