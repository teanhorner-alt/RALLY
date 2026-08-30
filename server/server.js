const express = require("express");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const db = require("./db");

const ENV_FILE = path.join(__dirname, "..", ".env");
function loadOrCreateSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (fs.existsSync(ENV_FILE)) {
    const contents = fs.readFileSync(ENV_FILE, "utf8");
    const match = contents.match(/JWT_SECRET=(.+)/);
    if (match) return match[1].trim();
  }
  const secret = crypto.randomBytes(48).toString("hex");
  fs.writeFileSync(ENV_FILE, `JWT_SECRET=${secret}\n`);
  return secret;
}
const JWT_SECRET = loadOrCreateSecret();
const COOKIE_NAME = "rally_session";
const isProd = process.env.NODE_ENV === "production";

const ORG_TYPES = ["nonprofit", "business", "franchise", "corporation", "startup", "school", "community", "faith", "government", "individual"];

const emptyOrgData = () => ({
  transactions: [],
  limits: [],
  members: [],
  shifts: [],
  announcements: [],
  inventory: [],
});

function genCode() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L — easy to read aloud
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}
async function genUniqueCode() {
  let code = genCode();
  while (await db.getGroup(code)) code = genCode();
  return code;
}

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "..", "public")));

function setSessionCookie(res, email, sessionVersion) {
  const token = jwt.sign({ email, v: sessionVersion }, JWT_SECRET, { expiresIn: "30d" });
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

function publicAccount(a) {
  if (!a) return null;
  const { passwordHash, sessionVersion, ...safe } = a;
  return safe;
}
function publicGroup(g) {
  if (!g) return null;
  return g;
}

function requireAuth(req, res, next) {
  const token = req.cookies[COOKIE_NAME];
  if (!token) return res.status(401).json({ error: "Not signed in." });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.email = decoded.email;
    req.tokenVersion = decoded.v || 0;
    next();
  } catch (_) {
    return res.status(401).json({ error: "Session expired. Please sign in again." });
  }
}

async function loadAuthedAccount(req, res) {
  const account = await db.getAccount(req.email);
  if (!account) { res.status(401).json({ error: "Account no longer exists." }); return null; }
  if ((account.sessionVersion || 0) !== req.tokenVersion) { res.status(401).json({ error: "Session expired. Please sign in again." }); return null; }
  return account;
}

const isValidEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

app.post("/api/signup", async (req, res) => {
  const { mode, name, email, password, orgName, orgType, code } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ error: "Please enter your name." });
  if (!email || !isValidEmail(email)) return res.status(400).json({ error: "Please enter a valid email." });
  if (!password || password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });

  const existing = await db.getAccount(email);
  if (existing) return res.status(409).json({ error: "An account with that email already exists." });

  let group;
  if (mode === "join") {
    if (!code || !code.trim()) return res.status(400).json({ error: "Enter the code someone gave you to join their group." });
    group = await db.getGroup(code.trim());
    if (!group) return res.status(404).json({ error: "We couldn't find a group with that code. Double-check it with whoever invited you." });
  } else {
    const type = ORG_TYPES.includes(orgType) ? orgType : "nonprofit";
    const newCode = await genUniqueCode();
    group = { code: newCode, name: (orgName || "My Organization").trim(), type, data: emptyOrgData(), createdAt: new Date().toISOString() };
    await db.saveGroup(group);
  }

  const account = {
    name: name.trim(),
    email: email.trim().toLowerCase(),
    passwordHash: await bcrypt.hash(password, 10),
    createdAt: new Date().toISOString(),
    sessionVersion: 0,
    groupCode: group.code,
  };
  await db.saveAccount(account);
  setSessionCookie(res, account.email, account.sessionVersion);
  res.status(201).json({ user: publicAccount(account), group: publicGroup(group) });
});

app.post("/api/login", async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: "Please enter your email and password." });

  const account = await db.getAccount(email);
  if (!account) return res.status(401).json({ error: "Incorrect email or password." });

  const ok = await bcrypt.compare(password, account.passwordHash);
  if (!ok) return res.status(401).json({ error: "Incorrect email or password." });

  const group = await db.getGroup(account.groupCode);
  if (!group) return res.status(404).json({ error: "Your group couldn't be found. Please contact whoever set up your account." });

  setSessionCookie(res, account.email, account.sessionVersion || 0);
  res.json({ user: publicAccount(account), group: publicGroup(group) });
});

app.post("/api/logout", requireAuth, async (req, res) => {
  const account = await db.getAccount(req.email);
  if (account) {
    account.sessionVersion = (account.sessionVersion || 0) + 1;
    await db.saveAccount(account);
  }
  res.clearCookie(COOKIE_NAME);
  res.json({ ok: true });
});

app.get("/api/me", requireAuth, async (req, res) => {
  const account = await loadAuthedAccount(req, res);
  if (!account) return;
  const group = await db.getGroup(account.groupCode);
  if (!group) return res.status(404).json({ error: "Your group couldn't be found." });
  res.json({ user: publicAccount(account), group: publicGroup(group) });
});

app.patch("/api/org", requireAuth, async (req, res) => {
  const account = await loadAuthedAccount(req, res);
  if (!account) return;
  const group = await db.getGroup(account.groupCode);
  if (!group) return res.status(404).json({ error: "Your group couldn't be found." });
  const { name, type } = req.body || {};
  if (typeof name === "string" && name.trim()) group.name = name.trim();
  if (ORG_TYPES.includes(type)) group.type = type;
  await db.saveGroup(group);
  res.json({ group: publicGroup(group) });
});

app.patch("/api/data", requireAuth, async (req, res) => {
  const account = await loadAuthedAccount(req, res);
  if (!account) return;
  const group = await db.getGroup(account.groupCode);
  if (!group) return res.status(404).json({ error: "Your group couldn't be found." });
  const incoming = req.body || {};
  // The client always sends the full, current data object (not a partial patch),
  // so we validate shape loosely and replace wholesale.
  group.data = {
    transactions: Array.isArray(incoming.transactions) ? incoming.transactions : group.data.transactions,
    limits: Array.isArray(incoming.limits) ? incoming.limits : group.data.limits,
    members: Array.isArray(incoming.members) ? incoming.members : group.data.members,
    shifts: Array.isArray(incoming.shifts) ? incoming.shifts : group.data.shifts,
    announcements: Array.isArray(incoming.announcements) ? incoming.announcements : group.data.announcements,
    inventory: Array.isArray(incoming.inventory) ? incoming.inventory : group.data.inventory,
  };
  await db.saveGroup(group);
  res.json({ group: publicGroup(group) });
});

// Internal — not linked anywhere in the UI, just useful for you to sanity-check counts.
app.get("/api/_internal/counts", async (req, res) => {
  const codes = await db.allGroupCodes();
  const groups = await Promise.all(codes.map((c) => db.getGroup(c)));

  const byType = groups.reduce((acc, g) => {
    const type = g.type || "unknown";
    acc[type] = (acc[type] || 0) + 1;
    return acc;
  }, {});

  const totals = groups.reduce((acc, g) => {
    const d = g.data || {};
    acc.transactions += (d.transactions || []).length;
    acc.budgets += (d.limits || []).length;
    acc.shifts += (d.shifts || []).length;
    acc.announcements += (d.announcements || []).length;
    acc.inventory += (d.inventory || []).length;
    return acc;
  }, { transactions: 0, budgets: 0, shifts: 0, announcements: 0, inventory: 0 });

  res.json({
    accounts: await db.accountCount(),
    groups: await db.groupCount(),
    groupsByType: byType,
    ...totals,
  });
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  (async () => {
    const count = await db.accountCount();
    if (count === 0) {
      console.log("First boot detected — seeding initial account base...");
      await require("./seed").seed(600);
    }
    app.listen(PORT, () => console.log(`Rally server running on port ${PORT}`));
  })();
}
module.exports = app;
