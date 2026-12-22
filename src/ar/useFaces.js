import { coverScale } from './playerMask.js';
import { isTouchDevice } from './phoneAddress.js';
import { useEffect, useState } from 'react';

function distance(a, b, now) {
  if (a.descriptor && b.descriptor) {
    const sum = a.descriptor.reduce((s, value, i) => s + (value - b.descriptor[i]) ** 2, 0);
    return Math.sqrt(sum) / 0.52;
  }
  const [x, y, w, h] = a.box;
  const [u, v, p, q] = b.box;
  const dt = Math.min(400, now - b.seen);
  return Math.hypot(x + w / 2 - u - p / 2 - b.vx * dt, y + h / 2 - v - q / 2 - b.vy * dt) / Math.max(w * 0.65, p * 0.65, 0.075);
}

// Match each track at most once. Keep an unseen identity briefly for re-entry, but remove its light immediately.
export function faceTracker() {
  let tracks = [];
  let next = 0;
  return (faces, now, detail = false) => {
    tracks = tracks.filter((t) => now - t.seen < 5000);
    const unused = new Set(tracks);
    // Match the closest pairs first so a new face at the edge cannot claim an established track.
    const nearest = (face) => Math.min(Infinity, ...tracks.map((t) => distance(face, t, now)));
    const ordered = faces.map((face) => ({ face, d: nearest(face) })).sort((a, b) => a.d - b.d);
    for (const { face } of ordered) {
      let match;
      let best = 1;
      for (const t of unused) {
        if (now - t.seen > (t.distant ? 1600 : 600) && !(face.descriptor && t.descriptor)) continue;
        const d = distance(face, t, now);
        if (d < best) { best = d; match = t; }
      }
      if (!match) {
        if (face.score < (detail && face.small ? 0.42 : 0.5)) continue;
        match = { faceId: next++ };
        tracks.push(match);
      }
      unused.delete(match);
      const alpha = now - match.seen < 450 ? Math.min(0.86, 0.42 + best) : 1;
      // Estimate direction from raw centres so smoothing doesn't make crossing faces turn back.
      const cx = face.box[0] + face.box[2] / 2;
      const cy = face.box[1] + face.box[3] / 2;
      const dt = now - match.seen;
      const speed = (delta) => dt > 0 && dt < 500 ? Math.max(-0.0008, Math.min(0.0008, delta / dt)) : 0;
      match.vx = speed(cx - match.cx);
      match.vy = speed(cy - match.cy);
      match.cx = cx;
      match.cy = cy;
      match.box = face.box.map((v, i) => alpha < 1 ? v * alpha + match.box[i] * (1 - alpha) : v);
      match.seen = now;
      match.distant = Boolean(face.small);
      if (face.descriptor) match.descriptor = face.descriptor;
    }
    // A low-resolution miss cannot rule out a distant face. The next detail scan can.
    return tracks.filter((t) => !unused.has(t) || (!detail && t.distant && now - t.seen < 1500)).map(({ box, faceId }) => ({ box, faceId }));
  };
}

export function useFaces(videoRef, enabled, facing) {
  const [faces, setFaces] = useState([]);
  useEffect(() => {
    setFaces([]);
    if (!enabled) return;
    const canvas = document.createElement('canvas');
    const track = faceTracker();
    if (typeof Worker === 'undefined') return;
    let worker;
    try {
      worker = new Worker(new URL('./faceModel.js', import.meta.url), { type: 'module' });
    } catch {
      return; // Keep the person detector available when module workers are blocked.
    }
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const phone = isTouchDevice();
    let crop = [1, 1];
    let lastFrame = -1;
    let started = 0;
    let timer;
    let lastDetail = -Infinity;
    let detail = false;
    let detailInterval = 900;
    let lastMatch = -Infinity;
    let previousCount = 0;
    let closePair = false;
    let recognize = false;
    function capture() {
      const video = videoRef.current;
      if (!context || !video?.videoWidth || video.readyState < 2 || document.hidden) {
        timer = setTimeout(capture, 300);
        return;
      }
      if (video.currentTime === lastFrame) {
        timer = setTimeout(capture, 65);
        return;
      }
      lastFrame = video.currentTime;
      started = performance.now();
      // Spend the detector's resolution only on the visible part of an object-fit: cover preview.
      const { videoWidth, videoHeight } = video;
      crop = coverScale({ width: videoWidth, height: videoHeight }, { width: innerWidth, height: innerHeight });
      const sourceWidth = videoWidth * crop[0];
      const sourceHeight = videoHeight * crop[1];
      const side = Math.max(sourceWidth, sourceHeight);
      detail = side >= 400 && started - lastDetail >= detailInterval;
      if (detail) lastDetail = started;
      const scale = Math.min(1, (detail ? 640 : phone ? 320 : 384) / side);
      const width = Math.round(sourceWidth * scale);
      const height = Math.round(sourceHeight * scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      context.drawImage(video, (videoWidth - sourceWidth) / 2, (videoHeight - sourceHeight) / 2,
        sourceWidth, sourceHeight, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height);
      recognize = !detail && previousCount > 0 && started - lastMatch >= (closePair ? 900 : phone ? 6000 : 4000);
      worker.postMessage({ pixels, recognize, detail }, [pixels.data.buffer]);
    }
    function stop() {
      clearTimeout(timer);
      worker.terminate();
    }
    function fallback(error) {
      console.warn('Face tracking unavailable', error);
      stop();
      setFaces([]);
    }
    worker.onerror = (event) => fallback(event.message);
    worker.onmessage = ({ data }) => {
      if (data.error) return fallback(data.error);
      if (data.ready) return capture();
      const now = performance.now();
      if (recognize) lastMatch = now;
      else if (data.faces.length > previousCount) lastMatch = -Infinity;
      previousCount = data.faces.length;
      // Ask for a fresh identity check near a crossing, without running recognition on every frame.
      closePair = previousCount <= 6 && data.faces.some(({ box: [x, y, w, h] }, i) =>
        data.faces.some(({ box: [a, b, c, d] }, j) => j > i &&
          Math.abs(x + w / 2 - a - c / 2) < 1.5 * (w + c) && Math.abs(y - b) < Math.max(h, d)));
      // Match in original video coordinates, like the person detector, before mirroring.
      const [sx, sy] = crop;
      const mapped = data.faces.map(({ box: [x, y, w, h], ...face }) => ({
        ...face, small: Math.max(w * canvas.width, h * canvas.height) < 0.13 * Math.max(canvas.width, canvas.height),
        box: [(1 - sx) / 2 + x * sx, (1 - sy) / 2 + y * sy, w * sx, h * sy],
      }));
      const visible = track(mapped, now, detail);
      setFaces((old) => old.length || visible.length ? visible : old);
      // Only one frame in flight. Never build a backlog on slower phones.
      const elapsed = now - started;
      if (detail) {
        const small = mapped.some((face) => face.small);
        detailInterval = Math.max(small ? 450 : 950, elapsed * (phone ? 4 : 3));
      }
      const delay = Math.max(45, (phone ? 140 : 115) - elapsed, Math.min(180, elapsed * 0.6));
      timer = setTimeout(capture, previousCount ? delay : 220);
    };
    return stop;
  }, [videoRef, enabled, facing]);
  return faces;
}
