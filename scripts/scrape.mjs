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
  let idle = 0, last = -1;
  for (let i = 0; i < 120 && idle < 4; i++) {
    const n = await page.locator("button.btn").count();
    idle = n === last ? idle + 1 : 0;
    last = n;
    const more = page.getByRole("button", { name: /plus d.horaires/i }).first();
    if ((await more.isVisible().catch(() => false)) && (await more.isEnabled().catch(() => false))) {
      await more.click({ timeout: 5000 }).catch(() => {});
    }
    await page.waitForTimeout(1500);
  }
  const rows = await page.$$eval("li:has(button.btn)", lis => lis.map(li => ({
    label: li.querySelector("button.btn")?.getAttribute("aria-label") || "",
    time: li.querySelector("h3")?.textContent.trim() || "",
    name: li.querySelector("h4")?.textContent.trim() || "",
    meta: li.querySelector("h4 + p")?.textContent.replace(/ /g, " ").trim() || "",
    spots: li.innerText.match(/(\d+)\s+place/)?.[1] ?? null,
    img: li.querySelector("img")?.getAttribute("src") || "",
  })));
  console.log(group, 'lignes:', rows.length, 'boutons:', await page.locator('button.btn').count(), 'h3:', await page.locator('h3').count(), 'plus:', await page.getByRole('button',{name:/plus d.horaires/i}).count());
  console.log((await page.locator('body').innerText()).slice(0,600).replace(/\n+/g,' | '));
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
