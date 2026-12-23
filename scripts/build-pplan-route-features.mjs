/**
 * Compact route features for P.PLAN auto-fill.
 * Reporting zones use published limits. Bridges keep published clearance and a coordinate.
 * Full pilot text is not copied. VHF channels are left out.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const books = ['NP18', 'NP19', 'NP20', 'NP55'];

const COORD_RE =
  /(\d{1,2})\s*[°q]\s*(\d{1,2})(?:['′c][.\s]*(\d+(?:\.\d+)?)|[.](\d+))?\s*['′c]?\s*([NS])\s+(\d{1,3})\s*[°q]\s*(\d{1,2})(?:['′c][.\s]*(\d+(?:\.\d+)?)|[.](\d+))?\s*['′c]?\s*([EW])/gi;

function dm(deg, min, hemi) {
  const value = Number(deg) + Number(min || 0) / 60;
  return hemi === 'S' || hemi === 'W' ? -value : value;
}

function minuteValue(whole, frac) {
  const base = Number(whole) || 0;
  if (!frac) return base;
  return base + Number(`0.${String(frac).replace('.', '')}`);
}

function parseCoordMatch(m) {
  const latFrac = m[3] || m[4] || '';
  const lonFrac = m[8] || m[9] || '';
  const latMin = minuteValue(m[2], latFrac);
  const lonMin = minuteValue(m[7], lonFrac);
  return {
    lat: dm(m[1], latMin, m[5]),
    lon: dm(m[6], lonMin, m[10]),
    text: `${m[1]}°${latFrac ? `${m[2]}.${latFrac}` : m[2]}'${m[5]} ${m[6]}°${lonFrac ? `${m[7]}.${lonFrac}` : m[7]}'${m[10]}`,
  };
}

function coordsIn(text) {
  const out = [];
  const re = new RegExp(COORD_RE.source, 'gi');
  let m;
  while ((m = re.exec(String(text || '')))) out.push(parseCoordMatch(m));
  return out;
}

function clip(text, max = 80) {
  const s = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1).trim()}…`;
}

function clearanceOf(text) {
  const raised =
    /vertical clearances?(?: of)?\s+(\d+(?:\.\d+)?)\s*m when (?:fully )?raised and\s+(\d+(?:\.\d+)?)\s*m when lowered/i.exec(
      text,
    ) ||
    /vertical clearances? of\s+(\d+(?:\.\d+)?)\s*m when raised and\s+(\d+(?:\.\d+)?)\s*m when lowered/i.exec(
      text,
    );
  if (raised) return `${raised[1]} raised / ${raised[2]} lowered`;
  const single =
    /vertical clearance(?:s)?(?: in the centre)?(?: of)?\s+(\d+(?:\.\d+)?)\s*m/i.exec(text) ||
    /minimum vertical clearance of\s+(\d+(?:\.\d+)?)\s*m/i.exec(text) ||
    /Vertical clearance:\s*(\d+(?:\.\d+)?)\s*m/i.exec(text) ||
    /has a vertical clearance of\s+(\d+(?:\.\d+)?)\s*m/i.exec(text) ||
    /vertical clearance of\s+(\d+(?:\.\d+)?)\s*m/i.exec(text);
  return single ? single[1] : '';
}

function widthOf(text) {
  const m =
    /navigable width of\s+(\d+(?:\.\d+)?)\s*m/i.exec(text) ||
    /navigational width of\s+(\d+(?:\.\d+)?)\s*m/i.exec(text);
  return m ? m[1] : '';
}

function bridgeName(text, fallback) {
  const beforeCoord = String(text || '').split(/\d{1,2}\s*[°q]/)[0] || '';
  const named =
    /([A-ZÄÖÜØÅ][\wÄÖÜäöüßøåØÅ'-]{1,28}(?:\s+[A-ZÄÖÜØÅ][\wÄÖÜäöüßøåØÅ'-]{1,20}){0,3}\s*(?:Bridge|brücke|Broen|bron|Bro|bro|Silta|Brücke))\s*$/.exec(
      beforeCoord.trim(),
    ) ||
    /([A-ZÄÖÜØÅ][\wÄÖÜäöüßøåØÅ'-]{1,28}(?:\s+[A-ZÄÖÜØÅ\d][\wÄÖÜäöüßøåØÅ'-]{0,20}){0,3}\s*(?:Bridge|brücke|Broen|bron|Bro|bro|Silta|Brücke))/.exec(
      text,
    ) ||
    /((?:fixed|lifting|lift|road|rail|bascule|suspension|swing)(?:\s+and\s+rail)?\s+bridges?)/i.exec(
      text,
    );
  let name = clip(named?.[1] || '', 70);
  if (!name || /bridge signals|vertical clearance|^(the|a|two|and)\b/i.test(name)) {
    name =
      fallback && /\b(bridge|brücke|bro)\b/i.test(fallback) && !/general information/i.test(fallback)
        ? clip(fallback, 70)
        : 'Bridge';
  }
  if (/spanned by|limiting conditions|side channel|approach to|harbour \(|bridges and locks/i.test(name)) {
    name = 'Bridge';
  }
  return name;
}

function sentences(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=\.)\s+(?=\d+\s+|[A-ZÄÖÜØÅ])/)
    .map((part) => part.replace(/^\d+\s+/, '').trim())
    .filter(Boolean);
}

function loadJson(rel) {
  return JSON.parse(readFileSync(resolve(root, rel), 'utf8'));
}

function pushBridge(out, row) {
  if (!row.name || !row.verticalClearance) return;
  if (!Number.isFinite(row.lat) || !Number.isFinite(row.lon)) return;
  if (row.lat < 50 || row.lat > 66 || row.lon < 2 || row.lon > 32) return;
  out.push(row);
}

function extractFromFacts(facts, meta, fallbackCoord) {
  const rows = [];
  const parts = [];
  for (const fact of facts || []) parts.push(...sentences(fact));
  for (let i = 0; i < parts.length; i++) {
    const text = parts[i];
    const prev = parts[i - 1] || '';
    const bridgeWord = /\b(bridge|brücke|broen|bron|silta|bro)\b/i;
    const clearance = clearanceOf(text);
    if (!clearance) continue;
    if (!bridgeWord.test(text) && !bridgeWord.test(prev) && !/Vertical clearance:/i.test(text)) {
      continue;
    }
    if (/overhead|power cable|\bcables?\b/i.test(text) && !bridgeWord.test(text)) {
      continue;
    }
    const here = coordsIn(text);
    const prevCoord = !here.length && bridgeWord.test(prev) ? coordsIn(prev)[0] : null;
    const use = here[0] || prevCoord || null;
    if (!use) continue;
    const name = bridgeName(here.length ? text : `${prev} ${text}`, meta.heading);
    if (!name) continue;
    pushBridge(rows, {
      name,
      lat: use.lat,
      lon: use.lon,
      position: use.text,
      verticalClearance: clearance,
      horizontalClearance: widthOf(text),
      cite: meta.cite,
      reachNm: 1.2,
    });
  }
  return rows;
}

function extractLookup() {
  const rows = [];
  for (const rec of loadJson('pilot-library/lookup/bridges.json')) {
    const fallback = rec.coordinates?.[0]
      ? {
          lat: rec.coordinates[0].lat,
          lon: rec.coordinates[0].lon,
          text: rec.coordinates[0].text,
        }
      : null;
    rows.push(
      ...extractFromFacts(rec.facts, {
        heading: rec.heading,
        cite: `${rec.book} ${rec.paragraph} p.${rec.page}`,
      }, rec.coordinates?.length === 1 ? fallback : null),
    );
  }
  return rows;
}

function extractPorts() {
  const rows = [];
  for (const book of books) {
    for (const port of loadJson(`pilot-library/pilots/${book}/ports.json`)) {
      const fallback = port.coordinates?.[0]
        ? {
            lat: port.coordinates[0].lat,
            lon: port.coordinates[0].lon,
            text: port.coordinates[0].text,
          }
        : null;
      rows.push(
        ...extractFromFacts(
          [...(port.bridges || []), ...(port.directions || [])],
          {
            heading: `${port.name} bridge`,
            cite: `${port.book} ${port.paragraph} p.${port.page}`,
          },
          null,
        ),
      );
      void fallback;
    }
  }
  return rows;
}

function dedupe(rows) {
  const out = [];
  for (const row of rows) {
    const hit = out.find(
      (prev) =>
        Math.abs(prev.lat - row.lat) < 0.01 &&
        Math.abs(prev.lon - row.lon) < 0.015 &&
        prev.verticalClearance === row.verticalClearance,
    );
    if (hit) {
      const weak = /^(bridge|fixed bridge|road bridge|rail bridge|bascule bridge)$/i;
      if (weak.test(hit.name) && !weak.test(row.name)) hit.name = row.name;
      else if (row.name.length > hit.name.length && !weak.test(row.name) && hit.name !== row.name) {
        if (weak.test(hit.name) || hit.name.length < 8) hit.name = row.name;
      }
      if (!hit.horizontalClearance && row.horizontalClearance) {
        hit.horizontalClearance = row.horizontalClearance;
      }
      if ((row.reachNm || 0) > (hit.reachNm || 0)) hit.reachNm = row.reachNm;
      continue;
    }
    out.push({ ...row });
  }
  return out;
}

function curatedBridges() {
  return [
    {
      name: 'Storebælt West Bridge',
      lat: 55.295,
      lon: 10.836667,
      position: "55°17.70'N 10°50.20'E",
      verticalClearance: '18',
      horizontalClearance: '',
      cite: 'NP18 8.16 p.237',
      reachNm: 3.2,
    },
    {
      name: 'Storebælt East Bridge',
      lat: 55.3525,
      lon: 11.125833,
      position: "55°21.15'N 11°07.55'E",
      verticalClearance: '65',
      horizontalClearance: '',
      cite: 'NP18 8.16 p.237',
      reachNm: 3.2,
    },
    {
      name: 'Øresund Bridge',
      lat: 55.599167,
      lon: 12.7525,
      position: "55°35.95'N 12°45.15'E",
      verticalClearance: '55',
      horizontalClearance: '',
      cite: 'NP18 6.149',
      reachNm: 3,
    },
    {
      name: 'Lillebælt East Bridge',
      lat: 55.5185,
      lon: 9.75,
      position: "55°31.11'N 9°45.00'E",
      verticalClearance: '44',
      horizontalClearance: '',
      cite: 'NP18 9.12',
      reachNm: 1.5,
    },
    {
      name: 'Lillebælt West Bridge',
      lat: 55.5175,
      lon: 9.709667,
      position: "55°31.05'N 9°42.58'E",
      verticalClearance: '33',
      horizontalClearance: '210',
      cite: 'NP18 9.12',
      reachNm: 1.5,
    },
    {
      name: 'Köhlbrandbrücke',
      lat: 53.521667,
      lon: 9.94,
      position: "53°31.30'N 9°56.40'E",
      verticalClearance: '49',
      horizontalClearance: '',
      cite: 'NP55 7.118',
      reachNm: 1.2,
    },
    {
      name: 'Kattwyk Lifting Bridge',
      lat: 53.494167,
      lon: 9.951667,
      position: "53°29.65'N 9°57.10'E",
      verticalClearance: '50 raised / 4.6 lowered',
      horizontalClearance: '90',
      cite: 'NP55 7.118',
      reachNm: 1.2,
    },
    {
      name: 'Rethe Lifting Bridge',
      lat: 53.504167,
      lon: 9.966667,
      position: "53°30.25'N 9°58.00'E",
      verticalClearance: '50 raised / 3.4 lowered',
      horizontalClearance: '42',
      cite: 'NP55 7.118',
      reachNm: 1.2,
    },
  ];
}

function ring(points) {
  return points.map(([lat, lon]) => [Number(lat.toFixed(6)), Number(lon.toFixed(6))]);
}

function reportingZones() {
  const gofrep = [
    [59.555, 22.5],
    [59.608333, 22.635],
    [59.635, 22.856667],
    [59.656667, 23.351667],
    [59.783333, 24.206667],
    [59.796667, 24.331667],
    [59.816667, 24.488333],
    [59.891667, 24.785],
    [59.921667, 24.93],
    [59.943333, 25.17],
    [59.931667, 25.471667],
    [59.928333, 25.583333],
    [59.931667, 25.62],
    [59.976667, 26.016667],
    [60.013333, 26.075],
    [60.038333, 26.188333],
    [60.046667, 26.295],
    [60.153333, 26.491667],
    [60.161667, 26.611667],
    [60.19, 26.741667],
    [60.2, 26.765],
    [60.2, 27.223333],
    [60.2, 27.293333],
    [60.171667, 27.181667],
    [60.141667, 27.07],
    [60.141667, 26.958333],
    [60.136667, 26.908333],
    [60.083333, 26.816667],
    [60.148333, 26.816667],
    [60.108333, 26.633333],
    [60.101667, 26.536667],
    [60.083333, 26.5],
    [59.95, 26.5],
    [59.938333, 26.435],
    [59.9, 26.151667],
    [59.815, 26.02],
    [59.826667, 25.576667],
    [59.703333, 24.48],
    [59.576667, 23.951667],
    [59.481667, 23.52],
    [59.483333, 23.19],
    [59.47, 23.141667],
    [59.456667, 23.106667],
    [59.291667, 22.731667],
    [59.295, 22.601667],
    [59.27, 22.396667],
    [59.245, 22.306667],
    [59.056667, 21.848333],
    [59.035, 21.816667],
    [59.166667, 21.5],
  ];

  return [
    {
      id: 'gofrep',
      stationName: 'GOFREP',
      remarks: 'Enter GOFREP area. MSC.231(82); NP20 1.60',
      kind: 'polygon',
      ring: ring(gofrep),
    },
    {
      id: 'soundrep',
      stationName: 'SOUNDREP',
      remarks: 'Enter SOUNDREP area. MSC.314(88)/REV.1; NP18 1.59',
      kind: 'polygon',
      ring: ring([
        [56.109667, 12.183333],
        [56.233333, 12.183333],
        [56.301333, 12.289833],
        [56.301333, 12.448],
        [56.08, 12.62],
        [55.82, 12.86],
        [55.55, 12.96],
        [55.3815, 13.032167],
        [55.166667, 12.908333],
        [55.166667, 12.454667],
        [55.290667, 12.454667],
        [55.33, 12.42],
        [55.330167, 12.455],
        [55.554667, 12.592167],
        [55.78, 12.55],
        [55.98, 12.4],
        [56.05, 12.28],
      ]),
    },
    {
      id: 'beltrep',
      stationName: 'BELTREP',
      remarks: 'Enter BELTREP area. MSC.332(90)/REV.1; NP18 1.59',
      kind: 'polygon',
      ring: ring([
        [55.6, 10.633333],
        [55.783333, 10.633333],
        [56, 10.933333],
        [56, 11.283333],
        [55.7, 11.22],
        [55.4, 11.2],
        [55.2, 11.256667],
        [55.14, 11.15],
        [55.083333, 11.15],
        [55.083333, 10.935],
        [55, 10.811667],
        [55.02, 10.733333],
        [55.28, 10.68],
        [55.48, 10.65],
      ]),
    },
    {
      id: 'german-bight',
      stationName: 'German Bight VTS',
      remarks: "Sailing plan on passing 7°10'E from W or 54°20'N from N. NP55 1.118",
      kind: 'lines',
      lines: [
        {
          a: [53.45, 7.166667],
          b: [55.05, 7.166667],
          enter: 'eastbound',
        },
        {
          a: [54.333333, 6.2],
          b: [54.333333, 8.9],
          enter: 'southbound',
        },
      ],
    },
  ];
}

const extracted = dedupe([...extractLookup(), ...extractPorts()]);
const bridges = dedupe([...curatedBridges(), ...extracted]).map((row, index) => ({
  id: `bridge-${index + 1}`,
  name: row.name,
  lat: Number(row.lat.toFixed(6)),
  lon: Number(row.lon.toFixed(6)),
  position: row.position,
  verticalClearance: row.verticalClearance,
  horizontalClearance: row.horizontalClearance || '',
  cite: row.cite,
  reachNm: row.reachNm || 1.2,
}));

const catalog = {
  version: 1,
  reporting: reportingZones(),
  bridges,
};

const outDir = resolve(root, 'public/pilot-library');
mkdirSync(outDir, { recursive: true });
const outFile = resolve(outDir, 'route-features.json');
writeFileSync(outFile, `${JSON.stringify(catalog)}\n`);
console.log(`route-features: ${catalog.reporting.length} reporting, ${bridges.length} bridges`);
const sample = bridges.filter((b) =>
  /kohlbrand|köhlbrand|kattwyk|rethe|storeb|lilleb|øresund|oresund/i.test(b.name),
);
for (const row of sample) {
  console.log(`${row.name} | ${row.position} | ${row.verticalClearance} | ${row.cite}`);
}
