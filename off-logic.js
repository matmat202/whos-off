// Who's Off — the page's pure logic. No DOM; imported by app.js and the test.
// Dates are 'YYYY-MM-DD' strings throughout and arithmetic is done in UTC, so a day is
// a day in every timezone and across daylight-saving changes.

const DAY = 86400000;
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WD_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MON_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const NOTES = {
  UA: 'Ukraine has suspended public holidays under martial law, in force since February 2022.',
};

export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toISO(fromISO(s)) === s;
export const fromISO = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
export const toISO = (t) => new Date(t).toISOString().slice(0, 10);
export const addDays = (s, k) => toISO(fromISO(s) + k * DAY);
export const daysBetween = (a, b) => Math.round((fromISO(b) - fromISO(a)) / DAY);
// Monday = 0, as Python's weekday() and the data's weekend lists
export const weekday = (s) => (new Date(fromISO(s)).getUTCDay() + 6) % 7;

export function localToday(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function fmtDate(s, long = false) {
  const t = new Date(fromISO(s));
  return long
    ? `${WD_LONG[weekday(s)]} ${t.getUTCDate()} ${MON_LONG[t.getUTCMonth()]} ${t.getUTCFullYear()}`
    : `${WD[weekday(s)]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]}`;
}
export const fmtShortDay = (s) => ({ wd: WD[weekday(s)], d: new Date(fromISO(s)).getUTCDate() });

export function inWords(n) {
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

// Regional-indicator letters: 'DE' -> the German flag on systems that draw flags.
export const flag = (cc) => String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)));

export function range(data) {
  return { first: `${data.years[0]}-01-01`, last: `${data.years[data.years.length - 1]}-12-31` };
}
export const inRange = (data, s) => isDate(s) && s >= range(data).first && s <= range(data).last;
export const clampDate = (data, s) => {
  const { first, last } = range(data);
  return s < first ? first : s > last ? last : s;
};

// date -> [{cc, name, subs}] — built once per page load
export function index(data) {
  const by = new Map();
  for (const [cc, rows] of Object.entries(data.h)) {
    for (const [d, name, subs] of rows) {
      if (!by.has(d)) by.set(d, []);
      by.get(d).push({ cc, name, subs });
    }
  }
  return by;
}

export const countryName = (data, cc) => (data.countries[cc] ? data.countries[cc][0] : cc);
export const subName = (data, cc, s) => (data.sub[cc] && data.sub[cc][s]) || s;

export function regionsLabel(names, max = 3) {
  if (names.length <= max) return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}

// A pinned country's regional day in one line. Past three places a count says more than a
// list does — "in 6 regions" answers "can I call Germany"; "Bavaria, Hesse and 4 more" less so.
export function regionalLine(x) {
  const where = x.subs.length > 3 ? `${x.regions || x.subs.length} regions` : regionsLabel(x.subs);
  return `${x.name}${x.more ? ` and ${x.more} other ${x.more === 1 ? 'holiday' : 'holidays'}` : ''}, in ${where}`;
}

const byCountry = (data) => (a, b) => countryName(data, a.cc).localeCompare(countryName(data, b.cc), 'en');

// Everything the day view shows.
export function on(data, idx, s) {
  const rows = idx.get(s) || [];
  const nat = new Map(), reg = [];
  for (const r of rows) {
    if (!r.subs) {
      // two national holidays on one day are one entry for the country
      if (nat.has(r.cc)) nat.get(r.cc).name += ` · ${r.name}`;
      else nat.set(r.cc, { cc: r.cc, name: r.name });
    }
  }
  for (const r of rows) {
    if (r.subs && !nat.has(r.cc)) reg.push({ cc: r.cc, name: r.name, subs: r.subs.map((x) => subName(data, r.cc, x)) });
  }
  const national = [...nat.values()].sort(byCountry(data));
  reg.sort(byCountry(data));
  const w = weekday(s), satSun = w >= 5;
  // A weekend day the government has made a working day (a make-up day) is not off.
  const makeup = Object.keys(data.work || {}).filter((cc) => data.work[cc].includes(s));
  const off = (cc, wk) => wk.includes(w) && !makeup.includes(cc);
  // Saturday and Sunday are the common weekend; name the exceptions either way.
  const odd = Object.entries(data.countries)
    .filter(([cc, [, wk]]) => off(cc, wk) !== satSun)
    .map(([cc]) => cc)
    .sort((a, b) => countryName(data, a).localeCompare(countryName(data, b), 'en'));
  return { national, regional: reg, weekend: satSun ? [] : odd, working: satSun ? odd : [], makeup: makeup.sort() };
}

export const nationalCount = (data, idx, s) => on(data, idx, s).national.length;

// A region's row on a date the whole country is already off is not a second day off. It
// is the region's own name for the same day (California's Presidents' Day is the federal
// Washington's Birthday; 13 states name it 13 ways), or the nationwide name joined to a
// local one ('Liberation Day; Saint Mark's Day' in Venice). What it adds is the name:
// the nationwide names are cut out of it, and '' means it adds nothing.
export const localName = (name, natNames) => String(name).split('; ').filter((p) => !natNames.includes(p)).join('; ');
// The dates a country is off nationwide.
const nationalDates = (rows) => new Set(rows.filter((x) => !x[2]).map((x) => x[0]));

// A country's holidays from `from` onward (national and regional), at most n. `codes` is
// the raw subdivision list beside `subs`' names, so a region can be matched by its code.
// A regional row on a nationwide date rides on that date's first nationwide row as `aka`
// ({name, subs, codes}: the region's own name for it) instead of standing as a row.
export function upcoming(data, cc, from, n = Infinity) {
  const out = [], nat = new Map();
  for (const [d, name, subs] of data.h[cc] || []) {
    if (d < from) continue;
    if (subs && nat.has(d)) {
      const t = nat.get(d), alias = localName(name, t.names);
      if (alias) (t.row.aka ||= []).push({ name: alias, subs: subs.map((x) => subName(data, cc, x)), codes: subs });
      continue;
    }
    if (!subs) { if (nat.has(d)) nat.get(d).names.push(name); else nat.set(d, { row: null, names: [name] }); }
    out.push({ date: d, name, subs: subs ? subs.map((x) => subName(data, cc, x)) : null, codes: subs, away: daysBetween(from, d) });
    if (!subs && !nat.get(d).row) nat.get(d).row = out[out.length - 1];
    if (out.length >= n) break;
  }
  return out;
}
// --- one region of a country -------------------------------------------------------------
// A region's calendar is the nationwide one plus every regional day whose list holds its
// code. Each list was built from that subdivision's own calendar, so a city the library
// files on its own (Augsburg) carries its region's days as well as its own.
export const isRegion = (data, cc, r) => !!(r && data.sub[cc] && Object.hasOwn(data.sub[cc], r));
export const inRegion = (subs, r) => !subs || (!!r && subs.includes(r));
// The picker's choices, by name: [[code, name], ...]; empty for a country with none.
// A region's code as the user wrote it, matched as written first (Augsburg), then
// upper-cased (by -> BY); null for no country or no such region.
export const matchRegion = (data, cc, r) => !cc ? null : isRegion(data, cc, r) ? r : isRegion(data, cc, (r || '').toUpperCase()) ? r.toUpperCase() : null;
export const regions = (data, cc) => Object.entries(data.sub[cc] || {}).sort((a, b) => a[1].localeCompare(b[1], 'en') || (a[0] < b[0] ? -1 : 1));
// The next day off: nationwide, or — given a region — nationwide or in that region.
export const nextNational = (data, cc, from, r = null) => upcoming(data, cc, from).find((x) => inRegion(x.codes, r)) || null;

// Long weekends: every run of 3+ days off (weekend + nationwide holidays, minus make-up
// working days) that contains a holiday, and every single working day that, taken off,
// joins off days into 4+ in a row. Runs that touch either end of the data are dropped,
// since the days past it are unknown. Items end on or after `from`, sorted by start.
// Given a region r, that region's own holidays count as off days too.
export function breaks(data, cc, from, r = null) {
  const c = data.countries[cc];
  if (!c) return [];
  const wk = c[1], work = new Set((data.work || {})[cc] || []);
  const hol = new Set((data.h[cc] || []).filter((x) => inRegion(x[2], r)).map((x) => x[0]));
  const { first, last } = range(data);
  const off = (s) => !work.has(s) && (wk.includes(weekday(s)) || hol.has(s));
  const n = daysBetween(first, last) + 1;
  const day = (i) => addDays(first, i), isOff = [];
  for (let i = 0; i < n; i++) isOff.push(off(day(i)));
  // start and end index of the off run through i
  const runAt = (i) => { let a = i, b = i; while (a > 0 && isOff[a - 1]) a--; while (b < n - 1 && isOff[b + 1]) b++; return [a, b]; };
  const hasHol = (a, b) => { for (let i = a; i <= b; i++) if (hol.has(day(i))) return true; return false; };
  const out = [];
  for (let i = 0; i < n; i++) {
    if (isOff[i] && (i === 0 || !isOff[i - 1])) {
      const [a, b] = runAt(i);
      if (b - a + 1 >= 3 && a > 0 && b < n - 1 && hasHol(a, b)) out.push({ start: day(a), end: day(b), days: b - a + 1, leave: null });
    }
    if (!isOff[i] && i > 0 && i < n - 1 && isOff[i - 1] && isOff[i + 1]) {
      const [a] = runAt(i - 1), [, b] = runAt(i + 1);
      if (b - a + 1 >= 4 && a > 0 && b < n - 1 && hasHol(a, b)) out.push({ start: day(a), end: day(b), days: b - a + 1, leave: day(i) });
    }
  }
  return out.filter((x) => x.end >= from).sort((x, y) => (x.start < y.start ? -1 : x.start > y.start ? 1 : (x.leave ? 1 : 0) - (y.leave ? 1 : 0)));
}

// Country search: exact code, then name prefix, then a word prefix, then substring.
export function findCountries(data, q, n = 8) {
  const t = q.trim().toLowerCase();
  if (!t) return [];
  const all = Object.entries(data.countries).map(([cc, [name]]) => ({ cc, name, l: name.toLowerCase() }));
  const score = (c) => (c.cc.toLowerCase() === t ? 0 : c.l.startsWith(t) ? 1
    : c.l.split(/[\s-]+/).some((w) => w.startsWith(t)) ? 2 : c.l.includes(t) ? 3 : 9);
  return all.map((c) => ({ ...c, s: score(c) })).filter((c) => c.s < 9)
    .sort((a, b) => a.s - b.s || a.name.localeCompare(b.name, 'en')).slice(0, n).map(({ cc, name }) => ({ cc, name }));
}

// The year a country's card lists: the one asked for, if the data has it, else the
// selected date's — unless the country (cc) has no nationwide holiday left in it, when
// a card of nothing but "past" rows is worse than next year's, if the data has that.
export function cardYear(data, date, year, cc) {
  const ys = data.years.map(String);
  if (ys.includes(String(year))) return String(year);
  const y = date.slice(0, 4), after = String(+y + 1);
  if (!cc) return y;
  const nx = nextNational(data, cc, date);
  return nx && nx.date.startsWith(after + '-') ? after : y;
}
export const yearHolidays = (data, cc, year) => upcoming(data, cc, `${year}-01-01`).filter((x) => x.date.startsWith(`${year}-`));

// With data, the year is written when it differs from the card's own default for that
// country (cardYear with no ask); without, when it differs from the date's year.
export function encodeState({ date, cc, year, shared, region }, today, data) {
  const p = new URLSearchParams();
  if (date && date !== today) p.set('d', date);
  if (cc) p.set('c', cc);
  if (cc && region) p.set('r', region);
  // written only when it differs from the date's year, so plain links stay plain
  const dflt = data ? cardYear(data, date || today, null, cc) : (date || today).slice(0, 4);
  if (cc && year && String(year) !== dflt) p.set('y', String(year));
  // a shared list rides along in every link until it is saved or put away
  if (shared && shared.length) p.set('p', shared.join(','));
  const q = p.toString().replace(/%2C/g, ',').replace(/%3A/g, ':');
  return q ? '?' + q : '';
}
export function decodeState(search, data, today) {
  const p = new URLSearchParams(search);
  const d = p.get('d'), c = (p.get('c') || '').toUpperCase(), y = p.get('y'), r = p.get('r');
  const date = d && inRange(data, d) ? d : clampDate(data, today);
  const cc = data.countries[c] ? c : null;
  const shared = parsePins(p.get('p'), data);
  const region = matchRegion(data, cc, r);
  return { date, cc, year: cc && data.years.map(String).includes(y) && y !== cardYear(data, date, null, cc) ? y : null, shared: shared.length ? shared : null, region };
}
// The link that shows someone else your list: today, no country open, just ?p=.
export const shareQuery = (pins) => (pins.length ? '?p=' + pins.map((x) => encodeURIComponent(x).replace(/%3A/g, ':')).join(',') : '');
// A shared list that is the same as yours (same codes, same order) is just yours.
export const sharedDiffers = (shared, pins) => !!shared && shared.join() !== pins.join();
// A link naming a country is a link to that country, but its card sits under the whole day
// list: on a phone, 46px of it showed (2026-12-11). Such a link opens scrolled to the card.
// A shared list keeps the top, since the list is what that link was sent for.
export const landOnCountry = (st) => !!st.cc && !st.shared;

// A day list folds when it is long: on 25 Dec, 200 rows put the country box 11,966px down
// a phone (measured 2026-12-14). Up to FOLD_AT rows show whole; past it, the first FOLD_KEEP
// show and one button says how many more. Opened, it shows every row.
export const FOLD_AT = 24, FOLD_KEEP = 12;
export const foldList = (list, open) => (open || list.length <= FOLD_AT ? { shown: list, more: 0 } : { shown: list.slice(0, FOLD_KEEP), more: list.length - FOLD_KEEP });

// --- your countries: a short list pinned in localStorage --------------------------------
// A pin is a country, or a country and the one region that is yours: 'US' or 'DE:BY'. Pins
// stored before regions ('DE') read as they always did. One pin per country.
export const pinOf = (pin) => { const s = String(pin), i = s.indexOf(':'); return i < 0 ? [s, null] : [s.slice(0, i), s.slice(i + 1)]; };
export const pinCC = (pin) => pinOf(pin)[0];
export const makePin = (cc, r) => (r ? `${cc}:${r}` : cc);
export const findPin = (pins, cc) => pins.find((x) => pinCC(x) === cc) || null;
// { DE: 'BY' } for the pins that carry a region — the calendar file's `regionOf`.
export const pinRegions = (pins) => Object.fromEntries(pins.map(pinOf).filter(([, r]) => r));
// The stored value is the user's, so read it defensively: JSON array or "US,GB", unknown
// codes dropped, a region the country lacks dropped (the country kept), duplicates
// dropped, order kept, at most MAX_PINS.
export const MAX_PINS = 20;
export function parsePins(raw, data) {
  let list = [];
  try { list = JSON.parse(raw); } catch { list = String(raw || '').split(','); }
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const x of list) {
    const [c, r] = pinOf(String(x).trim()), cc = c.trim().toUpperCase();
    if (data.countries[cc] && !findPin(out, cc)) out.push(makePin(cc, matchRegion(data, cc, r && r.trim())));
    if (out.length >= MAX_PINS) break;
  }
  return out;
}
export const togglePin = (pins, cc, r = null) => (findPin(pins, cc) ? pins.filter((x) => pinCC(x) !== cc) : [...pins, makePin(cc, r)].slice(0, MAX_PINS));
// A pinned country's region follows the card's picker; an unpinned country is left alone.
export const setPinRegion = (pins, cc, r) => pins.map((x) => (pinCC(x) === cc ? makePin(cc, r) : x));

// One pin's day: a nationwide holiday, or one in the pin's own region, beats the weekend;
// the weekend beats another region's holiday (everyone is off anyway), and a make-up day
// is a working weekend day. `local`: off only because of the pin's region.
export function dayFor(data, idx, pin, s) {
  const [cc, r] = pinOf(pin), rg = isRegion(data, cc, r) ? r : null;
  const rows = (idx.get(s) || []).filter((r) => r.cc === cc);
  // the region's name for a nationwide day is the same day: the nationwide name leads alone
  const nat = rows.filter((r) => !r.subs), own = rows.filter((r) => r.subs && rg && r.subs.includes(rg));
  const next = nextNational(data, cc, addDays(s, 1), rg);
  if (nat.length || own.length) return { cc, kind: 'holiday', name: [...new Set((nat.length ? nat : own).map((r) => r.name))].join(' · '), next, ...(nat.length ? {} : { local: true }) };
  const w = weekday(s), makeup = ((data.work || {})[cc] || []).includes(s);
  if (data.countries[cc][1].includes(w) && !makeup) return { cc, kind: 'weekend', next };
  if (makeup) return { cc, kind: 'makeup', next };
  // Every regional row, not the first: the day after Thanksgiving is eight US holidays in
  // sixteen states, and the first row alone said "in Maryland". The widest one leads.
  const reg = rows.filter((r) => r.subs).sort((a, b) => b.subs.length - a.subs.length);
  if (reg.length) {
    const codes = [...new Set(reg.flatMap((r) => r.subs))];
    const more = new Set(reg.map((r) => r.name)).size - 1;
    // `regions` counts real subdivision codes only: the library files a few cities beside
    // their region (Augsburg in Bavaria, Barcelona in Catalonia), and counting those says
    // Corpus Christi is off in 7 German states when it is 6.
    const regions = codes.filter((x) => /^[A-Z0-9]{1,3}$/.test(x)).length;
    return { cc, kind: 'regional', name: reg[0].name, more, subs: codes.map((x) => subName(data, cc, x)), regions, next };
  }
  return { cc, kind: 'working', next };
}
// How many pinned countries have a nationwide holiday on s (the strip's marker).
export const pinsOff = (data, idx, pins, s) => pins.filter((p) => dayFor(data, idx, p, s).kind === 'holiday').length;
// Which of pins are off only in some regions on s: the clear day treats them as working,
// so the line saying so must name them.
export const partOff = (data, idx, pins, s) => pins.filter((p) => dayFor(data, idx, p, s).kind === 'regional').map(pinCC);
// The first day from s (inclusive) on which none of pins has a holiday or weekend — the
// day for the call. Regional holidays and make-up days count as worked. null: none in range.
export function clearDay(data, idx, pins, s) {
  const { last } = range(data);
  for (let d = s; d <= last; d = addDays(d, 1)) {
    if (pins.every((p) => { const k = dayFor(data, idx, p, d).kind; return k !== 'holiday' && k !== 'weekend'; })) return d;
  }
  return null;
}

// The days ahead on which some of pins lose a working day: a nationwide holiday, or one in
// the pin's own region, not on that country's weekend (a Saturday Christmas costs nobody a
// call). From the day after s, at most n days, no further than `horizon` days. The per-pin
// "next:" names one holiday each; this is the list that shows Boxing Day behind Christmas.
// Each: { date, who: [{ cc, name, local? }] }, who in list order.
export function offAhead(data, idx, pins, s, n = 5, horizon = 62) {
  const { last } = range(data), out = [];
  const end = addDays(s, horizon) < last ? addDays(s, horizon) : last;
  for (let d = addDays(s, 1); d <= end && out.length < n; d = addDays(d, 1)) {
    const here = new Set((idx.get(d) || []).map((r) => r.cc)), w = weekday(d);
    const who = pins.filter((p) => here.has(pinCC(p))).map((p) => dayFor(data, idx, p, d))
      .filter((x) => x.kind === 'holiday' && !data.countries[x.cc][1].includes(w));
    if (who.length) out.push({ date: d, who: who.map(({ cc, name, local }) => ({ cc, name, ...(local ? { local: true } : {}) })) });
  }
  return out;
}

// --- calendar export (.ics, RFC 5545) ----------------------------------------------------
// Every nationwide holiday of the listed countries, through all shipped years, as all-day
// events a calendar app can subscribe to by import. Regional ones are left out — a country
// like the US would bury its 11 national days under 200 state ones — except those of the one
// region a country's card has picked (`regionOf`). Events are TRANSPARENT,
// so a holiday abroad never marks you busy. Countries with a NOTE are skipped. `stamp` is the DTSTAMP, 'YYYYMMDDTHHMMSSZ'.
// TEXT escapes (RFC 5545 3.3.11). It was once '\;' — which JavaScript reads as a bare ';' —
// so 152 names (Argentina joins two holidays with '; ') went out unescaped.
export const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
// Lines longer than 75 octets fold onto continuation lines that start with one space. Cut
// on code points, never inside one: names here run to 127 bytes, some of them non-ASCII.
export function icsFold(line) {
  const enc = new TextEncoder(), out = [];
  let cur = '', n = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (n + b > 75) { out.push(cur); cur = ' '; n = 1; }
    cur += ch; n += b;
  }
  out.push(cur);
  return out.join('\r\n');
}
// A UID that survives a rebuild, so importing the file again updates rather than doubles.
const uidHash = (s) => { let x = 5381; for (const ch of s) x = ((x * 33) ^ ch.codePointAt(0)) >>> 0; return x.toString(36); };
// `regionOf` maps a country to one region whose own days ride along: { DE: 'BY' }.
const placeName = (data, cc, regionOf) => isRegion(data, cc, regionOf[cc]) ? `${countryName(data, cc)} (${subName(data, cc, regionOf[cc])})` : countryName(data, cc);
export const icsName = (data, ccs, regionOf = {}) => ccs.length === 1 ? `${placeName(data, ccs[0], regionOf)} public holidays`
  : `Public holidays: ${regionsLabel(ccs.map((cc) => countryName(data, cc)), 3)}`;
export const icsFile = (ccs, regionOf = {}) => `whos-off-${ccs.slice(0, 4).map((cc) => regionOf[cc] ? `${cc}-${String(regionOf[cc]).replace(/[^A-Za-z0-9]+/g, '')}` : cc).join('-')}${ccs.length > 4 ? `-and-${ccs.length - 4}-more` : ''}.ics`;
export function toICS(data, ccs, stamp, url = 'https://matmat202.github.io/whos-off/', regionOf = {}) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//matmat202//Whos Off//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsText(icsName(data, ccs, regionOf))}`];
  for (const cc of ccs) {
    if (NOTES[cc]) continue; // Ukraine: its holidays are suspended, so a list of them would mislead
    const name = countryName(data, cc), r = isRegion(data, cc, regionOf[cc]) ? regionOf[cc] : null;
    const rows = data.h[cc] || [], natOn = nationalDates(rows), aka = new Map();
    // the region's own row on a nationwide date is one day, so one event: its name goes in
    // the nationwide event's description (two events on 16 Feb was a California file's lot)
    for (const [d, hol, subs] of rows) {
      if (!subs || !natOn.has(d) || !inRegion(subs, r)) continue;
      const alias = localName(hol, rows.filter((x) => x[0] === d && !x[2]).map((x) => x[1]));
      if (alias) aka.set(d, alias);
    }
    for (const [d, hol, subs] of rows) {
      if (!inRegion(subs, r) || (subs && natOn.has(d))) continue;
      const known = !subs && aka.has(d) ? ` In ${subName(data, cc, r)}: ${aka.get(d)}.` : '';
      if (known) aka.delete(d); // on the date's first nationwide event only
      const where = (subs ? `in ${name}, in ${subName(data, cc, r)} (not nationwide)` : `in ${name}, nationwide`) + '.' + known;
      L.push('BEGIN:VEVENT', `UID:${d}-${cc}-${uidHash(hol)}@whos-off`, `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${d.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(d, 1).replace(/-/g, '')}`,
        `SUMMARY:${icsText(`${subs ? placeName(data, cc, regionOf) : name}: ${hol}`)}`,
        `DESCRIPTION:${icsText(`Public holiday ${where}${/estimated/.test(hol) ? ' Estimated: it depends on a moon sighting and can move by a day.' : ''} From Who's Off, ${url} (holidays library ${data.version}).`)}`,
        'TRANSP:TRANSPARENT', 'END:VEVENT');
    }
  }
  L.push('END:VCALENDAR');
  return L.map(icsFold).join('\r\n') + '\r\n';
}
