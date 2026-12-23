/**
 * Build a compact P.PLAN pick catalog from pilot-library port records.
 * Facts stay short; full pilot text is not copied.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const books = ['NP18', 'NP19', 'NP20', 'NP55'];

const COORD_RE =
  /(\d{1,2})°\s*(\d{1,2})(?:['′][.\s]*(\d+)|[.](\d+))?['′]?\s*([NS])\s+(\d{1,3})°\s*(\d{1,2})(?:['′][.\s]*(\d+)|[.](\d+))?['′]?\s*([EW])/gi;

function loadPorts(book) {
  return JSON.parse(readFileSync(resolve(root, `pilot-library/pilots/${book}/ports.json`), 'utf8'));
}

function repairGlyphs(text) {
  return String(text || '')
    .replace(/KlaipÌda/g, 'Klaipėda')
    .replace(/Liepºja/g, 'Liepāja')
    .replace(/Gdamsk/g, 'Gdańsk')
    .replace(/RØga/g, 'Rīga')
    .replace(/©winoujñcie/g, 'Świnoujście');
}

function clip(text, max = 160) {
  const s = repairGlyphs(text)
    .replace(/\s+/g, ' ')
    .replace(/…/g, '')
    .trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1).trim()}…`;
}

function formatCoord(m) {
  const latFrac = m[3] || m[4] || '';
  const lonFrac = m[8] || m[9] || '';
  const latMin = latFrac ? `${m[2]}.${latFrac}` : m[2];
  const lonMin = lonFrac ? `${m[7]}.${lonFrac}` : m[7];
  return `${m[1]}°${latMin}'${m[5]} ${m[6]}°${lonMin}'${m[10]}`;
}

function coordsIn(text) {
  const out = [];
  const re = new RegExp(COORD_RE.source, 'gi');
  let m;
  while ((m = re.exec(text))) out.push(formatCoord(m));
  return out;
}

function firstCoord(text) {
  return coordsIn(text)[0] || '';
}

function vhfIn(text) {
  const m = /(?:VHF(?:\s+Radio)?\s+)?Channel\s+(\d{1,2})/i.exec(text);
  return m ? m[1] : '';
}

function splitFacts(list) {
  const out = [];
  for (const raw of list || []) {
    const text = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const parts = text.split(/(?<=\.)\s+(?=\d+\s+[A-ZА-Я])/);
    for (const part of parts) {
      const clean = part.replace(/^\d+\s+/, '').trim();
      if (clean) out.push(clean);
    }
  }
  return out;
}

function uniqBy(items, keyFn) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = keyFn(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function cite(port) {
  return `${port.book} ${port.paragraph} p.${port.page}`;
}

function portPosition(port) {
  const c = port.coordinates?.[0];
  if (!c) return { position: '', lat: null, lon: null };
  return {
    position: c.text || '',
    lat: typeof c.lat === 'number' ? c.lat : null,
    lon: typeof c.lon === 'number' ? c.lon : null,
  };
}

function depthNote(port) {
  const facts = splitFacts(port.depths);
  const preferred =
    facts.find(
      (f) =>
        /authorised draught|authorized draught|minimum depth|maintained depth|maintained fairway|controlling depth|dredged depth/i.test(
          f,
        ) && !/anchorage/i.test(f),
    ) ||
    facts.find((f) => /controlling depth|channel|fairway|alongside|draught/i.test(f) && !/anchorage|foul|obstruction/i.test(f));
  return clip(preferred || facts.find((f) => !/anchorage|foul|obstruction/i.test(f)) || '', 180);
}

function extractBridges(port) {
  const rows = [];
  for (const fact of splitFacts([...(port.bridges || []), ...(port.depths || []), ...(port.directions || [])])) {
    const overhead = /overhead (?:power )?cable/i.test(fact);
    if (!overhead && !/\b(bridge|brücke|broen|silta)\b/i.test(fact)) continue;
    if (!/vertical clearance|clearances? of|clearance \d/i.test(fact)) continue;
    const named =
      /([A-ZÄÖÜØÅ][\wÄÖÜäöüßøåØÅ .'-]{1,48}?(?:Bridge|brücke|Bro|bro|Silta|brücke))\s*(?:\(([^)]+)\))?/.exec(
        fact,
      ) ||
      /((?:fixed|lifting|lift|road|rail|bascule)[^.()]{0,40}bridges?)\s*(?:\(([^)]+)\))?/i.exec(fact);
    const name = clip(
      named?.[1] ||
        (overhead
          ? `${port.name} overhead cable`
          : /temporary bridge/i.test(fact)
            ? `${port.name} temporary bridge`
            : /fixed bridge/i.test(fact)
              ? `${port.name} fixed bridge`
              : /road bridge/i.test(fact)
                ? `${port.name} road bridge`
                : `${port.name} bridge`),
      70,
    );
    const pos = firstCoord(named?.[2] || '') || firstCoord(fact);
    let vertical = '';
    const raised = /vertical clearances? of\s+(\d+(?:\.\d+)?)\s*m when (?:fully )?raised and\s+(\d+(?:\.\d+)?)\s*m when lowered/i.exec(
      fact,
    );
    const single =
      /vertical clearance(?:s)?(?: in the centre)?(?: of)?\s+(\d+(?:\.\d+)?)\s*m/i.exec(fact) ||
      /minimum vertical clearance of\s+(\d+(?:\.\d+)?)\s*m/i.exec(fact);
    if (raised) vertical = `${raised[1]} raised / ${raised[2]} lowered`;
    else if (single) vertical = single[1];
    const width = /navigable width of\s+(\d+(?:\.\d+)?)\s*m/i.exec(fact);
    if (!vertical) continue;
    rows.push({
      name,
      position: pos,
      verticalClearance: vertical,
      horizontalClearance: width ? width[1] : '',
      cite: cite(port),
    });
  }
  return uniqBy(rows, (r) => `${r.name}|${r.position}|${r.verticalClearance}`).slice(0, 12);
}

function extractPilotage(port) {
  const rows = [];
  const facts = splitFacts([...(port.pilotage || []), ...(port.directions || [])]);
  for (const fact of facts) {
    if (!/pilot/i.test(fact)) continue;
    if (!/board|embark|boarding|change|replaced|pilot station/i.test(fact)) continue;
    const pos = firstCoord(fact);
    if (!pos) continue;
    const station =
      /([A-ZÄÖÜØÅ][\wÄÖÜäöüßøå .'-]{2,40}Pilots?)/.exec(fact)?.[1] ||
      (/harbour pilots/i.test(fact) ? `${port.name} harbour pilots` : `${port.name} pilots`);
    rows.push({
      fromTo: /replaced|change/i.test(fact) ? `Pilot change, ${port.name}` : `Pilotage, ${port.name}`,
      stationName: clip(station, 60),
      vhfChannel: vhfIn(fact),
      positionOrTime: pos,
      cite: cite(port),
    });
  }
  if (!rows.length) {
    const compulsory = facts.find((f) => /pilotage is compulsory/i.test(f));
    if (compulsory) {
      rows.push({
        fromTo: `Pilotage, ${port.name}`,
        stationName: `${port.name} pilots`,
        vhfChannel: vhfIn(compulsory),
        positionOrTime: clip(compulsory, 90),
        cite: cite(port),
      });
    }
  }
  return uniqBy(rows, (r) => `${r.stationName}|${r.positionOrTime}`).slice(0, 8);
}

function extractReporting(port) {
  const rows = [];
  for (const fact of splitFacts([...(port.reporting || []), ...(port.pilotage || [])])) {
    if (!/\b(VTS|Port Control|Traffic Centre|traffic service)\b/i.test(fact)) continue;
    if (/ice report|reported to be|sectors of the VTS|further details/i.test(fact)) continue;
    const named =
      /([A-ZÄÖÜØÅ][\wÄÖÜäöüßøåÌÌ'-]+(?:\s+[A-ZÄÖÜØÅ][\wÄÖÜäöüßøåÌ'-]+){0,4}\s+(?:Port\s+)?(?:VTS(?:\s+Centre)?|Vessel Traffic Service(?:\s+\(VTS\))?))/u.exec(
        fact,
      )?.[1] ||
      /([A-ZÄÖÜØÅ][\wÄÖÜäöüßøå'-]+(?:\s+Port)?\s+(?:Control|Traffic))/.exec(fact)?.[1] ||
      '';
    const station = clip(
      named && !/^(Vessel Traffic|Port Traffic|Traffic)$/i.test(named) ? named : `${port.name} VTS`,
      60,
    );
    if (/^(Contact|The|A)\b/.test(station)) continue;
    rows.push({
      stationName: station,
      vhfChannel: vhfIn(fact),
      position: firstCoord(fact),
      remarks: clip(fact, 140),
      cite: cite(port),
    });
  }
  const ranked = rows.sort((a, b) => Number(!!b.position) - Number(!!a.position));
  const unique = uniqBy(ranked, (r) =>
    r.stationName
      .toLowerCase()
      .replace(/vessel traffic service|\(vts\)|vts centre|vts/g, '')
      .replace(/[^a-z0-9]+/g, ''),
  );
  return unique.slice(0, 6);
}

function extractAnchorages(port) {
  const rows = [];
  for (const fact of splitFacts([...(port.anchorages || []), ...(port.depths || [])])) {
    if (!/anchor/i.test(fact)) continue;
    if (/^(a |an )?(foul|obstruction|wreck|shoal)\b/i.test(fact)) continue;
    if (/prohibit|not permitted|not secure|insecure/i.test(fact) && !/designated anchorage/i.test(fact)) {
      continue;
    }
    const re = new RegExp(COORD_RE.source, 'gi');
    let m;
    while ((m = re.exec(fact))) {
      const before = fact.slice(Math.max(0, m.index - 42), m.index).replace(/\(\s*$/, '').trim();
      const named =
        /(Area\s+[A-Z0-9]+|FA\d+|No\s*\d+[a-z]?)(?:\s+anchorage(?:\s+area)?)?\s*$/i.exec(before)?.[1] ||
        `${port.name} anchorage`;
      rows.push({
        name: clip(named, 60),
        position: formatCoord(m),
        cite: cite(port),
      });
    }
  }
  return uniqBy(rows, (r) => `${r.name}|${r.position}`).slice(0, 8);
}

function extractNoGo(port) {
  const rows = [];
  for (const fact of splitFacts([...(port.hazards || []), ...(port.anchorages || []), ...(port.depths || [])])) {
    if (!/prohibit|obstruction|wreck|foul|dangerous|no anchoring|anchoring is prohibited/i.test(fact)) {
      continue;
    }
    const pos = firstCoord(fact);
    if (!pos && !/prohibit/i.test(fact)) continue;
    rows.push({
      area: clip(pos ? `${port.name} ${pos}` : port.name, 70),
      description: clip(fact, 150),
      cite: cite(port),
    });
  }
  return uniqBy(rows, (r) => r.description).slice(0, 8);
}

function extractTraffic(port) {
  const rows = [];
  for (const fact of splitFacts([...(port.traffic || []), ...(port.directions || []), ...(port.reporting || [])])) {
    if (!/traffic separation|TSS|heavy traffic|traffic density|ferry/i.test(fact)) continue;
    rows.push({
      area: port.name,
      description: clip(fact, 150),
      cite: cite(port),
    });
  }
  return uniqBy(rows, (r) => r.description).slice(0, 6);
}

function regionalReports(port, pos) {
  const rows = [];
  const lat = pos.lat;
  const lon = pos.lon;
  const name = port.name.toLowerCase();
  const inGulf =
    (lat != null && lon != null && lat >= 58.9 && lat <= 60.6 && lon >= 22.0 && lon <= 28.4) ||
    /helsinki|tallinn|kotka|hamina|porvoo|hanko|muuga|paldiski|sköldvik|skoldvik|kilpilahti/.test(name);
  if (inGulf) {
    rows.push({
      stationName: 'GOFREP',
      vhfChannel: '',
      position: '',
      remarks: 'Mandatory ship reporting in the Gulf of Finland. Report format: ALRS Vol 6.',
      cite: 'NP20 1.61',
    });
  }
  const inSound =
    (lat != null && lon != null && lat >= 55.25 && lat <= 56.25 && lon >= 12.3 && lon <= 13.05) ||
    /københavn|kobenhavn|copenhagen|helsingør|helsingor|helsingborg|malmö|malmo|landskrona/.test(name);
  if (inSound) {
    rows.push({
      stationName: 'SOUNDREP',
      vhfChannel: '',
      position: '',
      remarks: 'Mandatory reporting in the Sound. Vessels of 300 gt and over. Channel: ALRS Vol 6.',
      cite: 'NP18 ch.1',
    });
  }
  const inBelt =
    (lat != null && lon != null && lat >= 54.7 && lat <= 55.9 && lon >= 10.55 && lon <= 11.35) ||
    /korsør|korsor|nyborg|sprogø|sprogo/.test(name);
  if (inBelt) {
    rows.push({
      stationName: 'BELTREP',
      vhfChannel: '',
      position: '',
      remarks: 'Mandatory reporting in the Great Belt Traffic area. Details: ALRS Vol 6.',
      cite: 'NP18 ch.1',
    });
  }
  return rows;
}

const ports = [];
for (const book of books) {
  for (const port of loadPorts(book)) {
    const pos = portPosition(port);
    const reporting = uniqBy(
      [...extractReporting(port), ...regionalReports(port, pos)],
      (r) => `${r.stationName}|${r.remarks}`,
    );
    ports.push({
      id: port.id,
      name: port.name,
      search: port.search || '',
      book: port.book,
      paragraph: port.paragraph,
      page: port.page,
      position: pos.position,
      lat: pos.lat,
      lon: pos.lon,
      depthNote: depthNote(port),
      picks: {
        reporting,
        bridges: extractBridges(port),
        traffic: extractTraffic(port),
        noGo: extractNoGo(port),
        pilotage: extractPilotage(port),
        anchorages: extractAnchorages(port),
      },
    });
  }
}

const catalog = {
  version: 1,
  builtFrom: books,
  portCount: ports.length,
  ports,
};

const outApp = resolve(root, 'pilot-library/app/port-picks.json');
const outPublic = resolve(root, 'public/pilot-library/port-picks.json');
mkdirSync(dirname(outApp), { recursive: true });
mkdirSync(dirname(outPublic), { recursive: true });
const json = JSON.stringify(catalog);
writeFileSync(outApp, json);
writeFileSync(outPublic, json);

function show(name) {
  const hits = ports.filter((p) => p.name === name);
  for (const p of hits) {
    const counts = Object.fromEntries(Object.entries(p.picks).map(([k, v]) => [k, v.length]));
    console.log(name, p.id, counts, 'depth:', p.depthNote);
    console.log('  bridges', p.picks.bridges.map((b) => `${b.name} ${b.verticalClearance} ${b.position}`));
    console.log('  pilot', p.picks.pilotage.map((b) => `${b.stationName} ${b.positionOrTime}`));
    console.log('  report', p.picks.reporting.map((b) => b.stationName));
    console.log('  anch', p.picks.anchorages.map((b) => `${b.name} ${b.position}`));
  }
}

console.log('ports', ports.length, 'bytes', json.length);
show('Hamburg');
show('Fredericia');
show('Helsinki');
show('Rīga');
show('Klaipėda');
