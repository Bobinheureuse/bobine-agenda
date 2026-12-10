// Récupère les ateliers à venir dans Acuity et écrit data/classes.json (sans aucune donnée de client).
import { writeFileSync } from "node:fs";

const USER = process.env.ACUITY_USER_ID || "37120918";
const KEY = process.env.ACUITY_API_KEY;
if (!KEY) { console.error("ACUITY_API_KEY manquante"); process.exit(1); }
const auth = "Basic " + Buffer.from(`${USER}:${KEY}`).toString("base64");
const API = "https://acuityscheduling.com/api/v1";
const get = async (p) => {
  const r = await fetch(API + p, { headers: { Authorization: auth } });
  if (!r.ok) throw new Error(`${p} -> ${r.status}`);
  return r.json();
};

const types = await get("/appointment-types");
const pub = new Map(types.filter(t => t.active && !t.private && t.type === "class").map(t => [t.id, t]));

const now = new Date();
const out = [];
for (let i = 0; i < 8; i++) { // mois courant + 7 mois
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
  const month = d.toISOString().slice(0, 7);
  const list = await get(`/availability/classes?month=${month}`);
  for (const c of list) {
    const t = pub.get(c.appointmentTypeID);
    if (!t) continue;
    if (new Date(c.time) < now) continue;
    out.push({
      id: c.id ?? null,
      start: c.time,
      end: c.endTime ?? null,
      name: c.name || t.name,
      typeId: c.appointmentTypeID,
      calendarId: c.calendarID,
      category: t.category || "",
      spots: c.slotsAvailable,
      total: c.slots,
      price: c.price ?? t.price ?? null,
      duration: c.duration ?? t.duration ?? null,
    });
  }
}
out.sort((a, b) => a.start.localeCompare(b.start));
writeFileSync("data/classes.json", JSON.stringify({ updated: new Date().toISOString(), classes: out }, null, 1));
console.log(`${out.length} ateliers écrits`);
