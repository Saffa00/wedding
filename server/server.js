import crypto from "node:crypto";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import QRCode from "qrcode";
import { Resend } from "resend";
import { createClient } from "@supabase/supabase-js";
import WebSocket from "ws";

if (!globalThis.WebSocket) {
  globalThis.WebSocket = WebSocket;
}

const { PORT = 4000, APP_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, EMAIL_FROM } = process.env;
if (!APP_URL || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || SUPABASE_URL.includes("YOUR-PROJECT")) {
  console.error("\n========================================================");
  console.error("❌ SERVER CONFIGURATION ERROR");
  console.error("========================================================");
  console.error("Missing or incomplete environment variables in server/.env:\n");
  if (!APP_URL) console.error(" • APP_URL: URL of your frontend (e.g. http://localhost:5173)");
  if (!SUPABASE_URL || SUPABASE_URL.includes("YOUR-PROJECT")) console.error(" • SUPABASE_URL: Project URL from Supabase Settings > API");
  if (!SUPABASE_SERVICE_ROLE_KEY) console.error(" • SUPABASE_SERVICE_ROLE_KEY: Secret service_role key from Supabase Settings > API");
  console.error("\nPlease update server/.env with your real Supabase credentials.");
  console.error("========================================================\n");
  throw new Error("Missing or incomplete configuration in server/.env (APP_URL, SUPABASE_URL, or SUPABASE_SERVICE_ROLE_KEY)");
}

const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const resend = RESEND_API_KEY ? new Resend(RESEND_API_KEY) : null;

const app = express();
app.set("trust proxy", 1);
app.use(helmet());

const DEFAULT_PUBLIC_APP_URL = "https://berchelle.vercel.app";

const allowedOrigins = [
  APP_URL.replace(/\/$/, ""),
  DEFAULT_PUBLIC_APP_URL,
  "http://localhost:5173",
  "http://localhost:5174",
];
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const clean = origin.replace(/\/$/, "");
    if (allowedOrigins.includes(clean) || clean.endsWith(".vercel.app") || clean.endsWith(".onrender.com")) {
      return callback(null, true);
    }
    callback(new Error("Not allowed by CORS"));
  },
  credentials: true,
}));
app.use(express.json({ limit: "20kb" }));
// Private data must never sit in shared caches
app.use("/api", (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
app.use("/api", rateLimit({ windowMs: 60_000, limit: 300 }));
const publicLimiter = rateLimit({ windowMs: 60_000, limit: 120 });

/* ---------- helpers ---------- */

const hash = (t) => crypto.createHash("sha256").update(t).digest("hex");
// Use hex to avoid characters like "_" that trigger italic formatting in WhatsApp and break links
const newToken = () => crypto.randomBytes(20).toString("hex");
const newRef = () => "WED-" + crypto.randomBytes(4).toString("hex").slice(0, 6).toUpperCase();
// Robust token parser that strips URL wrappers and any trailing punctuation
const readToken = (v) => {
  if (typeof v !== "string") return "";
  let t = v.trim();
  if (t.includes("/i/")) {
    t = t.split("/i/").pop();
  } else if (t.includes("/")) {
    t = t.split("/").pop();
  }
  t = t.split("?")[0].split("#")[0];
  return t.replace(/[.,;!?)>]+$/, "").trim();
};
// Resolves either a 40-char token or a reference code (WED-XXXXXX) to its token_hash
const resolveTokenHash = async (token) => {
  if (!token) return "";
  const clean = token.trim();
  if (/^WED-[A-Z0-9]+$/i.test(clean)) {
    const { data } = await db.from("invitations").select("token_hash").eq("reference", clean.toUpperCase()).maybeSingle();
    if (data?.token_hash) return data.token_hash;
  }
  return hash(clean);
};
// PostgREST returns an object for one-to-one embeds and an array for one-to-many; accept both
const one = (v) => (Array.isArray(v) ? v[0] : v) ?? null;
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error(e);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

// Short-lived in-memory caches to avoid redundant Supabase Auth & QR generation work
const authCache = new Map(); // jwt -> { user, exp }
const qrCache = new Map();   // qr_token -> dataUrl

const getCachedQr = async (token) => {
  const hit = qrCache.get(token);
  if (hit) return hit;
  const dataUrl = await QRCode.toDataURL(token, {
    width: 480,
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#0B4D3A", light: "#FFFFFF" },
  });
  if (qrCache.size > 500) qrCache.clear();
  qrCache.set(token, dataUrl);
  return dataUrl;
};

const requireRole = (...roles) => async (req, res, next) => {
  const jwt = (req.headers.authorization || "").replace(/^Bearer /, "");
  if (!jwt) return res.status(401).json({ error: "Sign in required." });

  const cached = authCache.get(jwt);
  if (cached && cached.exp > Date.now()) {
    if (!roles.includes(cached.user.role)) return res.status(403).json({ error: "You do not have access." });
    req.user = cached.user;
    return next();
  }

  const { data, error } = await db.auth.getUser(jwt);
  if (error || !data?.user) return res.status(401).json({ error: "Session expired. Sign in again." });
  if (data.user.banned_until && new Date(data.user.banned_until) > new Date()) return res.status(403).json({ error: "This account has been disabled." });
  const { data: profile } = await db.from("profiles").select("id, full_name, role").eq("id", data.user.id).single();
  if (!profile || !roles.includes(profile.role)) return res.status(403).json({ error: "You do not have access." });
  req.user = {
    ...profile,
    must_change_password: !!data.user.user_metadata?.must_change_password,
  };
  if (authCache.size > 200) authCache.clear();
  authCache.set(jwt, { user: req.user, exp: Date.now() + 30_000 });
  next();
};
const staff = requireRole("admin", "usher");
const admin = requireRole("admin");

const getSettings = async () => (await db.from("wedding_settings").select("*").maybeSingle()).data;

/* ---------- session ---------- */

app.get("/api/me", staff, (req, res) => res.json(req.user));

// Staff password change (e.g. usher changing temporary password on first sign in)
app.post("/api/me/password", staff, wrap(async (req, res) => {
  const password = req.body?.password;
  if (!okPassword(password)) return res.status(400).json({ error: "The password must be 10 to 72 characters." });
  const { error } = await db.auth.admin.updateUserById(req.user.id, {
    password,
    user_metadata: { must_change_password: false },
  });
  if (error) throw error;
  res.json({ ok: true });
}));

/* ---------- scanning (admin + ushers) ---------- */

const shapeFamily = (f) => {
  const famTable = one(f.seating_tables);
  const members = (Array.isArray(f.family_members) ? f.family_members : [])
    .slice()
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .map((m) => {
      const mTable = one(m.seating_tables);
      const effTable = mTable || famTable;
      return {
        id: m.id,
        fullName: m.full_name,
        attendanceStatus: m.attendance_status,
        checkedInAt: m.checked_in_at,
        checkedInBy: one(m.profiles)?.full_name ?? null,
        tableId: m.table_id ?? f.table_id ?? null,
        tableNumber: effTable?.number != null ? String(effTable.number) : (f.table_number ?? null),
        tableLabel: effTable?.label ?? null,
      };
    });
  const presentCount = members.filter((m) => m.attendanceStatus === "present").length;
  return {
    id: f.id,
    familyName: f.family_name,
    qrToken: f.qr_token,
    tableId: f.table_id ?? null,
    tableNumber: famTable?.number != null ? String(famTable.number) : (f.table_number ?? ""),
    tableLabel: famTable?.label ?? null,
    qrStatus: f.qr_status,
    createdAt: f.created_at,
    registeredCount: members.length,
    presentCount,
    absentCount: members.length - presentCount,
    members,
  };
};

const FAMILY_SELECT = "id, family_name, qr_token, table_number, table_id, seating_tables(id, number, label), qr_status, created_at, family_members(id, full_name, attendance_status, checked_in_at, created_at, table_id, seating_tables(id, number, label), profiles(full_name))";

app.post("/api/scan/verify", staff, wrap(async (req, res) => {
  const token = readToken(req.body?.token);
  if (!token) return res.status(400).json({ result: "invalid" });

  const { data: fam, error } = await db
    .from("families")
    .select(FAMILY_SELECT)
    .eq("qr_token", token)
    .maybeSingle();
  if (error) throw error;
  if (!fam) return res.status(404).json({ result: "invalid" });
  if (fam.qr_status === "revoked") return res.status(403).json({ result: "revoked" });

  res.json({
    result: "ready",
    family: shapeFamily(fam),
  });
}));

app.post("/api/scan/check-in", staff, wrap(async (req, res) => {
  const token = readToken(req.body?.token);
  const memberIds = Array.isArray(req.body?.memberIds) ? req.body.memberIds.filter(Boolean) : [];
  if (!token) return res.status(400).json({ result: "invalid" });
  if (!memberIds.length) return res.status(400).json({ error: "Select at least one family member who has arrived." });

  const { data, error } = await db.rpc("check_in_family_members", {
    p_qr_token: token,
    p_member_ids: memberIds,
    p_usher_id: req.user.id,
  });
  if (error) throw error;
  if (data?.result === "invalid") return res.status(404).json(data);
  if (data?.result === "revoked") return res.status(403).json(data);
  res.json(data);
}));

// Manual lookup: find a family by family name or member name
app.get("/api/families/search", staff, wrap(async (req, res) => {
  const q = String(req.query.q || "").trim().replace(/[%,()]/g, "");
  if (q.length < 2) return res.json([]);

  const [{ data: byFam, error: e1 }, { data: byMember, error: e2 }] = await Promise.all([
    db.from("families").select(FAMILY_SELECT).ilike("family_name", `%${q}%`).limit(15),
    db.from("family_members").select("family_id").ilike("full_name", `%${q}%`).limit(20),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;

  const extraIds = [...new Set((byMember ?? []).map((m) => m.family_id))].filter(
    (id) => !(byFam ?? []).some((f) => f.id === id)
  );
  let extraFams = [];
  if (extraIds.length) {
    const { data, error } = await db.from("families").select(FAMILY_SELECT).in("id", extraIds);
    if (error) throw error;
    extraFams = data ?? [];
  }

  res.json([...(byFam ?? []), ...extraFams].map(shapeFamily));
}));

// Manual check-in after a family/member search (atomic, server-side)
app.post("/api/scan/check-in-manual", staff, wrap(async (req, res) => {
  const familyId = req.body?.familyId;
  const memberIds = Array.isArray(req.body?.memberIds) ? req.body.memberIds.filter(Boolean) : [];
  if (!familyId) return res.status(400).json({ result: "invalid" });
  if (!memberIds.length) return res.status(400).json({ error: "Select at least one family member who has arrived." });

  const { data, error } = await db.rpc("check_in_family_members_manual", {
    p_family_id: familyId,
    p_member_ids: memberIds,
    p_usher_id: req.user.id,
  });
  if (error) throw error;
  if (data?.result === "invalid") return res.status(404).json(data);
  if (data?.result === "revoked") return res.status(403).json(data);
  res.json(data);
}));

app.get("/api/activity", staff, wrap(async (_req, res) => {
  const { data, error } = await db
    .from("family_members")
    .select("id, full_name, checked_in_at, families(family_name), profiles(full_name)")
    .eq("attendance_status", "present")
    .order("checked_in_at", { ascending: false })
    .limit(25);
  if (error) throw error;
  res.json((data ?? []).map((r) => ({
    id: r.id,
    checked_in_at: r.checked_in_at,
    guests: { full_name: r.full_name },
    family_name: one(r.families)?.family_name ?? null,
    profiles: one(r.profiles),
  })));
}));

/* ---------- stats & family management ---------- */

app.get("/api/stats", staff, wrap(async (_req, res) => {
  const count = async (q) => (await q).count ?? 0;
  const head = { count: "exact", head: true };
  const [totalFamilies, totalMembers, checkedIn] = await Promise.all([
    count(db.from("families").select("id", head)),
    count(db.from("family_members").select("id", head)),
    count(db.from("family_members").select("id", head).eq("attendance_status", "present")),
  ]);
  res.json({
    totalFamilies,
    total: totalMembers,
    checkedIn,
    yetToArrive: totalMembers - checkedIn,
  });
}));

app.get("/api/families", staff, wrap(async (_req, res) => {
  const { data, error } = await db
    .from("families")
    .select(FAMILY_SELECT)
    .order("family_name")
    .limit(500);
  if (error) throw error;
  res.json((data ?? []).map(shapeFamily));
}));

app.post("/api/families", admin, wrap(async (req, res) => {
  const familyName = String(req.body?.familyName ?? "").trim();
  const tableNumber = String(req.body?.tableNumber ?? "").trim() || null;
  const rawMembers = Array.isArray(req.body?.members) ? req.body.members : [];
  const memberNames = rawMembers
    .map((m) => String(typeof m === "string" ? m : m?.fullName ?? "").trim())
    .filter(Boolean);

  if (!familyName || familyName.length > 120) {
    return res.status(400).json({ error: "Enter the family name (up to 120 characters)." });
  }
  if (!memberNames.length) {
    return res.status(400).json({ error: "Add at least one family member." });
  }
  if (memberNames.some((n) => n.length > 120)) {
    return res.status(400).json({ error: "Each member name must be 120 characters or fewer." });
  }

  const qrToken = newToken();
  const { data: fam, error: famErr } = await db
    .from("families")
    .insert({ family_name: familyName, table_number: tableNumber, qr_token: qrToken, qr_status: "active" })
    .select("id")
    .single();
  if (famErr) throw famErr;

  const { error: memErr } = await db
    .from("family_members")
    .insert(memberNames.map((full_name) => ({ family_id: fam.id, full_name })));
  if (memErr) {
    await db.from("families").delete().eq("id", fam.id);
    throw memErr;
  }

  const { data: full, error: fetchErr } = await db
    .from("families")
    .select(FAMILY_SELECT)
    .eq("id", fam.id)
    .single();
  if (fetchErr) throw fetchErr;

  const qr = await QRCode.toDataURL(qrToken, {
    width: 480,
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#0B4D3A", light: "#FFFFFF" },
  });

  res.status(201).json({ ...shapeFamily(full), qr });
}));

app.patch("/api/families/:id", admin, wrap(async (req, res) => {
  const familyId = req.params.id;
  const familyName = String(req.body?.familyName ?? "").trim();
  const tableNumber = "tableNumber" in (req.body ?? {}) ? (String(req.body.tableNumber ?? "").trim() || null) : undefined;
  const rawMembers = Array.isArray(req.body?.members) ? req.body.members : [];

  if (!familyName || familyName.length > 120) {
    return res.status(400).json({ error: "Enter the family name (up to 120 characters)." });
  }

  const cleanedMembers = rawMembers
    .map((m) => ({
      id: m?.id || null,
      fullName: String(typeof m === "string" ? m : m?.fullName ?? "").trim(),
    }))
    .filter((m) => m.fullName);

  if (!cleanedMembers.length) {
    return res.status(400).json({ error: "A family must have at least one member." });
  }

  const famUpdate = { family_name: familyName };
  if (tableNumber !== undefined) famUpdate.table_number = tableNumber;

  const { error: famErr } = await db
    .from("families")
    .update(famUpdate)
    .eq("id", familyId);
  if (famErr) throw famErr;

  const { data: existing, error: exErr } = await db
    .from("family_members")
    .select("id, full_name, attendance_status")
    .eq("family_id", familyId);
  if (exErr) throw exErr;

  const keptIds = new Set(cleanedMembers.map((m) => m.id).filter(Boolean));
  const toDelete = (existing ?? [])
    .filter((m) => !keptIds.has(m.id) && m.attendance_status !== "present")
    .map((m) => m.id);
  if (toDelete.length) {
    const { error } = await db.from("family_members").delete().in("id", toDelete);
    if (error) throw error;
  }

  const toUpdate = cleanedMembers.filter((m) => m.id);
  if (toUpdate.length) {
    const results = await Promise.all(
      toUpdate.map((m) =>
        db.from("family_members").update({ full_name: m.fullName }).eq("id", m.id).eq("family_id", familyId)
      )
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) throw failed.error;
  }

  const toInsert = cleanedMembers.filter((m) => !m.id);
  if (toInsert.length) {
    const { error } = await db
      .from("family_members")
      .insert(toInsert.map((m) => ({ family_id: familyId, full_name: m.fullName })));
    if (error) throw error;
  }

  const { data: full, error: fetchErr } = await db
    .from("families")
    .select(FAMILY_SELECT)
    .eq("id", familyId)
    .single();
  if (fetchErr) throw fetchErr;

  res.json(shapeFamily(full));
}));

app.delete("/api/families/:id", admin, wrap(async (req, res) => {
  const { error } = await db.from("families").delete().eq("id", req.params.id);
  if (error) throw error;
  res.json({ ok: true });
}));

app.get("/api/families/:id/qr", admin, wrap(async (req, res) => {
  const { data: fam, error } = await db
    .from("families")
    .select("id, family_name, qr_token, qr_status")
    .eq("id", req.params.id)
    .single();
  if (error || !fam) return res.status(404).json({ error: "Family not found." });

  const qr = await getCachedQr(fam.qr_token);
  res.json({ id: fam.id, familyName: fam.family_name, qrStatus: fam.qr_status, qr });
}));

app.post("/api/families/:id/qr/regenerate", admin, wrap(async (req, res) => {
  const qrToken = newToken();
  const { data: fam, error } = await db
    .from("families")
    .update({ qr_token: qrToken, qr_status: "active" })
    .eq("id", req.params.id)
    .select("id, family_name, qr_status")
    .single();
  if (error || !fam) return res.status(404).json({ error: "Family not found." });

  const qr = await getCachedQr(qrToken);
  res.json({ id: fam.id, familyName: fam.family_name, qrStatus: fam.qr_status, qr });
}));

app.post("/api/families/:id/qr/revoke", admin, wrap(async (req, res) => {
  const { error } = await db
    .from("families")
    .update({ qr_status: "revoked" })
    .eq("id", req.params.id);
  if (error) throw error;
  res.json({ ok: true });
}));

// Guest management
const GUEST_COLS = "id, full_name, side, phone, email, table_id, seating_tables(number), invitations(id, reference, status), check_ins(checked_in_at)";
const shapeGuest = (g) => {
  const inv = one(g.invitations);
  return {
    id: g.id, name: g.full_name, side: g.side, phone: g.phone, email: g.email,
    tableId: g.table_id, table: one(g.seating_tables)?.number ?? null,
    invitation: inv ? { id: inv.id, reference: inv.reference, status: inv.status } : null,
    checkedInAt: one(g.check_ins)?.checked_in_at ?? null,
  };
};
const cleanGuest = (b = {}, partial = false) => {
  const out = {};
  if (!partial || "name" in b) {
    const n = String(b.name ?? "").trim();
    if (!n || n.length > 120) return { error: "Enter the guest’s name (up to 120 characters)." };
    out.full_name = n;
  }
  if (!partial || "side" in b) {
    if (b.side !== undefined && b.side !== "" && !["bride", "groom"].includes(b.side)) {
      return { error: "Invalid guest classification." };
    }
    out.side = b.side || "bride";
  }
  if ("phone" in b) {
    const p = String(b.phone ?? "").trim();
    if (p.length > 30) return { error: "Phone number is too long." };
    out.phone = p || null;
  }
  if ("email" in b) {
    const e = String(b.email ?? "").trim();
    if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { error: "Enter a valid email address." };
    out.email = e || null;
  }
  if ("tableId" in b) out.table_id = b.tableId || null;
  return { value: out };
};
const guestWriteError = (res, error) => {
  if (/table is full/i.test(error.message)) return res.status(409).json({ error: "That table is full. Choose another table." });
  throw error;
};

app.get("/api/guests", admin, wrap(async (_req, res) => {
  const { data, error } = await db.from("guests").select(GUEST_COLS).order("full_name").limit(1000);
  if (error) throw error;
  res.json(data.map(shapeGuest));
}));

app.post("/api/guests", admin, wrap(async (req, res) => {
  const { value, error: bad } = cleanGuest(req.body);
  if (bad) return res.status(400).json({ error: bad });
  const { data, error } = await db.from("guests").insert(value).select(GUEST_COLS).single();
  if (error) return guestWriteError(res, error);
  res.status(201).json(shapeGuest(data));
}));

app.patch("/api/guests/:id", admin, wrap(async (req, res) => {
  const { value, error: bad } = cleanGuest(req.body, true);
  if (bad) return res.status(400).json({ error: bad });
  const { data, error } = await db.from("guests").update(value).eq("id", req.params.id).select(GUEST_COLS).single();
  if (error) return guestWriteError(res, error);
  res.json(shapeGuest(data));
}));

// Deleting a guest also removes their invitation and any check-in (cascade)
app.delete("/api/guests/:id", admin, wrap(async (req, res) => {
  const { error } = await db.from("guests").delete().eq("id", req.params.id);
  if (error) throw error;
  res.json({ ok: true });
}));

// Seating summary: capacity and how many family members are seated at each table
app.get("/api/tables", admin, wrap(async (_req, res) => {
  const [{ data: tables, error: tErr }, { data: members, error: mErr }] = await Promise.all([
    db.from("seating_tables").select("id, number, label, capacity").order("number"),
    db.from("family_members").select("id, table_id").not("table_id", "is", null),
  ]);
  if (tErr) throw tErr;
  if (mErr) throw mErr;
  const counts = {};
  for (const m of members ?? []) {
    counts[m.table_id] = (counts[m.table_id] ?? 0) + 1;
  }
  res.json((tables ?? []).map((t) => ({
    id: t.id,
    number: t.number,
    label: t.label,
    capacity: t.capacity,
    seated: counts[t.id] ?? 0,
  })));
}));

// Assign or unassign table for individual members or an entire family (never modifies qr_token)
app.post("/api/table-allocations/assign", admin, wrap(async (req, res) => {
  const tableId = req.body?.tableId || null;
  const familyId = req.body?.familyId || null;
  const overrideCapacity = !!req.body?.overrideCapacity;
  let memberIds = Array.isArray(req.body?.memberIds) ? req.body.memberIds.filter(Boolean) : [];

  if (familyId && !memberIds.length) {
    const { data: fMembers, error: fmErr } = await db
      .from("family_members")
      .select("id")
      .eq("family_id", familyId);
    if (fmErr) throw fmErr;
    memberIds = (fMembers ?? []).map((m) => m.id);
  }

  if (!memberIds.length && !familyId) {
    return res.status(400).json({ error: "Select at least one guest or family to assign." });
  }

  let tableRow = null;
  if (tableId) {
    const { data: tbl, error: tblErr } = await db
      .from("seating_tables")
      .select("id, number, label, capacity")
      .eq("id", tableId)
      .single();
    if (tblErr || !tbl) return res.status(404).json({ error: "Table not found." });
    tableRow = tbl;

    if (!overrideCapacity && memberIds.length) {
      const { data: currentSeated, error: csErr } = await db
        .from("family_members")
        .select("id")
        .eq("table_id", tableId);
      if (csErr) throw csErr;
      const alreadyHere = new Set((currentSeated ?? []).map((m) => m.id));
      const netNew = memberIds.filter((id) => !alreadyHere.has(id)).length;
      const projected = alreadyHere.size + netNew;
      if (projected > tbl.capacity) {
        const available = Math.max(0, tbl.capacity - alreadyHere.size);
        return res.status(409).json({
          error: `Table ${tbl.number} only has ${available} seat${available === 1 ? "" : "s"} left (capacity ${tbl.capacity}).`,
          requiresOverride: true,
          available,
          requested: netNew,
        });
      }
    }
  }

  if (memberIds.length) {
    const { error: upErr } = await db
      .from("family_members")
      .update({ table_id: tableId })
      .in("id", memberIds);
    if (upErr) throw upErr;
  }

  if (familyId) {
    const { error: famUpErr } = await db
      .from("families")
      .update({
        table_id: tableId,
        table_number: tableRow ? String(tableRow.number) : null,
      })
      .eq("id", familyId);
    if (famUpErr) throw famUpErr;
  }

  res.json({ ok: true, tableId, tableNumber: tableRow ? String(tableRow.number) : null });
}));

// Table management
const cleanTable = (b = {}, partial = false) => {
  const out = {};
  if (!partial || "number" in b) {
    const n = Number(b.number);
    if (!Number.isInteger(n) || n < 1 || n > 999) return { error: "Table number must be a whole number from 1 to 999." };
    out.number = n;
  }
  if (!partial || "capacity" in b) {
    const c = Number(b.capacity);
    if (!Number.isInteger(c) || c < 1 || c > 100) return { error: "Seats must be a whole number from 1 to 100." };
    out.capacity = c;
  }
  if ("label" in b) {
    const l = String(b.label ?? "").trim();
    if (l.length > 40) return { error: "Label is too long. Use 40 characters or fewer." };
    out.label = l || null;
  }
  return { value: out };
};
const tableWriteError = (res, error) => {
  if (error.code === "23505") return res.status(409).json({ error: "That table number is already in use." });
  throw error;
};
const seatedAt = async (id) =>
  (await db.from("guests").select("id", { count: "exact", head: true }).eq("table_id", id)).count ?? 0;

app.post("/api/tables", admin, wrap(async (req, res) => {
  const { value, error: bad } = cleanTable(req.body);
  if (bad) return res.status(400).json({ error: bad });
  const { data, error } = await db.from("seating_tables").insert(value).select("id, number, label, capacity").single();
  if (error) return tableWriteError(res, error);
  res.status(201).json({ ...data, seated: 0 });
}));

app.patch("/api/tables/:id", admin, wrap(async (req, res) => {
  const { value, error: bad } = cleanTable(req.body, true);
  if (bad) return res.status(400).json({ error: bad });
  const seated = await seatedAt(req.params.id);
  if (value.capacity !== undefined && value.capacity < seated) {
    return res.status(409).json({ error: `${seated} guests are seated at this table. Move some of them before reducing the seats.` });
  }
  const { data, error } = await db.from("seating_tables").update(value).eq("id", req.params.id).select("id, number, label, capacity").single();
  if (error) return tableWriteError(res, error);
  res.json({ ...data, seated });
}));

// Guests seated at a deleted table are kept and become unassigned
app.delete("/api/tables/:id", admin, wrap(async (req, res) => {
  const { error } = await db.from("seating_tables").delete().eq("id", req.params.id);
  if (error) throw error;
  res.json({ ok: true });
}));

// Full attendance list for the administrator (family members)
app.get("/api/attendance", admin, wrap(async (_req, res) => {
  const { data, error } = await db
    .from("family_members")
    .select("id, full_name, checked_in_at, families(id, family_name), profiles(full_name)")
    .eq("attendance_status", "present")
    .order("checked_in_at", { ascending: false })
    .limit(1000);
  if (error) throw error;
  res.json((data ?? []).map((c) => ({
    id: c.id,
    checkedInAt: c.checked_in_at,
    name: c.full_name,
    familyId: one(c.families)?.id ?? null,
    familyName: one(c.families)?.family_name ?? "",
    usher: one(c.profiles)?.full_name ?? null,
  })));
}));

// Undo a mistaken check-in; the member can then be checked in again
app.delete("/api/check-ins/:id", admin, wrap(async (req, res) => {
  const { error } = await db
    .from("family_members")
    .update({ attendance_status: "absent", checked_in_at: null, checked_in_by: null })
    .eq("id", req.params.id);
  if (error) throw error;
  res.json({ ok: true });
}));

// Usher accounts (the administrator manages exactly two)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BAN_FOREVER = "876000h";
const okPassword = (p) => typeof p === "string" && p.length >= 10 && p.length <= 72;
const usherProfile = async (id) =>
  (await db.from("profiles").select("id, full_name").eq("id", id).eq("role", "usher").maybeSingle()).data;
const shapeUsher = (p, u) => ({
  id: p.id, name: p.full_name, email: u?.email ?? "",
  disabled: !!(u?.banned_until && new Date(u.banned_until) > new Date()),
});

app.get("/api/ushers", admin, wrap(async (_req, res) => {
  const { data: rows, error } = await db.from("profiles").select("id, full_name").eq("role", "usher").order("created_at");
  if (error) throw error;
  const users = await Promise.all(rows.map(async (r) => (await db.auth.admin.getUserById(r.id)).data?.user));
  res.json(rows.map((r, i) => shapeUsher(r, users[i])));
}));

app.post("/api/ushers", admin, wrap(async (req, res) => {
  const name = String(req.body?.name ?? "").trim();
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const password = req.body?.password;
  if (!name || name.length > 80) return res.status(400).json({ error: "Enter the usher’s name (up to 80 characters)." });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
  if (!okPassword(password)) return res.status(400).json({ error: "The password must be 10 to 72 characters." });
  const { count } = await db.from("profiles").select("id", { count: "exact", head: true }).eq("role", "usher");
  if ((count ?? 0) >= 2) return res.status(409).json({ error: "Both usher accounts already exist. Remove one to add another." });

  const { data, error } = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { must_change_password: true },
  });
  if (error) return res.status(409).json({ error: /already|registered/i.test(error.message) ? "That email is already registered." : error.message });
  const { error: profileError } = await db.from("profiles").insert({ id: data.user.id, full_name: name, role: "usher" });
  if (profileError) { // roll back so no orphan login is left behind
    await db.auth.admin.deleteUser(data.user.id);
    return res.status(409).json({ error: "Could not create the account. Only two ushers are allowed." });
  }
  res.status(201).json(shapeUsher({ id: data.user.id, full_name: name }, data.user));
}));

app.patch("/api/ushers/:id", admin, wrap(async (req, res) => {
  const p = await usherProfile(req.params.id);
  if (!p) return res.status(404).json({ error: "Usher not found." });
  const b = req.body ?? {};
  const name = "name" in b ? String(b.name ?? "").trim() : null;
  if (name !== null && (!name || name.length > 80)) return res.status(400).json({ error: "Enter the usher’s name (up to 80 characters)." });
  if (b.password && !okPassword(b.password)) return res.status(400).json({ error: "The password must be 10 to 72 characters." });

  if (name !== null) {
    const { error } = await db.from("profiles").update({ full_name: name }).eq("id", p.id);
    if (error) throw error;
  }
  const attrs = {};
  if (b.password) {
    attrs.password = b.password;
    attrs.user_metadata = { must_change_password: true };
  }
  if ("disabled" in b) attrs.ban_duration = b.disabled ? BAN_FOREVER : "none";
  if (Object.keys(attrs).length) {
    const { error } = await db.auth.admin.updateUserById(p.id, attrs);
    if (error) throw error;
  }
  const user = (await db.auth.admin.getUserById(p.id)).data?.user;
  const { data: fresh } = await db.from("profiles").select("id, full_name").eq("id", p.id).single();
  res.json(shapeUsher(fresh, user));
}));

// An usher who has recorded check-ins is kept for the attendance history and can only be disabled
app.delete("/api/ushers/:id", admin, wrap(async (req, res) => {
  const p = await usherProfile(req.params.id);
  if (!p) return res.status(404).json({ error: "Usher not found." });
  const { count } = await db.from("check_ins").select("id", { count: "exact", head: true }).eq("usher_id", p.id);
  if (count) return res.status(409).json({ error: `${p.full_name} has recorded ${count} check-ins, so the account cannot be removed. Disable it instead.` });
  const { error } = await db.auth.admin.deleteUser(p.id);
  if (error) throw error;
  res.json({ ok: true });
}));

// Wedding details (names, date, venue, time zone)
const validZone = (z) => { try { new Intl.DateTimeFormat("en", { timeZone: z }); return true; } catch { return false; } };

app.get("/api/settings", staff, wrap(async (_req, res) => {
  const s = await getSettings();
  res.json(s ? { brideName: s.bride_name, groomName: s.groom_name, eventDate: s.event_date, venue: s.venue, timezone: s.timezone } : null);
}));

app.put("/api/settings", admin, wrap(async (req, res) => {
  const b = req.body ?? {};
  const bride = String(b.brideName ?? "").trim(), groom = String(b.groomName ?? "").trim(), venue = String(b.venue ?? "").trim();
  const when = new Date(b.eventDate), zone = String(b.timezone ?? "").trim();
  if (!bride || bride.length > 80 || !groom || groom.length > 80) return res.status(400).json({ error: "Enter both names (up to 80 characters each)." });
  if (!venue || venue.length > 160) return res.status(400).json({ error: "Enter the venue (up to 160 characters)." });
  if (Number.isNaN(when.getTime())) return res.status(400).json({ error: "Enter a valid reception date and time." });
  if (!validZone(zone)) return res.status(400).json({ error: "Choose a valid time zone, for example Africa/Freetown." });
  const { error } = await db.from("wedding_settings").upsert(
    { id: true, bride_name: bride, groom_name: groom, event_date: when.toISOString(), venue, timezone: zone }, { onConflict: "id" });
  if (error) throw error;
  res.json({ ok: true });
}));

app.get("/", (_req, res) => res.json({ service: "Berchelle Reception API", status: "online", health: "/health" }));
app.get("/health", (_req, res) => res.json({ ok: true }));
app.listen(PORT, "0.0.0.0", () => console.log(`API listening on :${PORT}`));
