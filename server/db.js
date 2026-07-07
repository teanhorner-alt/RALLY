// Minimal atomic file-based database — same proven pattern as the SupplySight
// server: every write goes to a temp file and is atomically renamed into
// place, and a single in-process queue serializes writes so concurrent
// requests can't interleave and corrupt the file.

const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "data");
const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, "db.json");

const dbDir = path.dirname(DB_FILE);
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });
if (!fs.existsSync(DB_FILE)) {
  fs.writeFileSync(DB_FILE, JSON.stringify({ accounts: {}, groups: {} }, null, 2));
}

let writeQueue = Promise.resolve();

function readRaw() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    if (!parsed.accounts) parsed.accounts = {};
    if (!parsed.groups) parsed.groups = {};
    return parsed;
  } catch (_) {
    return { accounts: {}, groups: {} };
  }
}

function writeRaw(data) {
  writeQueue = writeQueue.then(
    () =>
      new Promise((resolve, reject) => {
        const tmpFile = DB_FILE + "." + process.pid + "." + Date.now() + ".tmp";
        fs.writeFile(tmpFile, JSON.stringify(data, null, 2), (err) => {
          if (err) return reject(err);
          fs.rename(tmpFile, DB_FILE, (err2) => (err2 ? reject(err2) : resolve()));
        });
      })
  );
  return writeQueue;
}

async function getAccount(email) {
  const db = readRaw();
  return db.accounts[email.toLowerCase()] || null;
}
async function saveAccount(account) {
  const db = readRaw();
  db.accounts[account.email.toLowerCase()] = account;
  await writeRaw(db);
  return account;
}
async function getGroup(code) {
  const db = readRaw();
  return db.groups[code.toUpperCase()] || null;
}
async function saveGroup(group) {
  const db = readRaw();
  db.groups[group.code.toUpperCase()] = group;
  await writeRaw(db);
  return group;
}
async function accountCount() {
  const db = readRaw();
  return Object.keys(db.accounts).length;
}
async function groupCount() {
  const db = readRaw();
  return Object.keys(db.groups).length;
}
async function allEmails() {
  const db = readRaw();
  return Object.keys(db.accounts);
}
async function allGroupCodes() {
  const db = readRaw();
  return Object.keys(db.groups);
}

module.exports = {
  getAccount, saveAccount, getGroup, saveGroup,
  accountCount, groupCount, allEmails, allGroupCodes, DB_FILE,
};
