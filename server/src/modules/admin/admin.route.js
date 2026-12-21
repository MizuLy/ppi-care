const express = require("express");
const cookieParser = require("cookie-parser");
const multer = require("multer");
const bcrypt = require("bcrypt");
const rateLimit = require("express-rate-limit");
const { prisma } = require("../../libs/prisma");
const { signIn, signOut, sameSiteOnly, requireAdmin } = require("./auth");
const stations = require("./stations.service");
const carData = require("./autodoctor-data");
const aiUsage = require("../autodoctor/ai-usage.service");

const router = express.Router();
router.use(cookieParser(), sameSiteOnly);

// ---- sign in ----
const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  message: { error: "Too many tries. Wait 15 minutes." },
});
// compared when no account matches, so a wrong email takes as long as a wrong password
const DUMMY_HASH = bcrypt.hashSync("no-such-account", 12);

router.post("/login", loginLimit, async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase().slice(0, 191);
  const password = String(req.body?.password || "").slice(0, 200);
  const user = email ? await prisma.adminUser.findUnique({ where: { email } }) : null;
  const ok = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH);
  if (!user || !ok) {
    console.log("admin sign-in failed"); // no email or password in the log
    return res.status(401).json({ error: "Wrong email or password" });
  }
  console.log(`admin sign-in ok: ${user.email}`);
  signIn(res, user);
  res.json({ email: user.email });
});

router.post("/logout", (req, res) => {
  signOut(res);
  res.json({ ok: true });
});

// ---- everything below needs a signed-in admin ----
router.use(requireAdmin);

router.get("/me", (req, res) => res.json({ email: req.admin.email }));
router.get("/stats", async (req, res) => res.json(await stations.stats()));
router.get("/ai-usage", async (req, res) => res.json(await aiUsage.summary()));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) =>
    /\.(csv|json|geojson)$/i.test(file.originalname)
      ? cb(null, true)
      : cb(Object.assign(new Error("Use a CSV, JSON or GeoJSON file"), { status: 400 })),
});

// ---- car values, repair prices and garages (the AutoDoctor tables) ----
router.param("set", (req, res, next, set) => (carData.isSet(set) ? next() : res.status(404).json({ error: "Not found" })));
router.get("/autodoctor", async (req, res) => res.json(await carData.summary()));
router.get("/autodoctor/:set/rows", async (req, res) => res.json(await carData.listRows(req.params.set, req.query.limit)));
router.get("/autodoctor/:set/template", (req, res) =>
  res.type("text/csv").attachment(`${req.params.set}-template.csv`).send(carData.template(req.params.set)),
);
router.get("/autodoctor/:set/export", async (req, res) => {
  const file = await carData.exportFile(req.params.set, req.query.format === "json" ? "json" : "csv");
  res.type(file.type).attachment(`${req.params.set}-${new Date().toISOString().slice(0, 10)}.${file.ext}`).send(file.body);
});
router.post("/autodoctor/:set/import", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });
  res.json(await carData.importFile(req.params.set, req.file, { dryRun: req.body.dryRun === "true" }));
});

router.param("kind", (req, res, next, kind) =>
  Object.hasOwn(stations.KINDS, kind) ? next() : res.status(404).json({ error: "Not found" }),
);

router.get("/:kind/export", async (req, res) => {
  const name = `${req.params.kind}-stations-${new Date().toISOString().slice(0, 10)}.csv`;
  res.type("text/csv").attachment(name).send(await stations.exportCsv(req.params.kind));
});

router.post("/:kind/import", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });
  res.json(
    await stations.importFile(req.params.kind, req.file, {
      dryRun: req.body.dryRun === "true",
      removeMissing: req.body.removeMissing === "true",
    }),
  );
});

router.get("/:kind", async (req, res) => res.json(await stations.list(req.params.kind)));
router.post("/:kind", async (req, res) => res.json(await stations.create(req.params.kind, req.body)));
router.put("/:kind/:id", async (req, res) =>
  res.json(await stations.update(req.params.kind, Number(req.params.id), req.body)),
);
router.delete("/:kind/:id", async (req, res) => {
  await stations.remove(req.params.kind, Number(req.params.id));
  res.json({ ok: true });
});

// expected problems get a plain message; anything else falls through to the 500 handler
router.use((err, req, res, next) => {
  if (err.name === "ZodError") return res.status(400).json({ error: err.issues[0].message });
  if (err instanceof multer.MulterError) return res.status(400).json({ error: "The file must be under 5 MB" });
  if (err.code === "P2025") return res.status(404).json({ error: "That station no longer exists" });
  if (err.status) return res.status(err.status).json({ error: err.message });
  next(err);
});

module.exports = router;
