// Seeds the database with 600 accounts spread across a realistic mix of
// organizations (nonprofits, businesses, franchises, corporations, startups,
// schools, community groups, faith groups, government offices, and solo
// individuals). Runs once from the command line or automatically on first
// boot — it is NOT an API route, so no visitor can ever trigger this.

const bcrypt = require("bcryptjs");
const db = require("./db");

const FIRST_NAMES = ["Olivia","Liam","Emma","Noah","Ava","Ethan","Sophia","Mason","Isabella","Lucas",
  "Mia","James","Amelia","Benjamin","Charlotte","Elijah","Harper","Henry","Evelyn","Alexander",
  "Abigail","Michael","Emily","Daniel","Elizabeth","Jacob","Sofia","Logan","Avery","Jackson",
  "Ella","Sebastian","Scarlett","Aiden","Grace","Matthew","Chloe","Samuel","Victoria","David",
  "Riley","Joseph","Aria","Carter","Lily","Owen","Aubrey","Wyatt","Zoey","John",
  "Ryan","Maria","Kevin","Ashley","Brian","Jessica","Justin","Nicole","Andrew","Rachel",
  "Tyler","Samantha","Brandon","Amanda","Jose","Priya","Wei","Fatima","Diego","Aisha",
  "Carlos","Mei","Omar","Ingrid","Hassan","Yuki","Miguel","Chen","Kwame","Elena"];
const LAST_NAMES = ["Smith","Johnson","Williams","Brown","Jones","Garcia","Miller","Davis","Rodriguez","Martinez",
  "Hernandez","Lopez","Gonzalez","Wilson","Anderson","Thomas","Taylor","Moore","Jackson","Martin",
  "Lee","Perez","Thompson","White","Harris","Sanchez","Clark","Ramirez","Lewis","Robinson",
  "Walker","Young","Allen","King","Wright","Scott","Torres","Nguyen","Hill","Flores",
  "Green","Adams","Nelson","Baker","Hall","Rivera","Campbell","Mitchell","Carter","Roberts",
  "Patel","Kim","Chen","Singh","Kumar","Khan","Ali","Ahmed","Diaz","Cruz",
  "Reyes","Morgan","Bell","Murphy","Bailey","Cooper","Richardson","Cox","Howard","Ward"];
const EMAIL_DOMAINS = ["gmail.com","yahoo.com","outlook.com","icloud.com","proton.me","hotmail.com"];
const CITIES = ["Riverside","Oakwood","Maple Grove","Fairview","Cedar Falls","Bright Water","Elm Ridge",
  "Pine Hollow","Sunset Bend","Harbor View","Stonebridge","Willow Creek","Silver Lake","Brookhaven","Hillcrest"];

function randItem(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function randPassword() {
  const chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%";
  let out = "";
  for (let i = 0; i < randInt(10, 14); i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}
function randPastDate(maxDaysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - randInt(0, maxDaysAgo));
  d.setHours(randInt(0, 23), randInt(0, 59), randInt(0, 59));
  return d.toISOString();
}
function isoDaysFromNow(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().split("T")[0];
}

function genCode(used) {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let code;
  do {
    code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  } while (used.has(code));
  used.add(code);
  return code;
}

/* ─── Org name generation per type ──────────────────────────────────────── */
const NONPROFIT_FOCUS = ["Food Bank", "Animal Rescue", "Youth Mentorship", "Housing Coalition", "Community Kitchen", "Literacy Project", "Senior Support Network", "Disaster Relief Fund"];
const BUSINESS_KIND = ["Bakery", "Hardware Store", "Salon", "Auto Repair", "Bookshop", "Coffee House", "Flower Shop", "Pet Grooming", "Tailor Shop", "Print Shop"];
const FRANCHISE_BRAND = ["QuickBite Sandwiches", "SudsUp Car Wash", "FitZone Gym", "BrightSmile Dental", "SpeedyPrint", "GreenClean Services", "PawsPlay Daycare", "FreshCuts Barber"];
const CORP_WORD1 = ["Summit", "Vertex", "Meridian", "Anchor", "Beacon", "Crown", "Horizon", "Sterling", "Atlas", "Cascade"];
const CORP_WORD2 = ["Logistics", "Holdings", "Industries", "Solutions", "Dynamics", "Partners", "Systems", "Ventures"];
const CORP_SUFFIX = ["Inc.", "LLC", "Corp.", "Group"];
const STARTUP_WORD1 = ["Nimbus", "Fable", "Loop", "Pulse", "Drift", "Spark", "Nova", "Quill", "Vivid", "Orbit"];
const STARTUP_SUFFIX = ["ly", "io", "Labs", "Works", "AI", "Hub"];
const SCHOOL_KIND = ["Elementary School", "Middle School", "High School", "Academy", "Preschool", "Learning Center"];
const COMMUNITY_KIND = ["Neighborhood Association", "Tenants Union", "Garden Collective", "Block Watch", "Civic League", "Homeowners Association"];
const FAITH_KIND = ["Community Church", "Baptist Church", "Synagogue", "Islamic Center", "Buddhist Temple", "Interfaith Fellowship"];
const GOV_DEPT = ["Parks & Recreation Dept.", "Public Works Office", "Emergency Services", "Community Development Office", "Library District"];

function orgName(type, city) {
  switch (type) {
    case "nonprofit": return `${city} ${randItem(NONPROFIT_FOCUS)}`;
    case "business": return `${randItem(LAST_NAMES)}'s ${randItem(BUSINESS_KIND)}`;
    case "franchise": return `${randItem(FRANCHISE_BRAND)} — ${city}`;
    case "corporation": return `${randItem(CORP_WORD1)} ${randItem(CORP_WORD2)} ${randItem(CORP_SUFFIX)}`;
    case "startup": return `${randItem(STARTUP_WORD1)}${randItem(STARTUP_SUFFIX)}`;
    case "school": return `${city} ${randItem(SCHOOL_KIND)}`;
    case "community": return `${city} ${randItem(COMMUNITY_KIND)}`;
    case "faith": return `${city} ${randItem(FAITH_KIND)}`;
    case "government": return `${city} ${randItem(GOV_DEPT)}`;
    case "individual": default: return `${randItem(FIRST_NAMES)}'s Personal Board`;
  }
}

const CATEGORY_SETS = {
  nonprofit: ["Grants", "Donations", "Supplies", "Fundraiser", "Utilities"],
  business: ["Sales", "Inventory Purchase", "Rent", "Payroll", "Utilities"],
  franchise: ["Franchise Fees", "Sales", "Supplies", "Payroll", "Marketing"],
  corporation: ["Revenue", "Payroll", "Operations", "Travel", "Software"],
  startup: ["Funding", "Payroll", "Software", "Marketing", "Office"],
  school: ["Fundraiser", "Supplies", "Field Trip", "Grants", "Facilities"],
  community: ["Dues", "Events", "Supplies", "Maintenance"],
  faith: ["Donations", "Events", "Facilities", "Outreach"],
  government: ["Budget Allocation", "Supplies", "Facilities", "Programs"],
  individual: ["Groceries", "Bills", "Savings", "Fun"],
};
const INVENTORY_SETS = {
  nonprofit: [["Canned goods", "cans"], ["Blankets", "units"], ["Hygiene kits", "kits"], ["Bottled water", "cases"]],
  business: [["Coffee beans", "lbs"], ["Paper cups", "sleeves"], ["Cleaning supplies", "bottles"]],
  franchise: [["Napkins", "packs"], ["Uniforms", "units"], ["Register tape", "rolls"]],
  corporation: [["Office paper", "reams"], ["Laptops", "units"], ["Badges", "units"]],
  startup: [["Stickers", "packs"], ["Monitors", "units"], ["Notebooks", "units"]],
  school: [["Notebooks", "units"], ["Art supplies", "boxes"], ["First aid kits", "kits"]],
  community: [["Folding chairs", "units"], ["Tents", "units"], ["Flyers", "packs"]],
  faith: [["Candles", "boxes"], ["Hymnals", "units"], ["Folding chairs", "units"]],
  government: [["Traffic cones", "units"], ["Printer paper", "reams"], ["Safety vests", "units"]],
  individual: [["Paper towels", "rolls"], ["Light bulbs", "units"], ["Batteries", "packs"]],
};
const SHIFT_TITLE_SETS = {
  nonprofit: ["Saturday food distribution", "Warehouse sorting", "Donation pickup", "Volunteer orientation"],
  business: ["Weekend register shift", "Opening shift", "Closing shift", "Inventory count"],
  franchise: ["Morning shift", "Evening shift", "Weekend coverage"],
  corporation: ["Client onsite visit", "Quarterly review prep", "Office coverage"],
  startup: ["On-call support", "Demo day prep", "Office hours"],
  school: ["Recess supervision", "After-school program", "Field trip chaperone"],
  community: ["Neighborhood cleanup", "Meeting setup", "Garden watering"],
  faith: ["Sunday service setup", "Food pantry help", "Youth group"],
  government: ["Front desk coverage", "Park cleanup", "Public meeting support"],
  individual: ["Errand day", "House project"],
};
const ANNOUNCEMENT_SETS = [
  ["Schedule update", "Hours have shifted slightly this week — check the board before your shift."],
  ["Thank you!", "Great turnout last week — really appreciate everyone who showed up."],
  ["Reminder", "Please log any inventory changes the same day so counts stay accurate."],
  ["New sign-ups open", "New shifts just went up for next week — first come, first served."],
];

function makeMember(usedEmails) {
  const first = randItem(FIRST_NAMES), last = randItem(LAST_NAMES);
  const name = `${first} ${last}`;
  let email;
  do {
    const style = randInt(0, 3);
    const num = randInt(1, 9999);
    const f = first.toLowerCase(), l = last.toLowerCase();
    email =
      style === 0 ? `${f}.${l}${num}@${randItem(EMAIL_DOMAINS)}` :
      style === 1 ? `${f}${l}${num}@${randItem(EMAIL_DOMAINS)}` :
      style === 2 ? `${f[0]}${l}${num}@${randItem(EMAIL_DOMAINS)}` :
      `${f}.${l}@${randItem(EMAIL_DOMAINS)}`;
    email = email.toLowerCase();
  } while (usedEmails.has(email));
  usedEmails.add(email);
  return { name, email };
}

function buildGroupData(type, memberRecords) {
  const categories = CATEGORY_SETS[type];
  const invSet = INVENTORY_SETS[type];
  const shiftTitles = SHIFT_TITLE_SETS[type];

  const transactions = Array.from({ length: randInt(6, 18) }, () => {
    const isIncome = Math.random() < 0.35;
    return {
      id: `tx_${Math.random().toString(36).slice(2, 10)}`,
      description: isIncome ? `${randItem(categories)} received` : `${randItem(categories)} expense`,
      amount: Math.round((isIncome ? randInt(50, 800) : randInt(10, 400)) * 100) / 100,
      type: isIncome ? "income" : "expense",
      category: randItem(categories),
      date: randPastDate(90).split("T")[0],
    };
  });

  const limits = categories.slice(0, randInt(1, 3)).map(c => ({
    id: `lim_${Math.random().toString(36).slice(2, 10)}`, category: c, amount: randInt(200, 1000),
  }));

  const members = memberRecords.map(m => ({ id: m.id, name: m.name }));

  const shifts = Array.from({ length: randInt(2, 5) }, () => {
    const daysOffset = randInt(-10, 10);
    const slots = randInt(1, Math.max(1, members.length));
    const claims = members
      .slice(0, randInt(0, Math.min(members.length, slots)))
      .map(m => ({ memberId: m.id, status: daysOffset < 0 ? randItem(["attended", "attended", "noshow"]) : "claimed" }));
    return {
      id: `shift_${Math.random().toString(36).slice(2, 10)}`,
      title: randItem(shiftTitles),
      date: isoDaysFromNow(daysOffset),
      time: randItem(["9am–12pm", "1pm–5pm", "5pm–8pm", "10am–2pm"]),
      slots, claims,
    };
  });

  const announcements = Array.from({ length: randInt(1, 3) }, () => {
    const [title, message] = randItem(ANNOUNCEMENT_SETS);
    return { id: `ann_${Math.random().toString(36).slice(2, 10)}`, title, message, urgent: Math.random() < 0.2, date: randPastDate(20) };
  });

  const inventory = invSet.map(([name, unit]) => {
    const lowThreshold = randInt(5, 20);
    const stock = Math.random() < 0.25 ? randInt(0, lowThreshold) : randInt(lowThreshold + 5, lowThreshold + 60);
    return { id: `inv_${Math.random().toString(36).slice(2, 10)}`, name, unit, stock, lowThreshold, log: [] };
  });

  return { transactions, limits, members, shifts, announcements, inventory };
}

async function seed(targetAccounts = 600) {
  const usedEmails = new Set(await db.allEmails());
  const usedCodes = new Set(await db.allGroupCodes());
  const types = ["nonprofit", "business", "franchise", "corporation", "startup", "school", "community", "faith", "government", "individual"];

  let remaining = targetAccounts;
  let accountsCreated = 0, groupsCreated = 0;

  while (remaining > 0) {
    const type = randItem(types);
    const size = type === "individual" ? 1 : Math.min(randInt(2, 8), remaining);
    const city = randItem(CITIES);
    const code = genCode(usedCodes);

    const memberRecords = [];
    for (let i = 0; i < size; i++) {
      const { name, email } = makeMember(usedEmails);
      memberRecords.push({ id: `mem_${Math.random().toString(36).slice(2, 10)}`, name, email });
    }

    const group = {
      code,
      name: orgName(type, city),
      type,
      data: buildGroupData(type, memberRecords),
      createdAt: randPastDate(200),
    };
    await db.saveGroup(group);
    groupsCreated++;

    for (const m of memberRecords) {
      const account = {
        name: m.name,
        email: m.email,
        passwordHash: await bcrypt.hash(randPassword(), 10),
        createdAt: group.createdAt,
        sessionVersion: 0,
        groupCode: group.code,
      };
      await db.saveAccount(account);
      accountsCreated++;
    }

    remaining -= size;
  }

  console.log(`Seed complete. ${accountsCreated} accounts created across ${groupsCreated} organizations.`);
}

if (require.main === module) {
  seed(600).catch((e) => {
    console.error("Seeding failed:", e);
    process.exit(1);
  });
}

module.exports = { seed };
