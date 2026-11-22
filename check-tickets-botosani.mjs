// check-tickets.mjs
//
// Loads the Entertix ticket page, clicks through to the seat map, counts
// seats by color (grey = sold, anything else = available/held), and writes
// the result to Firebase Realtime Database as a new entry under the match
// whose "game" field contains MATCH_QUERY.
//
// Run manually with:   node check-tickets-botosani.mjs
// Requires:            npm install playwright && npx playwright install --with-deps chromium

import { chromium } from 'playwright';

const EVENT_URL = 'https://www.entertix.ro/bilete/42992/fc-rapid-fc-botosani-29-november-2026-stadion-rapid-giulesti-bucuresti.html';
const FIREBASE_URL = 'https://rapid-tickets-sold-832a8-default-rtdb.europe-west1.firebasedatabase.app';
const FIREBASE_API_KEY = 'AIzaSyBfscrmDJH30rMY5yfx26Xi3CHPoOCp-X0';

// Shared admin credentials, supplied as GitHub Actions secrets (see README) —
// never hardcoded here.
const FIREBASE_EMAIL = process.env.FIREBASE_EMAIL;
const FIREBASE_PASSWORD = process.env.FIREBASE_PASSWORD;

// Which tracked match this run belongs to — matched against the "game" field
// stored in Firebase. Change this (or duplicate the workflow) to track a
// different fixture.
const MATCH_QUERY = 'Botosani';

// ---------------------------------------------------------------------------
// Excluded (non-public) areas, identified by GEOMETRY, not by seat IDs.
//
// Entertix issues fresh seat data-ids for every event, but the stadium map
// itself never changes: every sector keeps the same width, height, position and
// rotation. Every sector that was ever marked as away / buffer / closed over the
// past matches is listed here once, and stays excluded for every future match
// ("once excluded, always excluded"). No per-match sector files are needed.
//
// Format: [width, height, left, top, rotation-deg]
// ---------------------------------------------------------------------------
const EXCLUDED_SECTORS = [
  [500, 280, 4920, 413, 0], // 279 block,
  [500, 180, 5380, 511, 0], // away+buffer,
  [260, 540, 6486, 726, 90], // away+buffer,
  [400, 540, 6426, 1082, 90], // away+buffer,
  [360, 540, 6466, 1484, 90], // away+buffer,
  [960, 100, 3210, 4146, -180], // 200 block,
  [80, 60, 3431, 4263, 180], // walkway pocket,
  [80, 60, 3841, 4263, 180], // walkway pocket,
  [80, 60, 3945, 4263, 180], // walkway pocket,
  [80, 60, 3049, 4265, 180], // walkway pocket,
  [80, 60, 3240, 4265, 180], // walkway pocket,
  [80, 60, 3335, 4265, 180], // walkway pocket,
  [80, 60, 3559, 4265, 180], // walkway pocket,
  [80, 60, 3727, 4265, -180], // walkway pocket,
  [80, 60, 4042, 4265, 180], // walkway pocket,
  [80, 60, 2951, 4266, 180], // walkway pocket,
  [80, 60, 3144, 4266, -180], // walkway pocket,
  [80, 60, 2764, 4267, -180], // walkway pocket,
  [80, 60, 4135, 4267, 180], // walkway pocket,
  [80, 60, 4518, 4267, 180], // walkway pocket,
  [80, 60, 2854, 4268, -180], // walkway pocket,
  [80, 60, 4233, 4268, 180], // walkway pocket,
  [80, 60, 4417, 4268, 180], // walkway pocket,
  [80, 60, 4324, 4269, 180], // walkway pocket,
  [760, 240, 3842, 4344, -180], // 400/401 block,
  [240, 240, 3578, 4346, -180], // 60 block,
  [760, 240, 2794, 4348, -180], // 400/401 block
];

// One normally-public sector (1000x500 at 6168,3798) had only part of its seats
// closed. Those seats are identified by their fixed offset inside the sector.
const PARTIAL_SECTOR = [1000, 500, 6168, 3798, 90];
const PARTIAL_SEAT_OFFSETS = [[0,60], [0,80], [0,100], [20,0], [20,60], [20,80], [20,100], [40,0], [40,20], [40,40], [40,60], [40,80], [40,100], [60,0], [60,20], [60,40], [60,60], [60,80], [60,100], [80,0], [80,20], [80,40], [80,60], [80,80], [80,100], [100,0], [100,20], [100,40], [100,60], [100,80], [100,100], [120,0], [120,20], [120,40], [120,60], [120,80], [120,100], [140,0], [140,20], [140,40], [140,60], [140,80], [140,100], [160,0], [160,20], [160,40], [160,60], [160,80], [160,100], [180,0], [180,20], [180,40], [180,60], [180,80], [180,100], [200,0], [200,20], [200,40], [200,60], [200,80], [200,100], [220,0], [220,20], [220,40], [220,60], [220,80], [220,100], [240,40], [240,60], [240,80], [240,100], [260,40], [260,60], [260,80], [260,100], [280,20], [280,40], [280,60], [280,80], [280,100], [300,20], [300,40], [300,60], [300,80], [300,100], [320,20], [320,40], [320,60], [320,80], [320,100], [340,20], [340,40], [340,60], [340,80], [340,100], [360,20], [360,40], [360,60], [360,80], [360,100], [380,20], [380,40], [380,60], [380,80], [380,100], [400,20], [400,40], [400,60], [400,80], [400,100], [420,20], [420,40], [420,60], [420,80], [420,100], [440,20], [440,40], [440,60], [440,80], [440,100], [460,20], [460,40], [460,60], [460,80], [460,100], [480,20], [480,40], [480,60], [480,80], [480,100], [500,20], [500,40], [500,60], [500,80], [500,100], [520,40], [520,60], [520,80], [520,100], [540,40], [540,60], [540,80], [540,100], [560,20], [560,40], [560,60], [560,80], [560,100], [580,20], [580,40], [580,60], [580,80], [580,100], [600,20], [600,40], [600,60], [600,80], [600,100], [620,20], [620,40], [620,60], [620,80], [620,100], [640,20], [640,40], [640,60], [640,80], [640,100], [660,20], [660,40], [660,60], [660,80], [660,100], [680,20], [680,40], [680,60], [680,80], [680,100], [700,20], [700,40], [700,60], [700,80], [700,100], [720,20], [720,40], [720,60], [720,80], [720,100], [740,20], [740,40], [740,60], [740,80], [740,100], [760,20], [760,40], [760,60], [760,80], [760,100], [780,40], [780,60], [780,80], [780,100], [840,20], [860,20], [860,40], [860,60], [880,20], [880,40], [880,60], [900,20], [900,40], [920,20], [940,20], [960,20]];

async function signIn() {
  if (!FIREBASE_EMAIL || !FIREBASE_PASSWORD) {
    throw new Error('FIREBASE_EMAIL / FIREBASE_PASSWORD are not set — add them as repo secrets.');
  }
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: FIREBASE_EMAIL, password: FIREBASE_PASSWORD, returnSecureToken: true }),
    }
  );
  if (!res.ok) throw new Error(`Firebase sign-in failed: ${res.status} ${await res.text()}`);
  const data = await res.json();
  return data.idToken;
}

async function findMatchId(query) {
  const res = await fetch(`${FIREBASE_URL}/matches.json`);
  if (!res.ok) throw new Error(`Failed to read matches from Firebase: ${res.status}`);
  const matches = (await res.json()) || {};
  // The same opponent can appear more than once (home and away, or a rematch),
  // so collect every match containing the query and pick the right one.
  const fold = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const candidates = Object.entries(matches).filter(([, m]) => fold(m.game).includes(fold(query)));
  if (candidates.length === 0) {
    throw new Error(`No match found in Firebase containing "${query}". Add it via the site first.`);
  }
  // 1) Prefer the record whose stored Entertix link is exactly this event.
  const byUrl = candidates.find(([, m]) => m.sourceUrl && m.sourceUrl === EVENT_URL);
  if (byUrl) return byUrl[0];
  // 2) Otherwise the nearest upcoming one (kickoff not more than 6h ago).
  const cutoff = Date.now() - 6 * 3600 * 1000;
  const upcoming = candidates
    .filter(([, m]) => typeof m.kickoffTs === 'number' && m.kickoffTs >= cutoff)
    .sort((a, b) => a[1].kickoffTs - b[1].kickoffTs);
  if (upcoming.length) return upcoming[0][0];
  throw new Error(`Found ${candidates.length} match(es) containing "${query}" but none upcoming — check kickoffTs in Firebase.`);
}

async function dismissCookieBanner(page) {
  try {
    // Cookiebot injects its dialog asynchronously, so give it a real chance to appear
    const dialog = page.locator('#CybotCookiebotDialog, [id*="Cookiebot" i]').first();
    await dialog.waitFor({ state: 'visible', timeout: 8000 });
    const allowAll = page.getByRole('button', { name: /permite toate|allow all|accept all/i }).first();
    await allowAll.click({ timeout: 5000 });
    await dialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  } catch {
    // banner never showed up, or button wasn't found — fine, proceed anyway
  }
}

async function zoomUntilSeatsRender(page, maxAttempts = 12) {
  const zoomInBtn = page.getByText(/^apropie$/i).first();
  for (let i = 0; i < maxAttempts; i++) {
    const seatCount = await page.locator('div.seatingseat').count();
    if (seatCount > 0) return true;
    await zoomInBtn.click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(700);
  }
  return (await page.locator('div.seatingseat').count()) > 0;
}

async function scrapeCounts() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

  try {
    await page.goto(EVENT_URL, { waitUntil: 'load', timeout: 60000 });

    await dismissCookieBanner(page);

    // Click the "Planul sălii" tab (diacritic-insensitive match)
    const tab = page.getByText(/planul\s*s[aă]lii/i).first();
    await tab.click({ timeout: 15000 });

    // The map starts zoomed out, showing only sector blocks — zoom in until
    // individual seats actually exist in the DOM
    const seatsRendered = await zoomUntilSeatsRender(page);
    if (!seatsRendered) {
      throw new Error('Zoomed in repeatedly but individual seat elements never appeared — the map behavior may have changed.');
    }

    await page.waitForSelector('div.seatingseat', { timeout: 15000 });
    await page.waitForTimeout(2000); // let any remaining seats finish rendering

    const counts = await page.evaluate(({ sectors, partialSector, partialOffsets }) => {
      const sectorSet = new Set(sectors.map((s) => s.join(',')));
      const partialKey = partialSector.join(',');
      const partialSet = new Set(partialOffsets.map((o) => o.join(',')));
      const num = (str, prop) => {
        const m = (str || '').match(new RegExp('(?:^|;)\\s*' + prop + ':\\s*(-?[\\d.]+)px'));
        return m ? Number(m[1]) : NaN;
      };
      const keyCache = new WeakMap();
      const sectorKeyOf = (el) => {
        const sec = el.closest('.seatingsector');
        if (!sec) return null;
        if (!keyCache.has(sec)) {
          const st = sec.getAttribute('style') || '';
          const rot = st.match(/rotate\((-?[\d.]+)deg/);
          keyCache.set(sec, [num(st, 'width'), num(st, 'height'), num(st, 'left'), num(st, 'top'), rot ? Math.round(Number(rot[1])) : 0].join(','));
        }
        return keyCache.get(sec);
      };
      const isExcluded = (el) => {
        const key = sectorKeyOf(el);
        if (!key) return false;
        if (sectorSet.has(key)) return true;
        if (key === partialKey) {
          const st = el.getAttribute('style') || '';
          return partialSet.has(num(st, 'left') + ',' + num(st, 'top'));
        }
        return false;
      };
      const all = document.querySelectorAll('div[class]');
      let sold = 0, active = 0, cart = 0, excluded = 0;
      const perSector = {};
      all.forEach((el) => {
        const c = (el.getAttribute('class') || '').trim();
        const isSold = c === 'seatingseat';
        const isCart = /\bseatingseatactive\b/.test(c) && /\bseatingseatcart\b/.test(c);
        const isActive = /\bseatingseatactive\b/.test(c);
        if (!isSold && !isActive) return;
        const ex = isExcluded(el);
        const key = sectorKeyOf(el) || 'none';
        const p = (perSector[key] = perSector[key] || { total: 0, sold: 0, excluded: ex });
        p.total++;
        if (isSold) p.sold++;
        if (ex) { excluded++; return; }
        if (isSold) sold++;
        else if (isCart) cart++;
        else active++;
      });
      // sectors that are completely grey but NOT on the exclusion list (log only)
      const unlistedGrey = Object.entries(perSector)
        .filter(([, p]) => !p.excluded && p.total > 0 && p.sold === p.total)
        .map(([k, p]) => `${k} (${p.total} seats)`);
      return { sold, available: active, cart, excluded, total: sold + active + cart, unlistedGrey };
    }, { sectors: EXCLUDED_SECTORS, partialSector: PARTIAL_SECTOR, partialOffsets: PARTIAL_SEAT_OFFSETS });

    console.log(`Excluded ${counts.excluded} seats (away allocation / other non-public zones).`);
    if (counts.unlistedGrey.length) {
      console.log('Fully grey sectors NOT on the exclusion list (normal if sold out; review if new/odd):');
      counts.unlistedGrey.forEach((s) => console.log('  ' + s));
    }
    delete counts.unlistedGrey;

    if (counts.total === 0) {
      throw new Error('No seat elements found — page structure may have changed.');
    }

    return counts;
  } catch (err) {
    try {
      await page.screenshot({ path: 'debug.png', fullPage: true });
    } catch {
      // best effort — don't let a screenshot failure mask the real error
    }
    throw err;
  } finally {
    await browser.close();
  }
}

async function saveEntry(matchId, counts, idToken) {
  const res = await fetch(`${FIREBASE_URL}/matches/${matchId}/entries.json?auth=${idToken}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ts: { '.sv': 'timestamp' }, ...counts }),
  });
  if (!res.ok) {
    throw new Error(`Firebase write failed: ${res.status} ${await res.text()}`);
  }
}

async function run() {
  const idToken = await signIn();
  const matchId = await findMatchId(MATCH_QUERY);
  const counts = await scrapeCounts();
  await saveEntry(matchId, counts, idToken);
  console.log(`Saved for match ${matchId}:`, counts);
}

run().catch((err) => {
  console.error('Ticket check failed:', err.message);
  process.exit(1);
});
