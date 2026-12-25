const { listModels, carValue, hasModel } = require("./autodoctor.service");
const { diagnose, chat } = require("./repair.service");
const { nearestGarages } = require("./garage.service");
const { listRepairs, quickCheck } = require("./repair-catalog.service");
const { randomUUID } = require("crypto");

const PHNOM_PENH = { lat: 11.5564, lng: 104.9282 };

// the user's position when it is a real pair of numbers, otherwise central Phnom Penh
const parseWhere = (src = {}) => {
  const lat = Number(src.lat);
  const lng = Number(src.lng);
  return src.lat && src.lng && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : PHNOM_PENH;
};

const carModelsHandler = async (req, res) => {
  res.json(await listModels());
};

const carValueHandler = async (req, res) => {
  const { model, condition = "normal" } = req.query;
  const year = Number(req.query.year);
  if (!model || !req.query.year || !Number.isInteger(year)) {
    return res.status(400).json({ error: "model and a whole-number year are required" });
  }
  if (condition !== "clean" && condition !== "normal") {
    return res.status(400).json({ error: "condition must be clean or normal" });
  }
  const result = await carValue(model, year, condition);
  if (!result) {
    const error = (await hasModel(model))
      ? `No benchmark for ${model} in ${year}`
      : `No benchmark for ${model} yet`;
    return res.status(404).json({ error });
  }
  res.json(result);
};

const diagnoseHandler = async (req, res) => {
  const text = String(req.body?.text || "").trim().slice(0, 300);
  const file = req.file;
  if (!text && !file) {
    return res.status(400).json({ error: "Send a photo or a short description" });
  }
  const car = String(req.body?.car || "").trim().slice(0, 60);
  const where = parseWhere(req.body);

  let result;
  try {
    result = await diagnose({
      text,
      car,
      requestId: randomUUID(),
      image: file && { buffer: file.buffer, mimeType: file.mimetype },
    });
  } catch (e) {
    if (e.message !== "bad-model-output") console.error("diagnose failed:", e.message);
    return res.status(502).json({ error: "Could not get an answer right now. Please try again." });
  }
  if (result.notCar) {
    return res.status(422).json({ error: "That does not look like a car problem. Try another photo or description." });
  }
  if (result.writeOff) return res.json({ writeOff: true, diagnosis: result.diagnosis });
  if (result.notPriced) {
    return res.status(422).json({ error: "We could not find a repair to price. Describe the problem, for example: rear bumper scratch." });
  }
  res.json({ ...result, garages: await nearestGarages(where.lat, where.lng, result.diagnosis.isEv) });
};

const chatHandler = async (req, res) => {
  const requestId = randomUUID();
  const parseStartedAt = performance.now();
  const message = String(req.body?.message || "").trim().slice(0, 1000);
  const car = String(req.body?.car || "").trim().slice(0, 80);
  let history = [];
  try {
    history = req.body?.history ? JSON.parse(req.body.history) : [];
  } catch {
    return res.status(400).json({ error: "history must be valid JSON" });
  }
  if (!Array.isArray(history)) return res.status(400).json({ error: "history must be an array" });
  history = history
    .filter((item) => item && (item.role === "user" || item.role === "assistant"))
    .slice(-12)
    .map((item) => ({ role: item.role, text: String(item.text || "").slice(0, 1000) }));
  const images = Array.isArray(req.files) ? req.files : [];
  if (!message && !images.length && !history.length) {
    return res.status(400).json({ error: "Send a photo or message first" });
  }
  const imagePrepMs = Math.max(0, Number(req.body?.imagePrepMs) || 0);
  console.info(`[chat ${requestId}] request parse=${Math.round(performance.now() - parseStartedAt)}ms upload=${req.chatUploadMs || 0}ms image prep/resize=${imagePrepMs}ms`);

  res.status(200);
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  res.flushHeaders?.();
  const sendEvent = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  let result;
  try {
    result = await chat({
      message,
      history,
      car,
      requestId,
      onProgress: (phase) => sendEvent("progress", { phase }),
      images: images.map((file) => ({ buffer: file.buffer, mimeType: file.mimetype })),
    });
  } catch (e) {
    if (e.message !== "bad-model-output") console.error("chat failed:", e.message);
    sendEvent("error", { error: "AutoDoctor could not answer right now. Please try again." });
    return res.end();
  }
  if (!result.outOfScope && !result.priceUnavailable) {
    const dbStartedAt = performance.now();
    const where = parseWhere(req.body);
    try {
      result = { ...result, garages: await nearestGarages(where.lat, where.lng, result.diagnosis.isEv) };
    } catch (e) {
      console.error(`[chat ${requestId}] garage lookup failed: ${e.message}`);
      result = { ...result, garages: [] };
    }
    console.info(`[chat ${requestId}] db garages=${Math.round(performance.now() - dbStartedAt)}ms`);
  }
  const serializeStartedAt = performance.now();
  const payload = JSON.stringify(result);
  console.info(`[chat ${requestId}] response serialization=${Math.round(performance.now() - serializeStartedAt)}ms bytes=${Buffer.byteLength(payload)}`);
  res.write(`event: result\ndata: ${payload}\n\n`);
  res.end();
};

const repairsHandler = async (req, res) => {
  if (!req.query.model) return res.status(400).json({ error: "model is required" });
  const repairs = await listRepairs(String(req.query.model));
  if (!repairs) return res.status(404).json({ error: `No benchmark for ${req.query.model} yet` });
  res.json(repairs);
};

const quickCheckHandler = async (req, res) => {
  const { model, repair } = req.query;
  if (!model || !repair) return res.status(400).json({ error: "model and repair are required" });
  const result = await quickCheck(String(model), String(repair), parseWhere(req.query));
  if (!result) return res.status(404).json({ error: "That repair is not listed for this car" });
  res.json(result);
};

module.exports = { carModelsHandler, carValueHandler, diagnoseHandler, chatHandler, repairsHandler, quickCheckHandler };
