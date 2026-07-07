// Integration tests. Run with: npm test
// Uses a throwaway database file so it never touches your real data.

const path = require("path");
const fs = require("fs");
const http = require("http");

const TEST_DB = path.join(__dirname, "..", "data", "test-db.json");
if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
process.env.DB_FILE = TEST_DB;
process.env.JWT_SECRET = "test-secret-not-for-production";

const app = require("./server");
const { seed } = require("./seed");
const db = require("./db");

let passed = 0, failed = 0;
function ok(cond, label) {
  if (cond) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ FAILED: ${label}`); }
}

function request(server, method, path, body, cookie) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request(
      { hostname: "localhost", port: server.address().port, path, method,
        headers: {
          "Content-Type": "application/json",
          ...(data ? { "Content-Length": Buffer.byteLength(data) } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
        },
      },
      (res) => {
        let raw = "";
        res.on("data", (c) => (raw += c));
        res.on("end", () => {
          let json = null;
          try { json = JSON.parse(raw); } catch (_) {}
          resolve({ status: res.statusCode, body: json, cookie: res.headers["set-cookie"]?.[0] });
        });
      }
    );
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

async function run() {
  const server = app.listen(0);
  console.log("Running integration tests against an isolated test database...\n");

  try {
    // --- Signup validation ---
    let r = await request(server, "POST", "/api/signup", { mode: "create", name: "", email: "a@b.com", password: "longenough1" });
    ok(r.status === 400, "signup rejects missing name");

    r = await request(server, "POST", "/api/signup", { mode: "create", name: "A", email: "not-an-email", password: "longenough1" });
    ok(r.status === 400, "signup rejects invalid email");

    r = await request(server, "POST", "/api/signup", { mode: "create", name: "A", email: "a@b.com", password: "short" });
    ok(r.status === 400, "signup rejects password under 8 characters");

    r = await request(server, "POST", "/api/signup", { mode: "join", name: "A", email: "a2@b.com", password: "longenough1", code: "ZZZZZZ" });
    ok(r.status === 404, "signup with an unknown join code is rejected");

    // --- Create-a-group signup ---
    r = await request(server, "POST", "/api/signup", { mode: "create", name: "Jamie Lee", email: "jamie@example.com", password: "correcthorse1", orgName: "Riverside Food Pantry", orgType: "nonprofit" });
    ok(r.status === 201, "create-group signup succeeds");
    ok(r.body.group?.name === "Riverside Food Pantry", "new group has the given name");
    ok(/^[A-Z2-9]{6}$/.test(r.body.group?.code || ""), "new group gets a 6-character code");
    ok(r.body.user?.passwordHash === undefined, "signup response never includes the password hash");
    const jamieCookie = r.cookie;
    const groupCode = r.body.group.code;

    // --- Join-with-code signup ---
    r = await request(server, "POST", "/api/signup", { mode: "join", name: "Sam Ortiz", email: "sam@example.com", password: "correcthorse2", code: groupCode.toLowerCase() });
    ok(r.status === 201, "join-group signup succeeds with a lowercase code");
    ok(r.body.group?.code === groupCode, "joining links to the exact same group");
    const samCookie = r.cookie;

    // --- Password is hashed ---
    const stored = await db.getAccount("jamie@example.com");
    ok(stored.passwordHash !== "correcthorse1", "stored password is hashed, not plaintext");
    ok(stored.passwordHash.startsWith("$2"), "stored password uses bcrypt format");

    // --- Duplicate email rejected ---
    r = await request(server, "POST", "/api/signup", { mode: "join", name: "Dup", email: "jamie@example.com", password: "whatever123", code: groupCode });
    ok(r.status === 409, "signup rejects a duplicate email");

    // --- Session persistence ---
    r = await request(server, "GET", "/api/me", null, jamieCookie);
    ok(r.status === 200 && r.body.user?.email === "jamie@example.com", "/api/me returns the signed-in user");
    ok(r.body.group?.code === groupCode, "/api/me returns that user's group");

    r = await request(server, "GET", "/api/me");
    ok(r.status === 401, "/api/me rejects requests with no session cookie");

    // --- Login ---
    r = await request(server, "POST", "/api/login", { email: "jamie@example.com", password: "wrongpassword" });
    ok(r.status === 401, "login rejects an incorrect password");

    r = await request(server, "POST", "/api/login", { email: "jamie@example.com", password: "correcthorse1" });
    ok(r.status === 200, "login succeeds with correct credentials");

    // --- Shared group data: both members see the same board ---
    const sampleData = { transactions: [{ id: "tx1", description: "Grant", amount: 500, type: "income", category: "Grants", date: "2026-01-01" }], limits: [], members: [], shifts: [], announcements: [], inventory: [] };
    r = await request(server, "PATCH", "/api/data", sampleData, jamieCookie);
    ok(r.status === 200, "jamie can update the shared group data");

    r = await request(server, "GET", "/api/me", null, samCookie);
    ok(r.body.group?.data?.transactions?.[0]?.description === "Grant", "sam (a different account in the same group) sees jamie's update");

    // --- Org update ---
    r = await request(server, "PATCH", "/api/org", { name: "Riverside Pantry & Kitchen", type: "nonprofit" }, jamieCookie);
    ok(r.status === 200 && r.body.group?.name === "Riverside Pantry & Kitchen", "org name update is applied");

    // --- Logout invalidates session ---
    r = await request(server, "POST", "/api/logout", null, jamieCookie);
    ok(r.status === 200, "logout succeeds");
    r = await request(server, "GET", "/api/me", null, jamieCookie);
    ok(r.status === 401, "session cookie no longer works after logout");

    // --- Seeding ---
    await seed(60);
    const accountCount = await db.accountCount();
    const groupCount = await db.groupCount();
    ok(accountCount === 62, `seed() creates the requested number of accounts (expected 62 incl. jamie & sam, got ${accountCount})`);
    ok(groupCount >= 2, `seed() creates multiple organizations (got ${groupCount})`);
    const emails = await db.allEmails();
    ok(new Set(emails).size === emails.length, "all seeded emails are unique");
    const codes = await db.allGroupCodes();
    ok(new Set(codes).size === codes.length, "all group codes are unique");

  } catch (e) {
    console.error("Test run crashed:", e);
    failed++;
  } finally {
    server.close();
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
  }

  console.log(`\n${passed} passed, ${failed} failed.`);
  process.exit(failed ? 1 : 0);
}

run();
