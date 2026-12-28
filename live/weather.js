/* Your place and its weather. Nothing is sent anywhere until a place is chosen; after that only the city name (search)
   and its rounded coordinates (weather, every 10 minutes) go to open-meteo.com (free, no account).
   Weather.rain(desert) -> 0..1, Weather.gloom() -> 0..1 how grey the sky is, Weather.place -> {name,country,lat,lon} or null */
(function () {
"use strict";
const $ = i => document.getElementById(i), W = { place: null, now: null, mode: "live", failed: false };
try { const p = JSON.parse(localStorage.tankPlace || "null"); if (p && isFinite(p.lat) && isFinite(p.lon)) W.place = p; } catch { }
const TRY = { dry: { mm: 0, cloud: .1 }, rain: { mm: 3, cloud: .8 }, downpour: { mm: 14, cloud: 1 }, snow: { mm: 4, cloud: .9, snow: true } };
// W.kind: "always" = a cold tank, everything that falls is snow; "cold" = snow only when it freezes outside; "" = never snow
W.kind = ""; const modes = () => ["live", "dry", "rain", "downpour"].concat(W.kind === "cold" ? "snow" : []), modeName = m => W.kind === "always" && { rain: "Snow", downpour: "Heavy snow" }[m] || { live: "Live weather", dry: "Dry", rain: "Rain", downpour: "Downpour", snow: "Snow" }[m];
const get = async u => { const c = new AbortController, t = setTimeout(() => c.abort(), 12000); try { const r = await fetch(u, { signal: c.signal, referrerPolicy: "no-referrer", credentials: "omit" }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); } };
const state = () => W.mode === "live" ? W.now : TRY[W.mode];
// how hard it rains in the tank. Paludarium: from a drizzle up. Desert: only while it really pours outside, and then just a little.
W.amount = (s, desert) => { if (!s) return 0; if (desert) return s.mm >= 7.5 ? Math.min(.34, .16 + (s.mm - 7.5) * .012) : 0; return s.mm < .1 ? 0 : Math.min(1, .14 + s.mm / 11); };
W.rain = desert => W.amount(state(), desert);
W.freezing = () => { const s = state(); return !!s && (!!s.snow || s.temp <= 1); };
W.snowing = kind => kind === "always" || kind === "cold" && W.freezing();
W.gloom = () => { const s = state(); return s ? Math.min(1, Math.max(0, s.cloud - .35) / .65 * .7 + Math.min(.3, s.mm * .06)) : 0; };
const words = s => s.snow ? (s.mm >= 2.5 ? "heavy snow" : "snow") : s.mm >= 7.5 ? "heavy rain" : s.mm >= 2.5 ? "rain" : s.mm >= .1 ? "light rain" : s.cloud > .8 ? "overcast" : s.cloud > .4 ? "some clouds" : "clear";
// one quarter-hour reading; the weather code catches a downpour that the amount smooths away
W.read = j => { const c = j.current, k = +c.weather_code || 0, heavy = [65, 67, 82, 96, 99].includes(k), mm = Math.max(0, (+c.rain || 0) + (+c.showers || 0) + (+c.snowfall || 0) / .7) * 3600 / (+c.interval || 900); return { mm: heavy ? Math.max(mm, 8) : mm, cloud: (+c.cloud_cover || 0) / 100, snow: (+c.snowfall || 0) > 0, temp: c.temperature_2m }; };
async function refresh() {
  if (!W.place) return; const p = W.place;
  try { const j = await get(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(2)}&longitude=${p.lon.toFixed(2)}&current=rain,showers,snowfall,weather_code,cloud_cover,temperature_2m`); if (p !== W.place) return; W.now = W.read(j); W.failed = false; W.at = Date.now(); }
  catch { W.failed = true; if (Date.now() - (W.at || 0) > 36e5) W.now = null; }   // after an hour without news: dry
  label();
}
function label() { const b = $("where"); if (!b) return; b.textContent = !W.place ? "Set location" : W.place.name + (W.now ? `, ${words(W.now)}` : W.failed ? ", no weather right now" : ""); $("sky").textContent = modeName(W.mode); }
W.find = async (country, city) => { const j = await get(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=30&language=en&format=json`), q = country.trim().toLowerCase(); return (j.results || []).filter(r => !q || (r.country || "").toLowerCase().includes(q) || (r.country_code || "").toLowerCase() === q).slice(0, 6); };
W.set = r => { W.place = { name: r.name, country: r.country || "", lat: r.latitude, lon: r.longitude }; localStorage.tankPlace = JSON.stringify(W.place); W.now = null; label(); refresh(); W.changed && W.changed(); };
W.start = onChange => {
  W.changed = onChange; const box = $("place"), list = $("found"), note = $("note"), show = on => { box.hidden = !on; if (on) { $("country").value = W.place ? W.place.country : ""; $("city").value = W.place ? W.place.name : ""; list.replaceChildren(); note.textContent = "The city name goes to open-meteo.com to look up its position and weather."; $("country").focus(); } };
  $("where").onclick = () => show(box.hidden); $("cancel").onclick = () => show(false); addEventListener("keydown", e => { if (e.key === "Escape") show(false); });
  $("sky").onclick = () => { const l = modes(); W.mode = l[(l.indexOf(W.mode) + 1) % l.length]; label(); };
  box.onsubmit = async e => { e.preventDefault(); const c = $("city").value.trim(); if (!c) { note.textContent = "Type a city first."; return; } list.replaceChildren(); note.textContent = "Searching";
    try { const r = await W.find($("country").value, c); note.textContent = r.length ? "Pick your place:" : "Nothing found. Check the spelling, or leave the country empty.";
      for (const p of r) { const b = document.createElement("button"); b.type = "button"; b.textContent = [p.name, p.admin1, p.country].filter(Boolean).join(", "); b.onclick = () => { W.set(p); show(false); }; list.append(b); } }
    catch { note.textContent = "No connection to the weather service. Try again in a moment."; } };
  label(); refresh(); setInterval(refresh, 6e5); addEventListener("online", refresh);
};
window.Weather = W;
})();
