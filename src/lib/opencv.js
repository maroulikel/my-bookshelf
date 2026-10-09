// OpenCV.js (≈11 MB) is only fetched when the straighten & crop screen opens, so the rest of
// the app stays fast. Pinned exactly in package.json (@techstark/opencv-js 4.12.0-release.1)
// and served from our own site as a separate file (not bundled into the app's JavaScript).
import opencvUrl from '@techstark/opencv-js/dist/opencv.js?url';

let loading = null;

// Careful: the object OpenCV exposes can have a `then` method that resolves to *itself*, so
// `await window.cv` would loop forever and freeze the page. Never await it directly: wait for
// the runtime's ready signal (or a real Promise), then strip `then` before handing it out.
function whenReady(cv) {
  return new Promise((resolve, reject) => {
    const done = (mod) => {
      const ready = mod?.Mat ? mod : cv;
      if (ready && 'then' in ready) { try { delete ready.then; } catch { ready.then = undefined; } }
      resolve(ready);
    };
    if (cv?.Mat) { done(cv); return; }
    if (cv instanceof Promise) { cv.then(done, reject); return; }
    if (cv && typeof cv === 'object') {
      const previous = cv.onRuntimeInitialized;
      cv.onRuntimeInitialized = () => { previous?.(); done(cv); };
      return;
    }
    reject(new Error('OpenCV did not load'));
  });
}

export function loadOpenCV() {
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { loading = null; reject(new Error('Loading the image tools timed out.')); }, 60000);
    const fail = (e) => { clearTimeout(timeout); loading = null; reject(e); };
    const script = document.createElement('script');
    script.src = opencvUrl;
    script.async = true;
    script.onerror = () => fail(new Error('Could not load the image tools.'));
    script.onload = () => {
      whenReady(window.cv).then((cv) => { clearTimeout(timeout); resolve(cv); }, fail);
    };
    document.head.appendChild(script);
  });
  return loading;
}
