// Lit la page publique de réservation Acuity (comme un visiteur) et écrit data/classes.json.
// Aucune donnée de client : uniquement nom, date, heure, prix, places restantes.
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const BASE = "https://bobinelyon.as.me/schedule/1270a6ce/";
const GROUPS = {
  adultes: ["Ateliers adultes", "Ateliers adultes textiles"],
  famille: ["Ateliers en famille (duo parent-enfants)"],
  noel: ["🎄 Les Ateliers de Noël adultes", "🎄 Les Ateliers de Noël kids"],
};
const MOIS = { janvier: 1, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, août: 8, septembre: 9, octobre: 10, novembre: 11, décembre: 12 };

const browser = await chromium.launch();
const ctx = await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" });
const seen = new Map();

for (const [group, cats] of Object.entries(GROUPS)) {
  const page = await ctx.newPage();
  await page.goto(BASE + "?" + cats.map(c => "categories[]=" + encodeURIComponent(c)).join("&"), { waitUntil: "networkidle" });
  const rows = [];
  const grab = async () => {
    const got = await page.$$eval("li:has(button.btn)", lis => lis.map(li => ({
      label: li.querySelector("button.btn")?.getAttribute("aria-label") || "",
      time: li.querySelector("h3")?.textContent.trim() || "",
      name: li.querySelector("h4")?.textContent.trim() || "",
      meta: li.querySelector("h4 + p")?.textContent.replace(/\u00a0/g, " ").trim() || "",
      spots: li.innerText.match(/(\d+)\s+place/)?.[1] ?? null,
      img: li.querySelector("img")?.getAttribute("src") || "",
    })));
    let fresh = 0;
    for (const r of got) { const k = r.label + r.time; if (!rows.some(x => x.label + x.time === k)) { rows.push(r); fresh++; } }
    return fresh;
  };
  // La liste est une fenêtre : on remonte au début, puis on avance en relevant chaque étape.
  for (let i = 0; i < 60; i++) {
    const prev = page.getByRole("button", { name: /horaires pr.c.dents/i }).first();
    if (!(await prev.isVisible().catch(() => false)) || !(await prev.isEnabled().catch(() => false))) break;
    await prev.click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(1200);
  }
  await grab();
  let idle = 0;
  for (let i = 0; i < 120 && idle < 3; i++) {
    const more = page.getByRole("button", { name: /plus d.horaires/i }).first();
    if ((await more.isVisible().catch(() => false)) && (await more.isEnabled().catch(() => false))) {
      await more.click({ timeout: 5000 }).catch(() => {});
    }
    await page.waitForTimeout(1500);
    idle = (await grab()) === 0 ? idle + 1 : 0;
  }
  console.log(group, 'lignes:', rows.length);
  for (const r of rows) {
    const d = r.label.match(/(\d{1,2}) (\p{L}+) (\d{4})$/u);
    if (!d || !MOIS[d[2]]) continue;
    const date = `${d[3]}-${String(MOIS[d[2]]).padStart(2, "0")}-${d[1].padStart(2, "0")}`;
    const typeId = r.img.match(/appointmentType-thumb-(\d+)/)?.[1] ?? null;
    const price = r.meta.match(/@ ([\d,]+)/)?.[1]?.replace(",", ".") ?? null;
    const duration = r.meta.split("@")[0].trim();
    const key = `${date}T${r.time}|${r.name}`;
    const prev = seen.get(key);
    if (prev) { if (!prev.groups.includes(group)) prev.groups.push(group); continue; }
    seen.set(key, {
      date, time: r.time, name: r.name, duration, price: price ? Number(price) : null,
      spots: r.spots === null ? 0 : Number(r.spots), typeId,
      groups: [group],
      url: typeId ? `https://app.acuityscheduling.com/schedule.php?owner=37120918&appointmentType=${typeId}` : BASE,
    });
  }
  await page.close();
}
await browser.close();

const classes = [...seen.values()].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
if (classes.length === 0) { console.error("Aucun atelier trouvé : on garde l'ancien fichier."); process.exit(1); }
writeFileSync("data/classes.json", JSON.stringify({ updated: new Date().toISOString(), classes }, null, 1));
console.log(`${classes.length} ateliers écrits`);
