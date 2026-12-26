// node site/off-logic.test.mjs — the page's pure logic, plus the shipped data checked
// against facts read straight out of the `holidays` library. Exit 1 on any failure.
//   test/plant.sh   # mutates a copy of the logic; each mutant must FAIL this suite
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const L = await import(process.env.LOGIC ? pathToFileURL(process.env.LOGIC).href : './off-logic.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log(`FAIL ${name} ${extra}`); } };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);

// Walk a date range WITHOUT letting the unit under test decide when to stop. Three driver
// loops below used to advance with `L.addDays` and terminate on `d <= to`, so when a date
// primitive is the thing mutated, the loop's own exit condition is the mutant: addDays that
// steps backwards (fromISO's month off by one) never reaches `to` and the suite HANGS. It
// had already printed 17 FAIL lines by then -- the detection was never the problem, the
// report was: `bin/mutate` sees only a timeout and scores such a mutant UNSCORED, which
// mutwatch counts as a FLOOR rather than a kill (7 of off-logic's 10 clock-hits, 2026-12-26).
// The bound THROWS and never truncates: a silent `break` here would quietly shorten `days`
// and weaken every check built on it. 50000 is ~137 years against the data's 2.
const walk = (from, to, cap = 50000) => {
  const out = [];
  for (let d = from, g = 0; d <= to; d = L.addDays(d, 1)) {
    if (++g > cap) throw new Error(`addDays is not advancing: ${from}..${to} still at ${d} after ${cap} steps`);
    out.push(d);
  }
  return out;
};

// --- dates -----------------------------------------------------------------------------
eq('weekday, Monday = 0', ['2026-10-26', '2026-10-31', '2026-11-01'].map(L.weekday), [0, 5, 6]);
eq('add days across a month and a year', [L.addDays('2026-10-31', 1), L.addDays('2026-12-31', 1), L.addDays('2026-03-01', -1)],
  ['2026-11-01', '2027-01-01', '2026-02-28']);
eq('days between, both ways', [L.daysBetween('2026-10-26', '2026-12-25'), L.daysBetween('2026-12-25', '2026-10-26')], [60, -60]);
eq('across a DST change is still one day', L.addDays('2026-03-08', 1), '2026-03-09');
eq('a real date passes, a fake one fails', ['2026-02-28', '2026-02-29', '2026-13-01', '26-1-1', 'x'].map(L.isDate), [true, false, false, false, false]);
eq('local today', L.localToday(new Date(2026, 9, 26, 23, 30)), '2026-10-26');
eq('dates format', [L.fmtDate('2026-10-26'), L.fmtDate('2026-12-25', true)], ['Mon 26 Oct', 'Friday 25 December 2026']);
eq('in words', [0, 1, -1, 60, -3].map(L.inWords), ['today', 'tomorrow', 'yesterday', 'in 60 days', '3 days ago']);
eq('flags', [L.flag('DE'), L.flag('jp')], ['🇩🇪', '🇯🇵']);
eq('regions label', [L.regionsLabel(['A']), L.regionsLabel(['A', 'B']), L.regionsLabel(['A', 'B', 'C']), L.regionsLabel(['A', 'B', 'C', 'D', 'E'])],
  ['A', 'A and B', 'A, B and C', 'A, B, C and 2 more']);

// --- a made-up world -------------------------------------------------------------------
const fake = {
  years: [2026],
  countries: { AA: ['Alpha', [5, 6]], BB: ['Bravo', [4, 5]], CC: ['Charlie', [5, 6]], DD: ['Delta', [6]] },
  sub: { CC: { N: 'North', S: 'South' } },
  h: {
    AA: [['2026-05-01', 'Labour Day', null], ['2026-05-01', 'Saint Day', null], ['2026-06-01', 'June Day', null]],
    BB: [['2026-05-01', 'Workers Day', null]],
    CC: [['2026-05-01', 'Northern Day', ['N', 'S']], ['2026-05-02', 'South Day', ['S']], ['2026-07-01', 'Charlie Day', null]],
    DD: [],
  },
  work: { AA: ['2026-05-02'], BB: ['2026-05-08'] },
};
const fi = L.index(fake);
{
  const o = L.on(fake, fi, '2026-05-01'); // a Friday
  eq('national holidays, by country name', o.national.map((x) => x.cc), ['AA', 'BB']);
  eq('two on one day become one entry', o.national[0].name, 'Labour Day · Saint Day');
  eq('regional names its subdivisions', o.regional, [{ cc: 'CC', name: 'Northern Day', subs: ['North', 'South'] }]);
  eq('on a Friday, the Friday-weekend countries', o.weekend, ['BB']);
  eq('no working-weekend list on a weekday', o.working, []);
  const sat = L.on(fake, fi, '2026-05-02');
  eq('no weekend list on a Saturday', sat.weekend, []);
  eq('a Sunday is a working day where the weekend is Fri–Sat', L.on(fake, fi, '2026-05-03').working, ['BB']);
  eq('a Saturday is a working day where the weekend is Sunday only, or it is a make-up day', sat.working, ['AA', 'DD']);
  eq('the make-up day is named as one', sat.makeup, ['AA']);
  eq('a make-up Friday drops out of the weekend list', L.on(fake, fi, '2026-05-08').weekend, []);
  eq('a make-up day counts only on its date', [L.on(fake, fi, '2026-05-09').working, L.on(fake, fi, '2026-05-09').makeup, L.on(fake, fi, '2026-05-15').weekend], [['DD'], [], ['BB']]);
  eq('no make-up data, no make-up days', L.on({ ...fake, work: undefined }, fi, '2026-05-02').working, ['DD']);
  eq('an empty day is empty', L.on(fake, fi, '2026-05-05').national, []);
}
eq('upcoming from a date, with distance', L.upcoming(fake, 'CC', '2026-05-02'),
  [{ date: '2026-05-02', name: 'South Day', subs: ['South'], codes: ['S'], away: 0 }, { date: '2026-07-01', name: 'Charlie Day', subs: null, codes: null, away: 60 }]);
eq('next national skips regional ones', L.nextNational(fake, 'CC', '2026-04-01').date, '2026-07-01');
eq('no next for a country with none', L.nextNational(fake, 'DD', '2026-01-01'), null);
eq('search: code, prefix, word, substring', L.findCountries(fake, 'bb').map((c) => c.cc), ['BB']);
eq('search by name prefix', L.findCountries(fake, 'char').map((c) => c.cc), ['CC']);
eq('search by substring', L.findCountries(fake, 'lt').map((c) => c.cc), ['DD']);
eq('upcoming stops at n', L.upcoming(fake, 'AA', '2026-01-01', 2).map((x) => x.name), ['Labour Day', 'Saint Day']);
{ // A country off nationwide is not listed again as regional for a local holiday that day.
  const both = { ...fake, h: { ...fake.h, AA: [...fake.h.AA, ['2026-05-01', 'Local Fair', ['N']]] } };
  eq('national beats regional on the same day', L.on(both, L.index(both), '2026-05-01').regional.map((r) => r.cc), ['CC']);
}
eq('search for nothing', L.findCountries(fake, '  '), []);
eq('range', L.range(fake), { first: '2026-01-01', last: '2026-12-31' });
eq('state: today is not written', L.encodeState({ date: '2026-05-01', cc: null }, '2026-05-01'), '');
eq('state round-trips', L.decodeState(L.encodeState({ date: '2026-05-02', cc: 'CC' }, '2026-05-01'), fake, '2026-05-01'), { date: '2026-05-02', cc: 'CC', year: null, shared: null, region: null });
eq('state: an unknown country and a bad date fall back', L.decodeState('?d=2026-02-30&c=ZZ', fake, '2026-05-01'), { date: '2026-05-01', cc: null, year: null, shared: null, region: null });
eq('state: a today outside the data clamps into it', L.decodeState('', fake, '2030-01-01').date, '2026-12-31');
{ // the country card's year: a second year of data, a date late in the first
  const two = { ...fake, years: [2026, 2027], h: { ...fake.h, AA: [...fake.h.AA, ['2027-01-01', 'New Year', null], ['2027-05-01', 'Labour Day', null]] } };
  eq('card year: the date\'s year by default', L.cardYear(two, '2026-11-12', null), '2026');
  eq('card year: the year asked for', L.cardYear(two, '2026-11-12', '2027'), '2027');
  eq('card year: a year outside the data is ignored', L.cardYear(two, '2026-11-12', '2031'), '2026');
  eq('year holidays: that year only, all of it', L.yearHolidays(two, 'AA', '2027').map((x) => x.date), ['2027-01-01', '2027-05-01']);
  eq('year holidays: none bleed in from the next year', L.yearHolidays(two, 'AA', '2026').map((x) => x.date), ['2026-05-01', '2026-05-01', '2026-06-01']);
  eq('state: the other year is written', L.encodeState({ date: '2026-11-12', cc: 'AA', year: '2027' }, '2026-11-12'), '?c=AA&y=2027');
  eq('state: the date\'s own year is not', L.encodeState({ date: '2026-11-12', cc: 'AA', year: '2026' }, '2026-11-12'), '?c=AA');
  eq('state: no year without a country', L.encodeState({ date: '2026-11-12', cc: null, year: '2027' }, '2026-11-12'), '');
  eq('state: the year round-trips', L.decodeState('?c=AA&y=2027', two, '2026-03-01'), { date: '2026-03-01', cc: 'AA', year: '2027', shared: null, region: null });
  // AA has nothing nationwide left after 12 Nov 2026; BB is given a Christmas so it does
  const late = { ...two, h: { ...two.h, BB: [...(two.h.BB || []), ['2026-12-25', 'Christmas', null], ['2027-01-01', 'New Year', null]] } };
  eq('card year: a year with nothing nationwide left opens the next', L.cardYear(late, '2026-11-12', null, 'AA'), '2027');
  eq('card year: a year with some left stays', L.cardYear(late, '2026-11-12', null, 'BB'), '2026');
  eq('card year: only a regional day left still opens the next',
    L.cardYear({ ...late, h: { ...late.h, AA: [...late.h.AA, ['2026-12-01', 'Local Fair', ['N']]].sort() } }, '2026-11-12', null, 'AA'), '2027');
  eq('card year: the last year of data has no next', L.cardYear(late, '2027-11-12', null, 'AA'), '2027');
  eq('card year: an ask still wins', L.cardYear(late, '2026-11-12', '2026', 'AA'), '2026');
  eq('state: asking for the date\'s year where the default moved on is written',
    L.encodeState({ date: '2026-11-12', cc: 'AA', year: '2026' }, '2026-11-12', late), '?c=AA&y=2026');
  eq('state: asking for the default is not', L.encodeState({ date: '2026-11-12', cc: 'AA', year: '2027' }, '2026-11-12', late), '?c=AA');
  eq('state: the moved-on default round-trips', [L.decodeState('?c=AA&y=2026', late, '2026-11-12').year, L.decodeState('?c=AA', late, '2026-11-12').year], ['2026', null]);
  eq('state: a year not in the data falls back', L.decodeState('?c=AA&y=2031', two, '2026-11-12').year, null);
}

// --- your countries (pins) -------------------------------------------------------------
// a team's list by link: ?p=AA,CC, read like stored pins, kept in every link the page writes
eq('shared list: a link names the countries, commas unescaped', L.shareQuery(['AA', 'CC']), '?p=AA,CC');
eq('shared list: no pins, no link', L.shareQuery([]), '');
eq('shared list: read like pins (case, unknown, duplicates), order kept',
  L.decodeState('?p=cc,ZZ,aa,CC', fake, '2026-05-01').shared, ['CC', 'AA']);
eq('shared list: nothing usable is no shared list', [L.decodeState('?p=ZZ', fake, '2026-05-01').shared, L.decodeState('?p=', fake, '2026-05-01').shared], [null, null]);
eq('shared list: survives a date and a country being chosen',
  L.encodeState({ date: '2026-05-02', cc: 'BB', shared: ['AA', 'CC'] }, '2026-05-01'), '?d=2026-05-02&c=BB&p=AA,CC');
eq('shared list: round-trips', L.decodeState(L.encodeState({ date: '2026-05-01', cc: null, shared: ['BB', 'AA'] }, '2026-05-01'), fake, '2026-05-01').shared, ['BB', 'AA']);
eq('shared list: the same as yours is yours; another order or set is not',
  [L.sharedDiffers(['AA', 'CC'], ['AA', 'CC']), L.sharedDiffers(['CC', 'AA'], ['AA', 'CC']), L.sharedDiffers(['AA'], []), L.sharedDiffers(null, ['AA'])], [false, true, true, false]);
eq('a link opens on its country, unless it shares a list',
  [{ cc: 'JP', shared: null }, { cc: null, shared: null }, { cc: 'JP', shared: ['AA'] }, { cc: null, shared: ['AA'] }].map(L.landOnCountry), [true, false, false, false]);
{
  const xs = (n) => Array.from({ length: n }, (_, i) => i);
  const f = (n, open) => { const r = L.foldList(xs(n), open); return [r.shown.length, r.more, r.shown[0], r.shown[r.shown.length - 1]]; };
  eq('fold: a list of FOLD_AT shows whole, one more folds to FOLD_KEEP', [L.FOLD_AT, L.FOLD_KEEP, f(24, false), f(25, false)], [24, 12, [24, 0, 0, 23], [12, 13, 0, 11]]);
  eq('fold: 200 rows fold to the first 12, opened show all 200, empty stays empty', [f(200, false), f(200, true), f(0, false)], [[12, 188, 0, 11], [200, 0, 0, 199], [0, 0, undefined, undefined]]);
}
eq('pins: JSON or comma list, unknown and duplicate codes dropped, order kept',
  [L.parsePins('["cc","AA","ZZ","CC"]', fake), L.parsePins('bb, aa', fake)], [['CC', 'AA'], ['BB', 'AA']]);
eq('pins: junk in storage is no pins', [L.parsePins(null, fake), L.parsePins('{"a":1}', fake), L.parsePins('', fake)], [[], [], []]);
eq('pins: toggle adds at the end and removes', [L.togglePin(['AA'], 'CC'), L.togglePin(['AA', 'CC'], 'AA')], [['AA', 'CC'], ['CC']]);
{
  const k = (cc, s) => L.dayFor(fake, fi, cc, s).kind;
  eq('pins: holiday on a Friday, Friday weekend, regional, working',
    ['AA', 'BB', 'CC', 'DD'].map((cc) => k(cc, '2026-05-01')), ['holiday', 'holiday', 'regional', 'working']);
  eq('pins: two holidays on one day name both', L.dayFor(fake, fi, 'AA', '2026-05-01').name, 'Labour Day · Saint Day');
  eq('pins: a make-up Saturday is worked, a plain one is weekend', [k('AA', '2026-05-02'), k('AA', '2026-05-09')], ['makeup', 'weekend']);
  eq('pins: the weekend beats a regional holiday', k('CC', '2026-05-02'), 'weekend');
  eq('pins: the regional one names its regions', L.dayFor(fake, fi, 'CC', '2026-05-01').subs, ['North', 'South']);
  eq('pins: where the weekend is Fri–Sat, Saturday is off and Sunday worked', [k('BB', '2026-05-09'), k('BB', '2026-05-03')], ['weekend', 'working']);
  eq('pins: next nationwide is after the day, not the day itself', L.dayFor(fake, fi, 'AA', '2026-05-01').next.date, '2026-06-01');
  eq('pins: off count on the strip is nationwide only', [L.pinsOff(fake, fi, ['AA', 'BB', 'CC', 'DD'], '2026-05-01'), L.pinsOff(fake, fi, ['CC'], '2026-05-01')], [2, 0]);
}

// --- long weekends (breaks) -------------------------------------------------------------
{
  const bw = {
    years: [2026], countries: { ZZ: ['Zulu', [5, 6]] }, sub: { ZZ: { N: 'North' } },
    h: { ZZ: [
      ['2026-01-01', 'New Year', null],      // Thu on the first day of data: its bridge touches the edge, dropped
      ['2026-05-01', 'May Day', null],       // Fri: Fri-Sun, 3 days
      ['2026-05-14', 'Ascension', null],     // Thu: take Fri off, 4 days
      ['2026-05-27', 'Midweek', null],       // Wed: nothing joins it
      ['2026-06-01', 'June Mon', null],      // Mon, but Sat 30 May is a make-up day: only 2 days
      ['2026-06-12', 'North Day', ['N']],    // regional Fri: not nationwide, not a long weekend
      ['2026-06-23', 'Midsummer', null],     // Tue: take Mon off, Sat-Tue
      ['2026-07-03', 'Founding', null],      // Fri: a 3-day weekend, and with Tue too, take Mon off for 5
      ['2026-07-07', 'Second', null],
    ] },
    work: { ZZ: ['2026-05-30'] },
  };
  const got = L.breaks(bw, 'ZZ', '2026-01-01').map((x) => [x.start, x.end, x.days, x.leave]);
  eq('long weekends and one-leave-day bridges, in order', got, [
    ['2026-05-01', '2026-05-03', 3, null], ['2026-05-14', '2026-05-17', 4, '2026-05-15'],
    ['2026-06-20', '2026-06-23', 4, '2026-06-22'], ['2026-07-03', '2026-07-05', 3, null],
    ['2026-07-03', '2026-07-07', 5, '2026-07-06']]);
  eq('a break still running on the date is kept, an ended one is not', L.breaks(bw, 'ZZ', '2026-05-16').map((x) => x.start)[0], '2026-05-14');
  eq('an unknown country has none', L.breaks(bw, 'QQ', '2026-01-01'), []);
  // no country ships a 3-day weekend today; one that did must not list every weekend
  eq('a Fri-Sun weekend with no holiday is not a long weekend', L.breaks({ ...bw, countries: { YY: ['Yankee', [4, 5, 6]] }, h: { YY: [] }, work: {} }, 'YY', '2026-01-01'), []);
}

// --- breaks against a brute force, on random calendars (mutwatch, 2026-11-03) -------------
// The reference is written from breaks()' comment, not its code: every interval [a, b] whose
// neighbours are both working days inside the data, holding a nationwide holiday, with no
// working day in it (3+ days) or exactly one that is not at either end (4+ days).
{
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const ref = (data, cc, from) => {
    const c = data.countries[cc], wk = c[1], work = new Set(data.work[cc] || []);
    const hol = new Set(data.h[cc].filter((x) => !x[2]).map((x) => x[0]));
    const days = walk(`${data.years[0]}-01-01`, `${data.years.at(-1)}-12-31`);
    const off = days.map((d) => !work.has(d) && (wk.includes(L.weekday(d)) || hol.has(d)));
    const out = [];
    for (let a = 1; a < days.length - 1; a++) for (let b = a; b < Math.min(days.length - 1, a + 40); b++) {
      if (off[a - 1] || off[b + 1]) continue;
      const span = days.slice(a, b + 1), workIn = [];
      for (let i = a; i <= b; i++) if (!off[i]) workIn.push(i);
      if (!span.some((d) => hol.has(d))) continue;
      const n = b - a + 1;
      if (!workIn.length && n >= 3) out.push([days[a], days[b], n, null]);
      if (workIn.length === 1 && workIn[0] !== a && workIn[0] !== b && n >= 4) out.push([days[a], days[b], n, days[workIn[0]]]);
    }
    return out.filter((x) => x[1] >= from).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : (x[3] ? 1 : 0) - (y[3] ? 1 : 0)));
  };
  const all = walk('2026-01-01', '2026-12-31');
  const cal = (hol, work = [], wk = [5, 6], sub = []) => ({
    years: [2026], countries: { ZZ: ['Zulu', wk] }, sub: { ZZ: { N: 'North' } },
    h: { ZZ: [...hol.map((d) => [d, 'H', null]), ...sub.map((d) => [d, 'R', ['N']])].sort() }, work: { ZZ: work },
  });
  let trials = 0, bad = 0, found = 0;
  const check = (name, data, from = '2026-01-01') => {
    trials++;
    const got = L.breaks(data, 'ZZ', from).map((x) => [x.start, x.end, x.days, x.leave]), want = ref(data, 'ZZ', from);
    found += want.length;
    if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; if (bad <= 3) console.log(`FAIL breaks vs brute force: ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); }
  };
  for (let t = 0; t < 60; t++) {
    const pick = (p) => all.filter(() => rnd() < p);
    const wk = [[5, 6], [4, 5], [6], [4, 5, 6]][t % 4];
    const data = cal(pick(0.06), pick(0.02), wk, pick(0.03));
    const ends = L.breaks(data, 'ZZ', '2026-01-01').map((x) => x.end);
    check(`random #${t}`, data, ends.length ? ends[Math.floor(rnd() * ends.length)] : '2026-01-01');
  }
  // Every edge by hand: 1 Jan 2026 is a Thursday, 31 Dec a Thursday.
  check('a run from the first day is dropped', cal(['2026-01-01', '2026-01-02']));
  check('a run from the second day is kept', cal(['2026-01-02']));
  check('a bridge from the second day', cal(['2026-01-02', '2026-01-06']));
  check('a bridge whose first run starts on the first day is dropped', cal(['2026-01-01', '2026-01-02', '2026-01-06']));
  check('a run to the last day is dropped', cal(['2026-12-29', '2026-12-30', '2026-12-31']));
  check('a run to the next-to-last day is kept', cal(['2026-12-28', '2026-12-29', '2026-12-30']));
  check('a bridge to the next-to-last day', cal(['2026-12-28', '2026-12-30']));
  check('a two-day run is not a break', cal(['2026-03-03'], [], [1]));
  check('a three-day bridge is not a break', cal(['2026-03-04'], [], [1]));
  const yr = L.breaks(cal(['2026-12-28', '2026-12-29', '2026-12-30']), 'ZZ', '2026-01-01');
  eq('the next-to-last day ends a break', yr.map((x) => [x.start, x.end]), [['2026-12-26', '2026-12-30']]);
  eq('a break ending on the date is kept', L.breaks(cal(['2026-05-01']), 'ZZ', '2026-05-03').length, 1);
  ok(`breaks match the brute force on ${trials} calendars (${found} breaks)`, bad === 0 && found > 200, `${bad} differ, ${found} found`);
}

// --- the shipped data, against the library ---------------------------------------------
const here = fileURLToPath(new URL('.', import.meta.url));
const D = JSON.parse(readFileSync(process.env.DATA || here + 'data/holidays.json', 'utf8'));  // DATA: test/plant.sh feeds a broken copy
// Every country with any holiday has nationwide ones in EVERY shipped year. holidays 0.107
// had Sri Lanka's 2026 and nothing for 2027 (it lists a year only once it is gazetted), so
// the page showed Sri Lanka as never off in 2027 and its 'next holiday' as none. A pin bump
// that drops a year for some country must not ship silently.
{
  const gaps = [];
  for (const [cc, rows] of Object.entries(D.h)) {
    if (!rows.length) continue;  // KEEP_EMPTY (Ukraine): the page says why
    for (const y of D.years) if (!rows.some(([d, , s]) => !s && d.startsWith(`${y}-`))) gaps.push(`${cc} ${y}`);
  }
  eq('shipped: every country has nationwide holidays in every shipped year', gaps, []);
}
// The search's tiers, written out again from its comment: exact code, name prefix, word
// prefix, substring, then by name — checked for every two-letter query over the shipped
// countries, so a tie between tiers shows wherever names happen to sort across it.
{
  const tier = (cc, name, t) => { const l = name.toLowerCase(); return cc.toLowerCase() === t ? 0 : l.startsWith(t) ? 1 : l.split(/[\s-]+/).some((w) => w.startsWith(t)) ? 2 : l.includes(t) ? 3 : 9; };
  const bad = [];
  for (const a of 'abcdefghijklmnopqrstuvwxyz') for (const b of 'abcdefghijklmnopqrstuvwxyz') {
    const t = a + b, got = L.findCountries(D, t);
    const want = Object.entries(D.countries).map(([cc, [name]]) => ({ cc, name, s: tier(cc, name, t) })).filter((c) => c.s < 9)
      .sort((x, y) => x.s - y.s || x.name.localeCompare(y.name, 'en')).slice(0, 8).map((c) => c.cc);
    if (JSON.stringify(got.map((c) => c.cc)) !== JSON.stringify(want)) bad.push(t);
  }
  eq('shipped: search ranks code, prefix, word, substring, then name (676 queries)', bad.slice(0, 5), []);
  eq('shipped: eight results at most', L.findCountries(D, 'a').length, 8);
}
const idx = L.index(D);
const natOn = (cc, d) => (L.on(D, idx, d).national.find((x) => x.cc === cc) || {}).name;
// Each read from holidays 0.110 (first pinned at 0.107; all held) with country_holidays(cc, years=...).get(date):
eq('China, National Day', natOn('CN', '2026-10-01'), 'National Day');
eq('China, the week runs on: a substituted day off', natOn('CN', '2026-10-07'), 'Day off (substituted from 10/10/2026)');
eq('India, Republic Day', natOn('IN', '2026-01-26'), 'Republic Day');
eq('US, Thanksgiving', natOn('US', '2026-11-26'), 'Thanksgiving Day');
eq('Japan 2027, Constitution Day', natOn('JP', '2027-05-03'), 'Constitution Day');
eq('Saudi Arabia, National Day', natOn('SA', '2026-09-23'), 'National Day Holiday');
eq('Germany, Unity Day', natOn('DE', '2026-10-03'), 'German Unity Day');
// 200 since holidays 0.110: Comoros, rebuilt from its Decree 25-147/PR, keeps no Christmas
eq('Christmas Day 2026 is national in 200 countries', L.on(D, idx, '2026-12-25').national.length, 200);
{
  const tx = L.on(D, idx, '2026-03-02').regional.find((x) => x.cc === 'US' && /Texas/.test(x.name));
  ok('Texas Independence Day is regional, in Texas, not national', tx && /Texas Independence/.test(tx.name) && tx.subs.includes('Texas')
    && !natOn('US', '2026-03-02'), JSON.stringify(tx));
  const ep = L.on(D, idx, '2026-01-06').regional.find((x) => x.cc === 'DE');
  eq('Epiphany in Germany: three states and Augsburg', ep && ep.subs, ['Augsburg', 'Baden-Württemberg', 'Bayern', 'Sachsen-Anhalt']);
}
eq('weekends: Iran Friday, Saudi Fri–Sat, US Sat–Sun', ['IR', 'SA', 'US'].map((c) => D.countries[c][1]), [[4], [4, 5], [5, 6]]);
ok('a Friday names Saudi Arabia and Iran as weekend', ['SA', 'IR'].every((c) => L.on(D, idx, '2026-10-30').weekend.includes(c)));
ok('a Sunday names Saudi Arabia and Iran as working', ['SA', 'IR'].every((c) => L.on(D, idx, '2026-11-01').working.includes(c)));
// make-up days, against the State Council's 2026 notice (国办发明电〔2025〕7号), not the library
ok('China works Sat 10 Oct and Sun 4 Jan 2026 (make-up days)', ['2026-10-10', '2026-01-04'].every((d) => L.on(D, idx, d).working.includes('CN') && L.on(D, idx, d).makeup.includes('CN')));
// 2027, against 国办发明电〔2026〕10号 (5 Nov 2026), which holidays 0.110 predates: build.py adds its swaps
{
  const offRun = (a, b) => walk(a, b);
  const breaks = [['Spring Festival', '2027-02-05', '2027-02-13'], ['Labor Day', '2027-05-01', '2027-05-05'], ['National Day', '2027-10-01', '2027-10-07']];
  for (const [what, a, b] of breaks) {
    const on = offRun(a, b).filter((d) => !natOn('CN', d) && !D.countries.CN[1].includes(L.weekday(d)));
    eq(`China 2027, ${what}: every day ${a}..${b} is off`, on, []);
  }
  for (const d of ['2027-01-31', '2027-02-14', '2027-05-08', '2027-09-26', '2027-10-09'])
    ok(`China works ${d} in 2027 (make-up day)`, L.on(D, idx, d).working.includes('CN') && L.on(D, idx, d).makeup.includes('CN'));
  eq('China 2027 has exactly the five make-up days', D.work.CN.filter((d) => d.startsWith('2027')), ['2027-01-31', '2027-02-14', '2027-05-08', '2027-09-26', '2027-10-09']);
  ok('China 2027: the day after Golden Week is a working Friday', !natOn('CN', '2027-10-08'));
  // Belarus, Council of Ministers resolution No. 499 (3 Oct 2026): Mon 10 May worked on Sat 8 May, so 9-11 May are off
  ok('Belarus works Sat 8 May 2027 (make-up day)', L.on(D, idx, '2027-05-08').makeup.includes('BY'));
  ok('Belarus is off Mon 10 May 2027, between Victory Day and Radunitsa', !!natOn('BY', '2027-05-10') && !!natOn('BY', '2027-05-11'));
}
ok('China is off on an ordinary Saturday',!L.on(D, idx, '2026-10-17').working.includes('CN'));
ok('China is off on its National Day break, Sat 3 Oct', natOn('CN', '2026-10-03') && !L.on(D, idx, '2026-10-03').working.includes('CN'));
ok('every make-up day is on that country\'s weekend and in range', Object.entries(D.work).every(([cc, ds]) => ds.every((d) => L.inRange(D, d) && D.countries[cc][1].includes(L.weekday(d)))));
ok('Ukraine is kept, with nothing listed and a note', D.countries.UA && D.h.UA.length === 0 && L.NOTES.UA);
ok('two years, about 250 places', D.years.join() === '2026,2027' && Object.keys(D.countries).length > 200);
ok('every country has a name and a weekend', Object.values(D.countries).every(([n, w]) => n.length > 2 && w.length && w.every((x) => x >= 0 && x <= 6)));
ok('every row: a real date in range, a name, null or known subdivisions', Object.entries(D.h).every(([cc, rows]) => rows.every(([d, n, s]) =>
  L.inRange(D, d) && n && (s === null || s.every((x) => D.sub[cc] && D.sub[cc][x])))));
ok('rows are sorted by date', Object.values(D.h).every((rows) => rows.every((r, i) => !i || rows[i - 1][0] <= r[0])));

// long weekends, against the calendars themselves (not the library)
{
  const has = (cc, from, want) => L.breaks(D, cc, from).some((x) => x.start === want[0] && x.end === want[1] && x.leave === want[2]);
  ok('US: take the Friday after Thanksgiving off, Thu 26 - Sun 29 Nov 2026', has('US', '2026-10-28', ['2026-11-26', '2026-11-29', '2026-11-27']));
  ok('Japan: Golden Week 2027 is 7 days with Fri 30 Apr off', has('JP', '2026-10-28', ['2027-04-29', '2027-05-05', '2027-04-30']));
  ok('Germany: Ascension Thu 6 May 2027, take Fri off', has('DE', '2026-10-28', ['2027-05-06', '2027-05-09', '2027-05-07']));
  ok('Italy: Immacolata Tue 8 Dec 2026, take Mon off', has('IT', '2026-10-28', ['2026-12-05', '2026-12-08', '2026-12-07']));
  ok('UK: Christmas 2026 runs Fri 25 - Mon 28 Dec (Boxing Day observed)', has('GB', '2026-10-28', ['2026-12-25', '2026-12-28', null]));
  const bad = [];
  for (const cc of Object.keys(D.countries)) for (const x of L.breaks(D, cc, '2026-01-01')) {
    if (x.leave && (D.countries[cc][1].includes(L.weekday(x.leave)) || D.h[cc].some((r) => r[0] === x.leave && !r[2]))) bad.push(cc + x.leave);
    if (x.days !== L.daysBetween(x.start, x.end) + 1 || x.days < 3) bad.push(cc + x.start);
  }
  eq('every leave day is a working weekday, every span adds up', bad, []);
}

// --- the pin cap, the link's default year, and how far ahead "next" looks ---------------
// Added 2026-11-19 for mutwatch: MAX_PINS, cardYear, dayFor, pinsOff, shareQuery,
// sharedDiffers, togglePin and yearHolidays were all named as exports the equivalence
// sweep never reaches, and five mutants were surviving. Each case names the one it kills.
{
  const many = { countries: Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`C${String(i).padStart(2, '0')}`, ['X', [5, 6]]])) };
  const codes = Object.keys(many.countries);
  // kills L204 `MAX_PINS = 20` -> `21` AND L213 `out.length >= MAX_PINS` -> `>` (which
  // pushes one more before breaking, so the cap leaks by exactly one)
  eq('parsePins keeps at most MAX_PINS codes', L.parsePins(JSON.stringify(codes), many).length, 20);
  eq('parsePins keeps the first twenty, in order', L.parsePins(JSON.stringify(codes), many)[19], codes[19]);
  eq('togglePin will not grow the list past MAX_PINS', L.togglePin(codes.slice(0, 20), codes[24]).length, 20);
  eq('parsePins reads the bare "US,GB" form as well as JSON', L.parsePins('c00,C01', many), ['C00', 'C01']);
  eq('parsePins drops unknown codes and duplicates, keeping order', L.parsePins('C01,ZZ,C00,C01', many), ['C01', 'C00']);

  // kills BOTH `||` on L181. With no date the link's default year is TODAY's, so a link
  // whose year already matches stays plain; `&&` makes the default empty and every such
  // link grows a redundant ?y=.
  eq('encodeState writes no ?y= when the year is already the default, with no data',
     L.encodeState({ date: '', cc: 'AA', year: 2026 }, '2026-11-19', null), '?c=AA');
  eq('encodeState writes no ?y= when the year is already the default, with data',
     L.encodeState({ date: '', cc: 'AA', year: 2026 }, '2026-11-19', fake), '?c=AA');
  ok('encodeState does write ?y= when the year differs from the default',
     L.encodeState({ date: '', cc: 'AA', year: 2027 }, '2026-11-19', null).includes('y=2027'),
     L.encodeState({ date: '', cc: 'AA', year: 2027 }, '2026-11-19', null));

  // kills L224 `addDays(s, 1)` -> `2`: "next" starts the day AFTER s, so a holiday on the
  // very next day is the answer; searching from s+2 steps straight over it.
  const fidx = L.index(fake);
  eq('dayFor finds a national holiday falling the very next day',
     (L.dayFor(fake, fidx, 'AA', '2026-05-31').next || {}).date, '2026-06-01');
  eq('dayFor does not offer today’s own holiday as the next one',
     (L.dayFor(fake, fidx, 'AA', '2026-06-01').next || {}).date, undefined);
}

// Added 2026-11-21: clearDay, the first day none of a list is off.
{
  const c = (pins, s) => L.clearDay(fake, fi, pins, s);
  eq('clear day: a holiday, a Fri–Sat weekend and a Sunday all block; Monday is clear', c(['AA', 'BB'], '2026-05-01'), '2026-05-04');
  eq('clear day: the start day itself counts', c(['DD'], '2026-05-04'), '2026-05-04');
  eq('clear day: a make-up Saturday is worked', c(['AA'], '2026-05-02'), '2026-05-02');
  eq('clear day: a regional holiday is not a day off', c(['CC'], '2026-05-01'), '2026-05-01');
  eq('clear day: steps over a weekend to the Monday', c(['AA'], '2026-12-26'), '2026-12-28');
  const closed = { ...fake, countries: { ...fake.countries, ZZ: ['Zulu', [0, 1, 2, 3, 4, 5, 6]] }, h: { ...fake.h, ZZ: [] } };
  eq('clear day: none left in range is null, not the last day', L.clearDay(closed, L.index(closed), ['AA', 'ZZ'], '2026-12-20'), null);
  eq('clear day: an empty list is clear at once', c([], '2026-05-01'), '2026-05-01');
  // The other side of the null test above: the loop runs to `last` INCLUSIVE, so the final
  // day of the data can itself be the answer. `d <= last` -> `d < last` survived the suite
  // until 2026-11-21 because every other case here is answered well before the range ends.
  eq('clear day: the last day of the range can itself be the clear day',
     c(['AA'], L.range(fake).last), '2026-12-31');
}

// Added 2026-11-22: a pinned country's regional day merges EVERY regional row. The live
// card said the US day after Thanksgiving was "American Indian Heritage Day, in Maryland"
// -- the first of eight rows -- when sixteen states were off, and the clear-day line then
// called the day clear with no word that half the country was not.
{
  const w = {
    years: [2026],
    countries: { RR: ['Romeo', [5, 6]], SS: ['Sierra', [5, 6]] },
    sub: { RR: { A: 'Ash', B: 'Birch', C: 'Cedar', D: 'Dogwood', E: 'Elm', Town: 'Elm Town' } },
    h: {
      RR: [['2026-11-27', 'Small Day', ['A']], ['2026-11-27', 'Big Day', ['B', 'C', 'D']], ['2026-11-27', 'Other Day', ['E', 'Town']],
           ['2026-11-30', 'Twin Day', ['A']], ['2026-11-30', 'Twin Day', ['B']], ['2026-12-01', 'Lone Day', ['A', 'B']]],
      SS: [],
    },
    work: {},
  };
  const wi = L.index(w), x = L.dayFor(w, wi, 'RR', '2026-11-27');
  eq('regional merge: the widest holiday leads, not the first row', x.name, 'Big Day');
  eq('regional merge: every region off is named, widest first', x.subs, ['Birch', 'Cedar', 'Dogwood', 'Elm', 'Elm Town', 'Ash']);
  eq('regional merge: the other holidays are counted', x.more, 2);
  eq('regional merge: a city filed beside its region is not counted as a region', x.regions, 5);
  eq('regional line: past three places, a count', L.regionalLine(x), 'Big Day and 2 other holidays, in 5 regions');
  const twin = L.dayFor(w, wi, 'RR', '2026-11-30');
  eq('regional merge: one name in two rows is one holiday', [twin.more, twin.subs], [0, ['Ash', 'Birch']]);
  eq('regional line: one holiday, few places, listed', L.regionalLine(twin), 'Twin Day, in Ash and Birch');
  eq('regional line: one other holiday is singular',
     L.regionalLine({ name: 'X', more: 1, subs: ['P'], regions: 1 }), 'X and 1 other holiday, in P');
  eq('regional line: cities only still give a count', L.regionalLine({ name: 'X', more: 0, subs: ['a', 'b', 'c', 'd'], regions: 0 }), 'X, in 4 regions');
  eq('regional line: exactly three places are still listed, not counted',
     L.regionalLine({ name: 'X', more: 0, subs: ['Ash', 'Birch', 'Cedar'], regions: 3 }), 'X, in Ash, Birch and Cedar');
  eq('part off: only the regional ones, in list order', L.partOff(w, wi, ['SS', 'RR'], '2026-12-01'), ['RR']);
  eq('part off: a weekend is not part off', L.partOff(w, wi, ['RR'], '2026-11-28'), []);
  eq('part off: the clear day is still the regional day', L.clearDay(w, wi, ['RR', 'SS'], '2026-11-27'), '2026-11-27');
}

// --- calendar export -------------------------------------------------------------------
{
  // An unfolder and unescaper written from RFC 5545 here, not borrowed from the logic.
  const lines = (t) => t.split('\r\n');
  const unfold = (t) => t.replace(/\r\n /g, '');
  const unesc = (v) => v.replace(/\\(.)/g, (_, c) => (c === 'n' ? '\n' : c));
  const events = (t) => unfold(t).split('BEGIN:VEVENT').slice(1).map((e) => Object.fromEntries(
    e.split('\r\n').filter((l) => /^[A-Z]/.test(l) && !l.startsWith('END:')).map((l) => { const i = l.indexOf(':'); return [l.slice(0, i), unesc(l.slice(i + 1))]; })));
  const w = {
    years: [2026], version: '9.9',
    countries: { AA: ['Alpha, the; Back\\slash land', [5, 6]], UA: ['Ukraine', [5, 6]], CC: ['Charlie', [5, 6]] },
    sub: { CC: { N: 'North' } },
    h: {
      AA: [['2026-02-28', 'Leap-ish Day', null], ['2026-05-01', 'Labour Day', null], ['2026-05-01', 'Saint Day', null],
           ['2026-12-31', 'Ünïcødé Ëvé of the Very Long Name That Will Not Fit On One Line ✓ (observed, estimated)', null]],
      UA: [['2026-01-01', "New Year's Day", null]],
      CC: [['2026-05-01', 'Northern Day', ['N']], ['2026-07-01', 'Charlie Day', null]],
    },
    work: {},
  };
  const t = L.toICS(w, ['AA', 'UA', 'CC'], '20261123T120000Z');
  const ev = events(t);
  ok('ics: CRLF only, ends with one', !/[^\r]\n/.test(t) && t.endsWith('END:VCALENDAR\r\n'));
  ok('ics: no line over 75 octets', lines(t).every((l) => new TextEncoder().encode(l).length <= 75),
     JSON.stringify(lines(t).filter((l) => new TextEncoder().encode(l).length > 75)));
  ok('ics: a fold never splits a character', lines(t).every((l) => { try { new TextDecoder('utf-8', { fatal: true }).decode(new TextEncoder().encode(l)); return !l.includes('�'); } catch { return false; } }));
  ok('ics: the long name really was folded', lines(t).some((l) => l.startsWith(' ')));
  eq('ics: nationwide only, regional and suspended countries left out', ev.map((e) => e['DTSTART;VALUE=DATE']),
     ['20260228', '20260501', '20260501', '20261231', '20260701']);
  eq('ics: all-day, ending the next day across a month and a year', ev.map((e) => e['DTEND;VALUE=DATE']),
     ['20260301', '20260502', '20260502', '20270101', '20260702']);
  eq('ics: summary names the country, escaped and back', ev[0].SUMMARY, 'Alpha, the; Back\\slash land: Leap-ish Day');
  eq('ics: a long unicode name survives fold and unfold', ev[3].SUMMARY, `${w.countries.AA[0]}: ${w.h.AA[3][1]}`);
  ok('ics: an estimated date says so', /moon sighting/.test(ev[3].DESCRIPTION) && !/moon/.test(ev[1].DESCRIPTION), ev[3].DESCRIPTION);
  eq('ics: two holidays on one day get two UIDs', new Set(ev.map((e) => e.UID)).size, ev.length);
  eq('ics: UIDs are stable across runs', events(L.toICS(w, ['AA', 'CC'], '20300101T000000Z')).map((e) => e.UID), ev.map((e) => e.UID));
  ok('ics: never marks you busy, and stamped', ev.every((e) => e.TRANSP === 'TRANSPARENT' && e.DTSTAMP === '20261123T120000Z'));
  eq('ics: calendar name', [L.icsName(w, ['CC']), L.icsName(w, ['CC', 'UA'])], ['Charlie public holidays', 'Public holidays: Charlie and Ukraine']);
  eq('ics: file names', [L.icsFile(['JP']), L.icsFile(['JP', 'DE', 'US', 'GB', 'FR', 'IN'])], ['whos-off-JP.ics', 'whos-off-JP-DE-US-GB-and-2-more.ics']);
  // The ten below were found on 2026-12-01 by extending the --equiv sweep over the .ics
  // export, which it had never reached: every one of them is a mutant the sweep can SEE
  // change the output and this suite did not kill. The cuts and the fold boundary were
  // asserted only at values well inside them, so 4 -> 5, 3 -> 4 and 75 -> 76 all survived.
  eq('ics: the file name cuts at exactly 4 countries, not 3 or 5',
    [L.icsFile(['A', 'B', 'C']), L.icsFile(['A', 'B', 'C', 'D']), L.icsFile(['A', 'B', 'C', 'D', 'E'])],
    ['whos-off-A-B-C.ics', 'whos-off-A-B-C-D.ics', 'whos-off-A-B-C-D-and-1-more.ics']);
  eq('ics: five countries say "and 1 more", four say nothing',
    [L.icsFile(['A', 'B', 'C', 'D']).includes('more'), L.icsFile(['A', 'B', 'C', 'D', 'E']).includes('and-1-more')],
    [false, true]);
  {
    const many = { years: [2026], version: '1', work: {}, sub: {},
      countries: Object.fromEntries('ABCDE'.split('').map((c) => [c, [`Name${c}`, [5, 6]]])),
      h: Object.fromEntries('ABCDE'.split('').map((c) => [c, [['2026-05-01', 'D', null]]])) };
    // icsName hands regionsLabel a cut of 3; at 4 the fourth name appears instead of a count
    eq('ics: the calendar name lists 3 countries then counts the rest',
      [L.icsName(many, ['A', 'B', 'C']), L.icsName(many, ['A', 'B', 'C', 'D'])],
      [`Public holidays: ${L.regionsLabel(['NameA', 'NameB', 'NameC'], 3)}`,
       `Public holidays: ${L.regionsLabel(['NameA', 'NameB', 'NameC', 'NameD'], 3)}`]);
    ok('ics: ...and those two differ, so the 3 is load-bearing',
      L.icsName(many, ['A', 'B', 'C', 'D']) !== L.icsName(many, ['A', 'B', 'C', 'D', 'E']).replace('NameE', 'NameD'));
  }
  // icsFold counts OCTETS and wraps at 75, the continuation space being the first of the
  // next line's 75. Asserted at 74/75/76 so '> 75' cannot become '>= 75', and with a
  // 2-byte character straddling the boundary so the byte count cannot become a char count.
  eq('ics: fold at exactly 75 octets',
    [74, 75, 76].map((n) => L.icsFold('x'.repeat(n)).split('\r\n').length), [1, 1, 2]);
  eq('ics: the continuation space counts toward the next 75',
    L.icsFold('x'.repeat(150)).split('\r\n').map((l) => new TextEncoder().encode(l).length), [75, 75, 2]);
  ok('ics: a 2-byte character is 2 octets, not 1',
    L.icsFold('x'.repeat(74) + '\u00e9').split('\r\n').length === 2
    && L.icsFold('x'.repeat(73) + '\u00e9').split('\r\n').length === 1);
  eq('ics: the first line starts at 0 octets, so 75 plain characters do not wrap',
    L.icsFold('x'.repeat(75)), 'x'.repeat(75));
  // uidHash: "stable across runs" holds for ANY hash, so the djb2 constants were unguarded.
  // A changed hash silently renames every UID, and a re-import then DOUBLES the calendar
  // instead of updating it -- the one thing the UID exists to prevent. Pin a real value.
  {
    const one = { years: [2026], version: '1', work: {}, sub: {},
      countries: { ZZ: ['Zedland', [5, 6]] }, h: { ZZ: [['2026-05-01', 'Zed Day', null]] } };
    const uid = L.toICS(one, ['ZZ'], '20260101T000000Z').split('\r\n').find((l) => l.startsWith('UID:'));
    // 1errvia is djb2-xor('Zed Day') = 3069958978 in base 36, derived in Python rather than
    // copied from this module's output, so the pin is a second source and not a tautology.
    eq('ics: the UID is the djb2-xor of the holiday name, pinned', uid, 'UID:2026-05-01-ZZ-1errvia@whos-off');
  }
  // The want is spelled with String.raw so the test cannot repeat the code's old mistake:
  // in a plain literal '\;' is ';', and the escape test had pinned the bug in place.
  eq('ics: escaping', L.icsText('a,b;c\\d\ne'), String.raw`a\,b\;c\\d\ne`);
  ok('ics: no raw ; or , in any SUMMARY, shipped data (Argentina joins names with "; ")',
    (() => { const D = JSON.parse(readFileSync(fileURLToPath(new URL('./data/holidays.json', import.meta.url)), 'utf8'));
      const bad = unfold(L.toICS(D, ['AR'], '20261123T000000Z')).split('\r\n').filter((l) => l.startsWith('SUMMARY:') && /(^|[^\\])(\\\\)*[;,]/.test(l.slice(8)));
      return bad.length === 0 && D.h.AR.some((x) => !x[2] && x[1].includes(';')); })());

  // shipped data: Japan, every nationwide day of both years, and today's
  const D = JSON.parse(readFileSync(fileURLToPath(new URL('./data/holidays.json', import.meta.url)), 'utf8'));
  const jp = events(L.toICS(D, ['JP'], '20261123T000000Z'));
  eq('ics: Japan has every nationwide holiday, both years', jp.length, D.h.JP.filter((x) => !x[2]).length);
  ok('ics: Japan spans the shipped years', jp[0]['DTSTART;VALUE=DATE'].startsWith(String(D.years[0])) && jp.at(-1)['DTSTART;VALUE=DATE'].startsWith(String(D.years.at(-1))));
  ok('ics: Labor Thanksgiving Day, 23 Nov 2026', jp.some((e) => e['DTSTART;VALUE=DATE'] === '20261123' && e.SUMMARY === 'Japan: Labor Thanksgiving Day'));
  const all = L.toICS(D, Object.keys(D.countries), '20261123T000000Z');
  ok('ics: every country at once, no line over 75 octets', all.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75));
  const uids = events(all).map((e) => e.UID);
  eq('ics: every country at once, every UID unique', uids.length - new Set(uids).size, 0);
}

// --- one region of a country (added 2026-12-01: the card's region picker) -----------------
{
  eq('regions: by name, none for a country without', [L.regions(fake, 'CC'), L.regions(fake, 'AA')], [[['N', 'North'], ['S', 'South']], []]);
  eq('regions: by name, not by code', L.regions({ sub: { QQ: { A: 'Zed', B: 'Ann', C: 'Mid' } } }, 'QQ').map(([c]) => c), ['B', 'C', 'A']);
  // The comparator's TIEBREAK (2026-12-03). bin/mutwatch found five survivors on this one
  // line, all reading "same" because the sweep never called `regions` at all. The tiebreak
  // runs only when two regions share a NAME -- which the shipped data never does, so it has
  // to be made. Sorting by `a[1]` (the name) instead of `a[0]` (the code) is then a no-op
  // on every real country and a silent reordering here.
  const sub = (o) => ({ sub: { XX: o } });
  eq('regions: regions sharing a name fall back to the code',
    L.regions(sub({ B: 'Same', A: 'Same', C: 'Same' }), 'XX'), [['A', 'Same'], ['B', 'Same'], ['C', 'Same']]);
  eq('regions: a tie beside a name that does not tie',
    L.regions(sub({ Z: 'Same', A: 'Same', M: 'Other' }), 'XX'), [['M', 'Other'], ['A', 'Same'], ['Z', 'Same']]);
  // A pin's ':' at index 0 -- the one input that parts `i < 0` from `i <= 0` and from
  // `i < 1`. parsePins never yields it (it checks the code against data.countries first),
  // but pinOf is exported and reads whatever localStorage holds.
  eq('pin: a leading colon is an empty country and a region', L.pinOf(':BY'), ['', 'BY']);
  eq('pin: and a trailing colon is a country with an empty region', L.pinOf('US:'), ['US', '']);
  eq('isRegion: own codes only, not inherited keys', ['N', 'X', null, 'toString', '__proto__'].map((r) => L.isRegion(fake, 'CC', r)), [true, false, false, false, false]);
  eq('next with a region counts its own days', [L.nextNational(fake, 'CC', '2026-04-01', 'S').date, L.nextNational(fake, 'CC', '2026-05-02', 'S').date,
    L.nextNational(fake, 'CC', '2026-05-02', 'N').date, L.nextNational(fake, 'CC', '2026-04-01').date], ['2026-05-01', '2026-05-02', '2026-07-01', '2026-07-01']);
  eq('state: region round-trips, any case', [L.decodeState('?c=CC&r=S', fake, '2026-05-01').region, L.decodeState('?c=CC&r=s', fake, '2026-05-01').region,
    L.decodeState(L.encodeState({ date: '2026-05-01', cc: 'CC', region: 'N' }, '2026-05-01'), fake, '2026-05-01').region], ['S', 'S', 'N']);
  eq('state: a region needs its own country', ['?c=CC&r=X', '?r=S', '?c=AA&r=S'].map((q) => L.decodeState(q, fake, '2026-05-01').region), [null, null, null]);
  eq('state: a region without a country is not written', L.encodeState({ date: '2026-05-01', cc: null, region: 'N' }, '2026-05-01'), '');
  // 2026-05-01 is a Friday: in N it joins the weekend, nationwide it does not
  const rw = { years: [2026], countries: { ZZ: ['Zulu', [5, 6]] }, sub: { ZZ: { N: 'North' } }, h: { ZZ: [['2026-05-01', 'North Day', ['N']]] }, work: {} };
  eq('breaks with a region count its days', [L.breaks(rw, 'ZZ', '2026-01-01', 'N').map((x) => [x.start, x.end]), L.breaks(rw, 'ZZ', '2026-01-01')], [[['2026-05-01', '2026-05-03']], []]);

  const lines = (t) => t.replace(/\r\n /g, '').split('\r\n');
  const sum = (t) => lines(t).filter((l) => l.startsWith('SUMMARY:')).map((l) => l.slice(8));
  const t = L.toICS(fake, ['CC'], '20261201T000000Z', 'u', { CC: 'S' });
  eq('ics: a region brings its own days, named', sum(t), [String.raw`Charlie (South): Northern Day`, String.raw`Charlie (South): South Day`, 'Charlie: Charlie Day']);
  ok('ics: a regional event says where, and not nationwide', lines(t).some((l) => l === String.raw`DESCRIPTION:Public holiday in Charlie\, in South (not nationwide). From Who's Off\, u (holidays library undefined).`), lines(t).filter((l) => l.startsWith('DESC')).join(' | '));
  eq('ics: a region names the calendar and the file', [L.icsName(fake, ['CC'], { CC: 'S' }), L.icsFile(['CC', 'AA'], { CC: 'S' })], ['Charlie (South) public holidays', 'whos-off-CC-S-AA.ics']);
  eq('ics: an unknown region is no region', sum(L.toICS(fake, ['CC'], '20261201T000000Z', 'u', { CC: 'X' })), ['Charlie: Charlie Day']);

  // shipped data: real places
  const D = JSON.parse(readFileSync(fileURLToPath(new URL('./data/holidays.json', import.meta.url)), 'utf8'));
  ok('every subdivision is listed: North Dakota, with no day of its own', L.regions(D, 'US').some(([c, n]) => c === 'ND' && n === 'North Dakota') && !D.h.US.some((x) => x[2] && x[2].includes('ND')));
  ok('California: 26-29 Nov 2026 is four days with no leave (Day After Thanksgiving)',
    L.breaks(D, 'US', '2026-10-28', 'CA').some((x) => x.start === '2026-11-26' && x.end === '2026-11-29' && !x.leave)
    && !L.breaks(D, 'US', '2026-10-28').some((x) => x.start === '2026-11-26' && !x.leave));
  eq('California: next after 1 Mar 2026 is Cesar Chavez Day; nationwide it is Memorial Day',
    [L.nextNational(D, 'US', '2026-03-01', 'CA').name, L.nextNational(D, 'US', '2026-03-01').name], ['Cesar Chavez Day', 'Memorial Day']);
  ok('Augsburg keeps every Bavarian day, plus its Peace Festival on 8 Aug', D.h.DE.filter((x) => x[2] && x[2].includes('BY')).every((x) => x[2].includes('Augsburg'))
    && L.nextNational(D, 'DE', '2026-07-01', 'Augsburg').date === '2026-08-08' && L.nextNational(D, 'DE', '2026-07-01', 'BY').date !== '2026-08-08');
  eq('state: a city code decodes as written, a state in any case', [L.decodeState('?c=DE&r=Augsburg', D, '2026-12-01').region, L.decodeState('?c=DE&r=by', D, '2026-12-01').region], ['Augsburg', 'BY']);
  const by = sum(L.toICS(D, ['DE'], '20261201T000000Z', 'u', { DE: 'BY' }));
  eq('ics: Germany (Bayern) is nationwide plus Bavaria, both years', by.length, D.h.DE.filter((x) => !x[2] || x[2].includes('BY')).length);
}

// --- a pin carries its region (added 2026-12-02): 'DE:BY' counts Bavaria in the list -----
{
  eq('pins: a region rides along, any case; a region the country lacks is dropped, the country kept',
    [L.parsePins('cc:s,AA:N,ZZ:N', fake), L.parsePins('["CC:N"]', fake), L.parsePins('CC:X', fake), L.parsePins('CC: s ', fake)], [['CC:S', 'AA'], ['CC:N'], ['CC'], ['CC:S']]);
  eq('pins: one pin per country, the first kept', L.parsePins('CC:S,CC,CC:N', fake), ['CC:S']);
  eq('pins: toggle removes a region pin by country, adds with the region',
    [L.togglePin(['AA', 'CC:S'], 'CC'), L.togglePin(['AA'], 'CC', 'S'), L.togglePin(['AA'], 'CC')], [['AA'], ['AA', 'CC:S'], ['AA', 'CC']]);
  eq('pins: the picker moves a pinned region, leaves the rest',
    [L.setPinRegion(['AA', 'CC:S'], 'CC', 'N'), L.setPinRegion(['AA', 'CC:S'], 'CC', null), L.setPinRegion(['AA'], 'CC', 'N')], [['AA', 'CC:N'], ['AA', 'CC'], ['AA']]);
  eq('pins: findPin and pinRegions', [L.findPin(['AA', 'CC:S'], 'CC'), L.findPin(['AA'], 'CC'), L.pinRegions(['AA', 'CC:S'])], ['CC:S', null, { CC: 'S' }]);
  const d = (p, s) => { const x = L.dayFor(fake, fi, p, s); return [x.kind, x.name || null, !!x.local]; };
  eq('pins: the region\'s own day is a day off; nationwide it is regional',
    [d('CC:S', '2026-05-01'), d('CC', '2026-05-01')], [['holiday', 'Northern Day', true], ['regional', 'Northern Day', false]]);
  eq('pins: the region\'s own day beats the weekend; another region\'s does not', [d('CC:S', '2026-05-02'), d('CC:N', '2026-05-02')], [['holiday', 'South Day', true], ['weekend', null, false]]);
  eq('pins: a nationwide day is not local', d('CC:S', '2026-07-01'), ['holiday', 'Charlie Day', false]);
  eq('pins: next counts the region', [L.dayFor(fake, fi, 'CC:S', '2026-04-30').next.date, L.dayFor(fake, fi, 'CC', '2026-04-30').next.date], ['2026-05-01', '2026-07-01']);
  eq('pins: the strip counts a region pin off', [L.pinsOff(fake, fi, ['CC:S'], '2026-05-01'), L.pinsOff(fake, fi, ['CC'], '2026-05-01')], [1, 0]);
  eq('pins: the clear day skips the region\'s day', [L.clearDay(fake, fi, ['CC:N'], '2026-05-01'), L.clearDay(fake, fi, ['CC'], '2026-05-01')], ['2026-05-04', '2026-05-01']);
  const w = { years: [2026], countries: { RR: ['Romeo', [5, 6]] }, sub: { RR: { A: 'Ash', B: 'Birch', E: 'Elm' } }, h: { RR: [['2026-11-30', 'Twin Day', ['A', 'B']]] }, work: {} };
  eq('part off: another region\'s day names the country, not the pin', L.partOff(w, L.index(w), ['RR:E'], '2026-11-30'), ['RR']);
  eq('shared list: a region pin in the link, its colon plain and its space escaped',
    [L.shareQuery(['CC:S', 'AA']), L.shareQuery(['AU:NSW Western']), L.encodeState({ date: '2026-05-01', shared: ['CC:S'] }, '2026-05-01')], ['?p=CC:S,AA', '?p=AU:NSW%20Western', '?p=CC:S']);
  eq('shared list: a region pin round-trips through the link', L.decodeState(L.shareQuery(['CC:S', 'AA']), fake, '2026-05-01').shared, ['CC:S', 'AA']);

  // shipped data: Bavaria
  const D = JSON.parse(readFileSync(fileURLToPath(new URL('./data/holidays.json', import.meta.url)), 'utf8')), di = L.index(D);
  const ep = L.dayFor(D, di, 'DE:BY', '2026-01-06');
  eq('Bavaria pinned: Epiphany (Tue 6 Jan 2026) is off; Germany pinned, it is regional', [ep.kind, ep.name, ep.local, L.dayFor(D, di, 'DE', '2026-01-06').kind], ['holiday', 'Epiphany', true, 'regional']);
  eq('Bavaria pinned: the call moves to Wed 7 Jan', [L.clearDay(D, di, ['DE:BY'], '2026-01-06'), L.clearDay(D, di, ['DE'], '2026-01-06')], ['2026-01-07', '2026-01-06']);
  eq('an old pin list still reads', L.parsePins('["DE","US"]', D), ['DE', 'US']);
  eq('a shared link with spaces in a region decodes', L.decodeState('?p=AU:NSW%20Western,US:ca', D, '2026-12-01').shared, ['AU:NSW Western', 'US:CA']);
}

// --- a region's own name for a nationwide day (2026-12-03) -------------------------------
// The US is off nationwide on 16 Feb; California calls it Presidents' Day, and the library
// files that as a California row. It was a second "holiday in California, not nationwide",
// a second .ics event and a 'Washington's Birthday · Presidents' Day' pin. One day, one row.
{
  const w = {
    years: [2026],
    countries: { UU: ['Union', [5, 6]] },
    sub: { UU: { CA: 'Calif', NY: 'York', VE: 'Venice' } },
    h: { UU: [
      ['2026-02-16', 'Founder Day', null], ['2026-02-16', 'Presidents Day', ['CA', 'NY']], ['2026-02-16', 'Founder Day; Mark Day', ['VE']],
      ['2026-02-16', 'Founder Day', ['VE']],
      ['2026-03-02', 'Calif Day', ['CA']],
      ['2026-04-01', 'Spring Day', null], ['2026-04-01', 'Bank Day', null], ['2026-04-01', 'Bank Day', ['CA']], ['2026-04-01', 'Bank Day; Egg Day', ['NY']],
    ] },
  };
  const wi = L.index(w), unfold = (t) => t.replace(/\r\n /g, '');
  eq('aka: the nationwide names are cut from a joined one', L.localName && [L.localName('Founder Day; Mark Day', ['Founder Day']), L.localName('Presidents Day', ['Founder Day']), L.localName('Bank Day', ['Spring Day', 'Bank Day'])],
    ['Mark Day', 'Presidents Day', '']);
  const y = L.yearHolidays(w, 'UU', '2026');
  eq('aka: a region\'s row on a nationwide date is no row of its own', y.map((x) => [x.date, x.name, x.codes]),
    [['2026-02-16', 'Founder Day', null], ['2026-03-02', 'Calif Day', ['CA']], ['2026-04-01', 'Spring Day', null], ['2026-04-01', 'Bank Day', null]]);
  eq('aka: it rides on the date\'s first nationwide row, with only what it adds', y[0].aka,
    [{ name: 'Presidents Day', subs: ['Calif', 'York'], codes: ['CA', 'NY'] }, { name: 'Mark Day', subs: ['Venice'], codes: ['VE'] }]);
  eq('aka: a second nationwide name on the date is cut too, nothing left is no aka, and it rides the FIRST row', [y[2].aka, y[3].aka],
    [[{ name: 'Egg Day', subs: ['York'], codes: ['NY'] }], undefined]);
  eq('aka: a later start still folds', L.upcoming(w, 'UU', '2026-02-16', 2).map((x) => x.name), ['Founder Day', 'Calif Day']);
  eq('aka: the next day off in a region is the nationwide one', [L.nextNational(w, 'UU', '2026-02-01', 'CA').name, L.nextNational(w, 'UU', '2026-02-01', 'CA').subs], ['Founder Day', null]);
  eq('aka: a pin in the region reads the nationwide name alone', [L.dayFor(w, wi, 'UU:CA', '2026-02-16'), L.dayFor(w, wi, 'UU:CA', '2026-03-02').name],
    [{ cc: 'UU', kind: 'holiday', name: 'Founder Day', next: L.nextNational(w, 'UU', '2026-02-17', 'CA') }, 'Calif Day']);
  const ev = (t) => unfold(t).split('BEGIN:VEVENT').slice(1).map((e) => [e.match(/DTSTART;VALUE=DATE:(\d+)/)[1], e.match(/SUMMARY:(.*)/)[1], e.match(/DESCRIPTION:(.*)/)[1]]);
  const ca = ev(L.toICS(w, ['UU'], '20260101T000000Z', 'u', { UU: 'CA' }));
  eq('aka: one event per nationwide day in a region\'s file', ca.map((e) => e[0] + ' ' + e[1]),
    ['20260216 Union: Founder Day', '20260302 Union (Calif): Calif Day', '20260401 Union: Spring Day', '20260401 Union: Bank Day']);
  ok('aka: the region\'s name goes in the nationwide event, once', ca[0][2].includes('nationwide. In Calif: Presidents Day. From') && !ca[2][2].includes(' In Calif') && !ca[3][2].includes(' In Calif'), JSON.stringify(ca.map((e) => e[2])));
  const ny = ev(L.toICS(w, ['UU'], '20260101T000000Z', 'u', { UU: 'NY' })).filter((e) => e[0] === '20260401');
  eq('aka: two nationwide events on the date, the local name on the first only', ny.map((e) => [e[1], / In York: Egg Day\. From/.test(e[2])]),
    [['Union: Spring Day', true], ['Union: Bank Day', false]]);
  const ve = ev(L.toICS(w, ['UU'], '20260101T000000Z', 'u', { UU: 'VE' }));
  eq('aka: a joined name gives only the local part', [ve.length, /In Venice: Mark Day\. From/.test(ve[0][2])], [3, true]);
  ok('aka: no region, no local name', !L.toICS(w, ['UU'], '20260101T000000Z', 'u').includes(' In '));
}

// --- a nationwide joined name is the country's own, not a region's (2026-12-04) ---------
// `!subs ||` is what keeps nationwide rows out of the aka loop. Without it a nationwide
// holiday whose name joins two ("Labour Day; Mayday") has no OTHER nationwide name to be
// cut against, so the whole name survives localName and is re-attributed to the chosen
// region: "In Calif: Labour Day; Mayday" on a day Calif has no row of its own. The 16 Feb
// fixture above cannot catch that -- its regional row writes the same date's aka last and
// overwrites the bogus one -- so the separating case needs a nationwide date with no
// regional row at all.
{
  const w = {
    years: [2026],
    countries: { UU: ['Union', [5, 6]] },
    sub: { UU: { CA: 'Calif' } },
    h: { UU: [
      ['2026-02-16', 'Founder Day', null], ['2026-02-16', 'Presidents Day', ['CA']],
      ['2026-05-01', 'Labour Day; Mayday', null],
    ] },
  };
  const descOn = (regionOf, date) => L.toICS(w, ['UU'], '20260101T000000Z', 'u', regionOf)
    .replace(/\r\n /g, '').split('BEGIN:VEVENT').slice(1)
    .map((e) => [e.match(/DTSTART;VALUE=DATE:(\d+)/)[1], e.match(/DESCRIPTION:(.*)/)[1]])
    .filter((e) => e[0] === date).map((e) => e[1]);
  const may = descOn({ UU: 'CA' }, '20260501');
  eq('aka: a nationwide joined name is not a region\'s local name', [may.length, / In /.test(may[0])], [1, false]);
  eq('aka: a nationwide joined name is no aka with no region chosen either',
     / In /.test(descOn({}, '20260501')[0]), false);
  eq('aka: the genuine regional alias still rides the nationwide row',
     / In Calif: Presidents Day\. /.test(descOn({ UU: 'CA' }, '20260216')[0]), true);
}

{
  // The real thing: California's 16 Feb, Venice's 25 April, and no region's file in any
  // country doubling a date the country is off nationwide.
  const D = JSON.parse(readFileSync(fileURLToPath(new URL('./data/holidays.json', import.meta.url)), 'utf8')), di = L.index(D);
  const us = L.yearHolidays(D, 'US', '2026');
  eq('aka: California\'s own 2026 days are its own', us.filter((x) => x.subs && x.codes.includes('CA')).map((x) => x.date), ['2026-02-15', '2026-03-31', '2026-11-08', '2026-11-27']);
  ok('aka: California calls 16 Feb Presidents\' Day', (us.find((x) => x.date === '2026-02-16').aka || []).some((a) => a.name === "Presidents' Day" && a.codes.includes('CA')));
  eq('aka: a US:CA pin on 16 Feb', L.dayFor(D, di, 'US:CA', '2026-02-16').name, "Washington's Birthday");
  let doubled = [];
  for (const cc of Object.keys(D.sub)) {
    const nat = new Map();
    for (const [d, , s] of D.h[cc]) if (!s) nat.set(d, (nat.get(d) || 0) + 1);
    // only a region with a row of its own on a nationwide date can double one (a full sweep
    // of all 587 cost 6 s a run, times every plant)
    const at = new Set(D.h[cc].filter(([d, , s]) => s && nat.has(d)).flatMap(([, , s]) => s));
    for (const r of at) {
      const n = new Map();
      for (const m of L.toICS(D, [cc], '20260101T000000Z', 'u', { [cc]: r }).matchAll(/DTSTART;VALUE=DATE:(\d{4})(\d\d)(\d\d)/g)) { const d = `${m[1]}-${m[2]}-${m[3]}`; n.set(d, (n.get(d) || 0) + 1); }
      for (const [d, k] of nat) if (n.get(d) !== k) doubled.push(`${cc}:${r} ${d} ${n.get(d)}/${k}`);
    }
  }
  eq('aka: no region file has more or fewer events on a nationwide date than the country', doubled.slice(0, 5), []);
}

// Added 2026-12-09: offAhead, the days coming up that cost the list a working day.
{
  const a = (pins, s, n, hz) => L.offAhead(fake, fi, pins, s, n, hz).map((x) => [x.date, x.who.map((y) => y.cc + (y.local ? ':local' : '')).join(',')]);
  eq('ahead: each day the list loses, in date order', a(['AA', 'CC'], '2026-04-30'), [['2026-05-01', 'AA'], ['2026-06-01', 'AA'], ['2026-07-01', 'CC']]);
  eq('ahead: the day itself is not ahead', a(['AA'], '2026-05-01')[0], ['2026-06-01', 'AA']);
  eq('ahead: a holiday on its own weekend costs nothing (Bravo, Friday 1 May)', a(['BB'], '2026-04-30'), []);
  eq('ahead: another region\'s day is not lost, the pinned region\'s is', [a(['CC'], '2026-04-30')[0], a(['CC:N'], '2026-04-30')[0]], [['2026-07-01', 'CC'], ['2026-05-01', 'CC:local']]);
  eq('ahead: the pinned region\'s day on a weekend costs nothing (South, Sat 2 May)', a(['CC:S'], '2026-04-30')[0], ['2026-05-01', 'CC:local']);
  eq('ahead: several on one day, in list order', a(['CC:N', 'BB', 'AA'], '2026-04-30')[0], ['2026-05-01', 'CC:local,AA']);
  eq('ahead: a holiday names itself', L.offAhead(fake, fi, ['AA'], '2026-04-30', 1), [{ date: '2026-05-01', who: [{ cc: 'AA', name: 'Labour Day · Saint Day' }] }]);
  eq('ahead: at most n days', a(['AA', 'CC'], '2026-04-30', 2).length, 2);
  eq('ahead: the horizon is inclusive, and binds', [a(['CC'], '2026-04-30', 5, 62).length, a(['CC'], '2026-04-30', 5, 61).length], [1, 0]);
  const over = { ...fake, h: { ...fake.h, DD: [['2026-12-30', 'Late Day', null], ['2027-01-04', 'Beyond Day', null]] } };
  eq('ahead: nothing past the data\'s last day', L.offAhead(over, L.index(over), ['DD'], '2026-12-20', 5, 400).map((x) => x.date), ['2026-12-30']);
  eq('ahead: a list with nobody off is empty', a(['DD'], '2026-01-01'), []);
}
{
  const D = JSON.parse(readFileSync(fileURLToPath(new URL('./data/holidays.json', import.meta.url)), 'utf8')), di = L.index(D);
  const r = L.offAhead(D, di, ['US', 'GB', 'DE:BY'], '2026-12-09', 4).map((x) => [x.date, x.who.map((y) => y.cc).join(',')]);
  // Germany's Boxing Day is Saturday 26 Dec; England observes it on Monday 28 Dec; Bavaria alone keeps Epiphany
  eq('ahead, shipped: Christmas, Boxing Day observed, New Year, Epiphany in Bavaria', r,
    [['2026-12-25', 'US,GB,DE'], ['2026-12-28', 'GB'], ['2027-01-01', 'US,GB,DE'], ['2027-01-06', 'DE']]);
}
// Added 2026-12-16: offAhead's two DEFAULTS, `n = 5` and `horizon = 62`. app.js calls
// offAhead(D, IDX, list, S.date) with four arguments, so both are what the page runs on,
// and both survived mutation (5->6, 62->63) until now. The calls above do default them —
// `a(pins, s)` passes undefined — but `fake` has only three qualifying days inside 62, so
// neither bound is ever reached. The bound has to be in the DATA, not just in the call.
{
  // Eight nationwide days in a row and no weekend at all, so nothing is filtered out and
  // the only thing that can cut the list short is `n`.
  const eight = {
    years: [2026], countries: { EE: ['Echo', []] }, sub: {}, work: {},
    h: { EE: ['2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09'].map((d) => [d, `Day ${d}`, null]) },
  };
  const ei = L.index(eight);
  eq('ahead: five by default, with eight to choose from', L.offAhead(eight, ei, ['EE'], '2026-01-01').map((x) => x.date),
    ['2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05', '2026-01-06']);
  eq('ahead: and n still overrides the default either way', [L.offAhead(eight, ei, ['EE'], '2026-01-01', 4).length, L.offAhead(eight, ei, ['EE'], '2026-01-01', 8).length], [4, 8]);

  // 2026-03-04 is 62 days after 2026-01-01 and 2026-03-05 is 63. The horizon is inclusive,
  // so the first is the last day the default reaches and the second is the first it does not.
  const edge = {
    years: [2026], countries: { EE: ['Echo', []] }, sub: {}, work: {},
    h: { EE: [['2026-03-04', 'On the horizon', null], ['2026-03-05', 'Past it', null]] },
  };
  eq('ahead: the default horizon reaches day 62 and not day 63',
    L.offAhead(edge, L.index(edge), ['EE'], '2026-01-01').map((x) => x.date), ['2026-03-04']);
  eq('ahead: day 62 is not reached from a day later, and day 63 is from a day earlier',
    [L.offAhead(edge, L.index(edge), ['EE'], '2026-01-02').map((x) => x.date),
      L.offAhead(edge, L.index(edge), ['EE'], '2025-12-31').map((x) => x.date)],
    [['2026-03-04', '2026-03-05'], []]);
}

console.log(`${fail ? 'FAIL' : 'ok'} off-logic: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
