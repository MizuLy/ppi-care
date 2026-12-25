import { API } from "../utils/api";

async function getJson(path) {
  const res = await fetch(`${API}${path}`);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

let carModelsRequest;
export function fetchCarModels() {
  carModelsRequest ||= getJson("/api/autodoctor/car-models").catch((error) => {
    carModelsRequest = null;
    throw error;
  });
  return carModelsRequest;
}

// photo is an optional File; pos is an optional [lat, lng]; car is the name the user picked, if any
export async function diagnoseRepair({ text, photo, pos, car }) {
  const form = new FormData();
  if (text) form.append("text", text);
  if (photo) form.append("photo", photo);
  if (car) form.append("car", car);
  if (pos) {
    form.append("lat", pos[0]);
    form.append("lng", pos[1]);
  }
  const res = await fetch(`${API}/api/autodoctor/diagnose`, { method: "POST", body: form });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

async function prepareChatPhoto(photo) {
  const startedAt = performance.now();
  try {
    const bitmap = await createImageBitmap(photo);
    const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && photo.size <= 700 * 1024) {
      bitmap.close();
      return photo;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare photo");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob) throw new Error("Could not compress photo");
    console.info(`[autodoctor] image prep/resize ${Math.round(performance.now() - startedAt)}ms ${Math.round(photo.size / 1024)}KB→${Math.round(blob.size / 1024)}KB`);
    return new File([blob], `${photo.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg", lastModified: photo.lastModified });
  } catch (error) {
    console.warn(`[autodoctor] image prep skipped: ${error.message}`);
    return photo;
  }
}

export async function chatRepair({ message, photos = [], history = [], pos, car, onProgress }) {
  const form = new FormData();
  if (message) form.append("message", message);
  if (car) form.append("car", car);
  form.append("history", JSON.stringify(history));
  const imagePrepStartedAt = performance.now();
  const preparedPhotos = await Promise.all(photos.map(prepareChatPhoto));
  const imagePrepMs = Math.round(performance.now() - imagePrepStartedAt);
  form.append("imagePrepMs", String(imagePrepMs));
  preparedPhotos.forEach((photo) => form.append("photos", photo));
  if (pos) {
    form.append("lat", pos[0]);
    form.append("lng", pos[1]);
  }
  const res = await fetch(`${API}/api/autodoctor/chat`, { method: "POST", body: form });
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result;
  while (true) {
    const { value, done } = await reader.read();
    buffer = (buffer + decoder.decode(value || new Uint8Array(), { stream: !done })).replace(/\r\n/g, "\n");
    const events = buffer.split("\n\n");
    buffer = events.pop() || "";
    for (const event of events) {
      const type = event.match(/^event: (.+)$/m)?.[1];
      const data = event.match(/^data: (.+)$/m)?.[1];
      if (!type || !data) continue;
      const payload = JSON.parse(data);
      if (type === "progress") onProgress?.(payload.phase);
      if (type === "error") throw new Error(payload.error || "AutoDoctor could not answer right now.");
      if (type === "result") result = payload;
    }
    if (done) break;
  }
  if (!result) throw new Error("AutoDoctor could not finish the answer. Please try again.");
  return result;
}

// year is the first year of the chosen range, e.g. "2013" for "2013-2015"
export const fetchCarValue = (model, year, condition) =>
  getJson(
    `/api/autodoctor/car-value?model=${encodeURIComponent(model)}&year=${encodeURIComponent(year)}&condition=${encodeURIComponent(condition)}`,
  );

export const fetchRepairs = (model) => getJson(`/api/autodoctor/repairs?model=${encodeURIComponent(model)}`);

// the tap-through check: a table price with no AI; pos is an optional [lat, lng]
export function quickCheck(model, repair, pos) {
  const qs = new URLSearchParams({ model, repair });
  if (pos) {
    qs.set("lat", pos[0]);
    qs.set("lng", pos[1]);
  }
  return getJson(`/api/autodoctor/quick-check?${qs}`);
}
