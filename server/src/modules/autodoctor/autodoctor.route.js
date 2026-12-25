const express = require("express");
const multer = require("multer");
const { rateLimit } = require("express-rate-limit");
const {
  carModelsHandler,
  carValueHandler,
  diagnoseHandler,
  chatHandler,
  repairsHandler,
  quickCheckHandler,
} = require("./autodoctor.controller");

const router = express.Router();

// The diagnose endpoint calls a paid AI model, so it is capped: per visitor per minute and per day,
// and for everyone together per day (the most it can cost). Change the numbers in .env, then restart.
// Counts live in memory, so a restart or redeploy starts them again.
const fromEnv = (name, fallback) => {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};
const DAY_MS = 24 * 60 * 60 * 1000;
const limit = (windowMs, max, error, extra) =>
  rateLimit({
    windowMs,
    limit: max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error },
    ...extra,
  });

const aiLimits = [
  limit(60 * 1000, fromEnv("AI_LIMIT_PER_MINUTE", 5), "Too many requests. Please wait a minute."),
  limit(
    DAY_MS,
    fromEnv("AI_LIMIT_PER_DAY", 30),
    "You have used today's photo and text checks. Pick a problem from the list, or try again tomorrow.",
  ),
  limit(
    DAY_MS,
    fromEnv("AI_LIMIT_DAILY_TOTAL", 300),
    "Photo and text checks are full for today. Pick a problem from the list instead.",
    {
      keyGenerator: () => "everyone",
    },
  ),
];
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype)),
}).single("photo");

const uploadPhotos = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 3 },
  fileFilter: (req, file, cb) => cb(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype)),
}).array("photos", 3);

const uploadPhoto = (req, res, next) =>
  upload(req, res, (err) => {
    if (!err) return next();
    const tooBig = err.code === "LIMIT_FILE_SIZE";
    res
      .status(400)
      .json({ error: tooBig ? "Photo must be under 5 MB" : "Could not read the photo" });
  });

const uploadChatPhotos = (req, res, next) => {
  const startedAt = performance.now();
  uploadPhotos(req, res, (err) => {
    req.chatUploadMs = Math.round(performance.now() - startedAt);
    if (!err) return next();
    const tooBig = err.code === "LIMIT_FILE_SIZE";
    const tooMany = err.code === "LIMIT_UNEXPECTED_FILE";
    res.status(400).json({
      error: tooBig ? "Each photo must be under 5 MB" : tooMany ? "Send up to 3 photos at a time" : "Could not read the photos",
    });
  });
};

router.get("/car-models", carModelsHandler);
router.get("/car-value", carValueHandler);
router.get("/repairs", repairsHandler);
router.get("/quick-check", quickCheckHandler);
router.post("/diagnose", aiLimits, uploadPhoto, diagnoseHandler);
router.post("/chat", aiLimits, uploadChatPhotos, chatHandler);

module.exports = router;
