# P.PLAN — implementation prompt (work in progress)

> **Status:** `READY TO BUILD` (2026-12-16) — implement from this prompt; refine UKC/tide OCR details as needed during build.
> Update this document if product rules change.

---

## 0. Goal

Add a main-nav tab **P.PLAN** (next to **PHONE**) — one working form in CREW that holds **all** data needed by the voyage-plan paperwork.

From that single form the user **picks one of the templates** and the app generates the **original file filled** (layout/locked formulas untouched):

| # | Template | Path (user reference) |
|---|----------|------------------------|
| A | UKC Calculation | `C:\Users\wtopm\Downloads\PPlan\2M-0103_UKC_Calculation.xlsx` |
| B | Voyage Plan | `C:\Users\wtopm\Downloads\PPlan\2M-0101_Voyage_Plan.docx` |

**Auxiliary import (not a generate target):** MACS3 Condition Summary PDF, e.g.  
`C:\Users\wtopm\Downloads\PPlan\20261211 DEBRV.pdf` — used to **load missing** drafts / displacement / density / bunkers / GM / cargo figures into the P.PLAN form.

**Reuse existing CREW:** Settings ship fields, `shipSpeeds`, Home ports/dates, **ETA waypoints + coordinates + Ship LT / route**, FUEL bunker figures where useful, crew ranks for signatures.

---

## 1. Product / UX

### Nav

- Order: `Home · DG · ETA · FUEL · PHONE · **P.PLAN** · Settings`
- Route: `/pplan` · `AppSection = 'pplan'` · warm path like other main tabs.

### Page idea

1. **P.PLAN → Settings (button)** — one-time vessel particulars (LOA, Breadth, LBP, keel height, aft→highest, FW allowance, ship speeds, …). User fills **once**; not mixed into every voyage screen.
2. **Voyage working form** — sheet-by-sheet fields for 2M-0101 / UKC (grey = fill). Auto-pull from Home / ETA / DEBRV where mapped.
3. **Import** — MACS3 DEBRV.pdf (and later `.mxml` if available).
4. **Generate** — choose **2M-0103** or **2M-0101** → download/open filled original.

### Guards / toasts (agreed)

- If a feature needs **Route CSV** / ECDIS points and `etaLibrary.importedRoute` is empty → **notify** user to import CSV in ETA (do not silently invent coords).
- If **Home ports** (current / next) do **not match** open ETA draft `fromPort` / `toPort` → **notify** to load/correct the ETA plan so TZ and ETD/ETA stay consistent.

Principle: **one form → many outputs**. Do not maintain separate disconnected editors per file.

---

## 2. Data sources (pull vs enter vs import)

### 2.1 Already in CREW — bind, do not duplicate

| Need | Source |
|------|--------|
| Ship name | `ship.name` |
| Voyage No. | `ship.voyageNumber` (edit on P.PLAN too) |
| Keel → max height | `ship.heightKeelToMastTop` |
| Moulded depth | `ship.mouldedDepth` |
| Present draft F/A | `ship.draftFore` / `ship.draftAft` (seed; voyage can override) |
| Ports | `ship.lastPortOfCall` / `portOfCall` / `nextPortOfCall` + ports list |
| Arrival / departure dates | `ship.dateOfArrival` / `dateOfDeparture` |
| Ship LT / TZ hours | `etaLibrary.shipUtcOffsetHours` |
| **GPS points / names / lat-lon** | `etaLibrary.waypoints` (+ route CSV points / bindings) |
| Telegraph RPM / kn / FO mt/h | `shipSpeeds` |
| Crew names for signatures | `crew` by rank (Master, C/O, 2/O, 3/O) |
| Bunker ROB (optional later) | `fuelLibrary` |

### 2.2 New vessel fields (fill once)

| Field | Used by |
|-------|---------|
| LOA [m] | UKC squat / air-draft geometry |
| Breadth [m] | UKC |
| LBP [m] | UKC |
| Aft draft to highest Point [m] | UKC Air Draft formula |
| FW Allowance [mm] | UKC Density Allowance |

**Decision (2026-12-16):** one-time vessel fields live behind **P.PLAN → Settings** button (dedicated modal/page), not the global Settings gear unless we later mirror them. Store in `pplanLibrary.vessel` (or shared ship fields surfaced only from P.PLAN Settings — final store shape at build time). User fills once per vessel.

### 2.3 New voyage / P.PLAN fields (form owns these)

Everything required by **either** template that is not already covered above, including:

- UKC Dep/Sea/Arr green inputs (see §3.A)
- Voyage Plan header extras (second TZ, densities, ETD/ETA datetimes)
- Position-fixing intervals, bunker reserve table, loading condition, ISPS text, publications, weather/tidal refs, reporting stations, special areas, bridges, traffic, no-go, pilotage, anchorages, watch notes, tide HW/LW, WP table rows beyond ETA, signatures for 2M-0101

Store under `AppData.pplanLibrary` (feature store). **Independent of Home Save/Load.** User **saves/loads P.PLAN archives** by **date + port + voyage number**.

### 2.4 MACS3 DEBRV.pdf — import mapping (sample `20261211 DEBRV.pdf`)

PDF is 1 page “Condition Summary” (MACS3 / Navis). Extractable fields from sample:

| PDF text | → P.PLAN / UKC / 2M-0101 |
|----------|---------------------------|
| Vessel name | check vs `ship.name` |
| Voyage No | `ship.voyageNumber` |
| Current POL / Next POD (UNLOC e.g. DEEGB, LVBCT) | map to ports if possible |
| Density of Seawater | Dep (or current) density |
| Draught Fore / Mid / Aft (P) | Draft FWD/AFT (+ mid optional) |
| Trim | display / derived |
| GM' (corrected), GM Limit, GM Reserve | Voyage Plan loading condition |
| FRESH WATER / HFO / MDO / LO / ballast / sludge / other | Voyage Plan quantities + bunkers |
| Container mt / TEU / No. of containers | Cargo |
| Deadweight / Light Ship / Displacement | Displacement [t] for UKC |
| Max rel. BM/SF/TM % | optional notes |
| Timestamp / PEENE id | metadata only |

Parser: PDF text extract (same stack as other PDF tooling if present) → structured `Macs3DebrvSummary` → “Apply to form” with field checkboxes (don’t silently overwrite user edits without confirm).

Filename pattern example: `20261211 DEBRV.pdf` / inner `146DEBRV3.mxml` — later optional direct `.mxml` import if user supplies it.

### 2.5 ETA coordinates — first-class for P.PLAN

Already implemented:

- `etaLibrary.waypoints[]` — named GPS (lat/lon), reorderable
- Route CSV import + bindings to legs
- DDM helpers (`eta-gps.util`)

**Use in P.PLAN:**

| Consumer | How |
|----------|-----|
| UKC “Position of Minimum Chart Depth” lat/lon | Pick from ETA waypoint list **or** type; format like `06-57,8 N` / `079-50,9 E` |
| Voyage Plan Table 25 (WP No / Lat / Lon / Course / Dist / …) | Seed rows from ETA plan draft legs + waypoint GPS / CSV route; user completes UKC / fixing method columns |
| Bridges / pilot call positions | Same waypoint picker |

Do **not** fork a second GPS database — always read/write through ETA waypoint APIs (or shared util).

---

## 3. Templates

### File A — `2M-0103_UKC_Calculation.xlsx` (mapped)

- Sheet `2M-0103`, protected; write **unlocked inputs only**; keep formulas.
- Vessel header A7…M10 once (P.PLAN Settings). Formulas H33–N54 stay locked.
- Generate: clone blank template → set cells from `ship` + `pplanLibrary.ukc` → save/open.

#### A. Voyage block Dep / Sea / Arr (rows 15–26) — **AGREED 2026-12-16**

| Row | Departure | Sea Passage | Arrival | Source |
|-----|-----------|-------------|---------|--------|
| Port | `portOfCall` (current) | **N/A — do not write** (hatched) | `nextPortOfCall` | Home / same as Voyage Plan From/To |
| Date | ETA `departureDate` | **N/A — do not write** | ETA `arrivalDate` | Format `dd.mm.yyyy` |
| Draft FWD [m] | **same value** | **same** | **same** | One draught set (DEBRV Fore or ship/voyage draft) → copy to all three columns |
| Draft AFT [m] | **same** | **same** | **same** | One Aft value → all three |
| Displacement [t] | **same** | **same** | **same** | DEBRV Condition Summary → all three |
| Density [t/m³] | Dep density | Sea density | Arr density | Manual + **per-port presets** (as Voyage Plan); Sea often 1.025 default optional |

Port↔ETA mismatch toast still applies before generate.

#### A. Dynamic draft / UKC / Overhead (rows 30–54) — **AGREED 2026-12-16**

**Write (inputs) only — formulas stay locked:** squat (33), density allow (34), max dynamic draft (35), controlled depth (44), UKC (45), required UKC (46), compliance (47), height avail / air draft / overhead / compliance (50–52, 54).

| Row | Meaning | Fill rule |
|-----|---------|-----------|
| **30** Max Transit Speed [kn] | User picks from **`shipSpeeds`** (label + kn). **Defaults:** Dep & Arr → **SLOW AHEAD**; Sea → **FULL AHEAD**. Editable. |
| **31** Max Static Draft (inc. Hog/Sag) | = voyage draught used for UKC (same F/A policy: use **max(FWD,AFT)** or the single draft set). Copy to Dep/Sea/Arr. Hog/Sag not separately modeled — static draft ≈ sailing draft. |
| **32** Increase Draft due to List | **Heel/list allowance** (not squat — squat is row 33 formula). info.docx: heeling due to wind/turning. **Default `0`**, user editable per column. Optional later: calc from list angle + breadth. |
| **37–38** Lat/Lon min chart depth | Pick **CSV waypoint #** (from ETA Route CSV). Later presets: Dep = pilot-out WP, Sea = mid-route WP, Arr = pilot-in WP (user-configurable indices). Format DDM as Excel sample. |
| **39** Chart Depth [m] | **User** per column |
| **40** CATZOC [m] | UI: pick **A1 / A2 / B / C / D / U**. Auto value written as **negative** depth accuracy (IHO / 2M-01 §2.6.5.1): A1=`-(0.50+1%·depth)`, A2/B=`-(1.00+2%·depth)`, C=`-(2.00+5%·depth)`, D/U=user or conservative default. Uses chart depth of that column. |
| **41** Tide Height [m] | From tide import (PDF/screenshot grid §1.21) when available; else user |
| **42** Sea State Allowance [m] | Wave/swell margin, **negative**. Default **`0`**, user edits (sample often −0.5 harbour / larger at sea) |
| **43** Additional Correction Master [m] | Extra safety, **negative**. Default **`0`** (or −0.5 if company prefers — start **0**), user edits |
| **49** Overhead Obstruction [m] | Default **`n/a`**; user may set a number (e.g. bridge) |
| **53** Required UHC [m] | Keep template default **5** unless user changes |

Signatures E57…H68: same crew pickers / sigs as Voyage Plan §1.24 where roles overlap.

### File B — `2M-0101_Voyage_Plan.docx` (**confirmed** second generate target)

- No content controls (`sdt` = 0) — fill by **table cell text replace** (or bookmarks if we add them later). Keep Word layout.
- Fill sheet-by-sheet from user screenshots (grey = must fill). Pages below.

#### B. Page 1 / Table 0 — header (**AGREED 2026-12-16**, grey fields)

| Field (doc) | Source | Notes |
|-------------|--------|-------|
| Vessel | `ship.name` | From program |
| Voyage No. | `ship.voyageNumber` | From program |
| From | `ship.portOfCall` (current) | Home / voyage |
| To | `ship.nextPortOfCall` (next) | Home / voyage |
| Time Zone (left) | ETA draft `departureUtcOffsetHours` | Format e.g. `+2` |
| Time Zone (right) | ETA draft `arrivalUtcOffsetHours` | Format e.g. `+1` |
| ETD | ETA `departureDate` + `departureTime` | Format `dd.mm.yyyy HH:mm` |
| ETA | ETA `arrivalDate` + `arrivalTime` | Same format |
| Density (left/right) | Manual + **per-port density presets** | User types; can save density on a port and auto-fill From/To from that preset |

**Port ↔ ETA check:** compare Home From/To to ETA `fromPort`/`toPort` (normalized). On mismatch → toast: load/correct ETA before generate.

**Open ETA draft** = `etaLibrary.draft` (working plan on ETA page).

#### B. Page 2 — §§1.1–1.5 (**AGREED 2026-12-16**)

##### 1.1 Position fixing intervals → **P.PLAN Settings** (once)

Defaults (pre-fill; user may change later):

| Waters | Default |
|--------|---------|
| Open sea | `60 min.` |
| Coastal waters | `15 min.` |
| Pilotage waters | `6 min.` |

Stored in `pplanLibrary.settings.positionFixingIntervals` (or vessel settings blob). Written into Voyage Plan Table 1 on generate.

##### 1.2 Minimum safety reserve of bunkers → **P.PLAN working page**

Columns: High Sulphur (3.5%) | Low Sulphur (≤0.1%). Grey cells = editable / import targets.

| Row | HS (left) | LS (right) | Logic (**AGREED**) |
|-----|-----------|------------|---------------------|
| Quantity required for intended passage | calc / editable | calc / editable | User picks **which column** (HS or LS) is active for FO calc; **Recalc** button |
| Minimum safe reserve | calc | calc | Ocean → ×**3** days consumption; Sea/coastal → ×**2** (per form note) |
| Total quantity needed | auto | auto | **Sum of row1 + row2** (required + reserve) |
| Quantity on board before departure | **user** | **user** | Manual for sailing (DEBRV may seed later; user owns this row) |

UI: column selector (Left HS / Right LS), Recalc, Import DEBRV for other fields.

##### 1.3–1.4 Squat + draughts (**AGREED**)

Use Word formulas (restricted `2·CB·V²/100`, unrestricted `CB·V²/100`, `CB = DispVol/(L·B·D)` with L/B from vessel Settings, D from draught, Disp from DEBRV/density).

| Row | Source |
|-----|--------|
| Maximum draught on departure (fwd/aft) | DEBRV Fore/Aft |
| Expected draught on arrival (fwd/aft) | **Same as departure** |
| Expected maximum draught including squat (fwd/aft) | **departure draught + calculated squat** (both F and A) |

##### 1.5 Loading condition → **P.PLAN working page** + DEBRV

| Field | Source |
|-------|--------|
| GM corrected | DEBRV GM' (corrected) |
| Rolling period | **Formula from GM** (find standard / user will supply if missing) |
| Rolling amplitude | manual for now (or later formula) |
| Cargo | DEBRV Container mt |
| Ballastwater | DEBRV |
| Freshwater | DEBRV |
| Bunkers (mt) | sum HFO+LO+MDO from DEBRV |

#### B. Page 2–3 continuity — Bunkers total (**AGREED**)

Field **Bunkers: ___ mt** (end of §1.5 / top of page 3):

- On **Import condition (DEBRV)**: set to **sum** of  
  `HEAVY FUEL O.` + `LUBRIC.OIL` + `MAR.DIESEL O.`  
  (sample: 420 + 49 + 45 = **514 mt**).
- Also show/edit on working P.PLAN; user may override after import.

#### B. Page 3 — §§1.6–1.11 (**AGREED 2026-12-16**)

##### 1.6 Minimum UKC compliance → working page **checkbox**

- UI: checkbox (Word behaviour: click → `X` / Yes in cell).
- **If 2M-0103 Compliance is available** (computed Yes/No) → fill **both** Word 1.6 and keep Excel compliance in sync / same value on generate.
- User can still override checkbox.

##### 1.7 Ship security (ISPS) → from **global Settings**

- Value: `ship.presentMarsecLevel` (MARSEC 1–3 already on Settings / SHIP INFORMATION).
- Grey field on form = that level (e.g. `1`). Do not duplicate a second security store.

##### 1.8 + 1.9 Publications / tides refs → **P.PLAN Settings** (remember once)

Separate persistent fields (user types once, reused on later plans). Example shape from user’s sample list:

| Key | Example |
|-----|---------|
| Admiralty Sailing Directions (route / landmarks) | e.g. `eNP - 55, 19, 18` |
| Admiralty List of Lights and Fog Signals | e.g. `ADLL` |
| Admiralty List of Radio Signals | e.g. `ADRS 1345, ADRS 2, ADRS 6` |
| NAVTEX Areas | e.g. `Selected stations: F, J, S` |
| Admiralty Sailing Directions (tidal §1.9) | may share ASD or separate line |
| Admiralty Tide Tables | e.g. `ADP TOTAL TIDE` |
| Pilot Charts / Routeing Charts | free text |
| Others / eNP-100 etc. | free text |
| NAVAREA warnings note | e.g. `Navarea 1 warnings attached` |
| Weather routeing available? | enum: `available` \| `not available` |

Store under `pplanLibrary.settings.publications` (persisted with vessel defaults).

##### 1.10 Weather → working page + library

1. **Summary** — 2–4 short lines (voyage-specific).
2. Optional structured chips (wind/sea/vis) if useful.
3. **Weather chart stations** (max 3 rows): Station | Frequency | Time (UTC)  
   - Edit on voyage **and** **save into catalog** / pick existing station presets (same pattern as Bridges libraries).

##### 1.11 Special emergency / contingency arrangements → working page

Meaning: free-text **passage-specific emergency plans** beyond standing SMS checklists — what the bridge team should do if something goes wrong on **this** voyage (refuge ports, abort points, heavy-weather diversion, piracy/security escalation, equipment limitations, medical, pollution, etc.).

UI: 2–4 multi-line text rows (as in Word). Empty OK. No auto-fill from CREW unless later linked.

#### B. Page 4-ish — §§1.12–1.13 (**AGREED 2026-12-16**)

##### 1.12 Environmental considerations → working page

Word Table 12: **max 10 rows** (fixed template capacity).

| Column | Type |
|--------|------|
| Name of transited Special Area | text |
| Date/Time Entering Special Area | text/datetime |
| Date/Time Leaving Special Area | text/datetime |
| MARPOL Annex I Oil | checkbox |
| MARPOL Annex V Garbage | checkbox |
| MARPOL Annex VI ECA | checkbox |

UI: **Add row** until `rows.length === 10`; disable Add at cap; allow delete/clear. Empty table OK (still generate blank rows).

Below table (also editable, optional):

1. Checkbox: “Vessel will be transiting Special Area(s) acc. MARPOL I and/or MARPOL VI – Ch. Eng. advised accordingly”
2. Checkbox: “The intended route considers the marine environmental protection measures…”
3. **Special measures…** — **3** short text lines

##### 1.13 Reporting → working page

Word: **max 3 rows** — “Reports must be given to following stations:”

| Column | Type |
|--------|------|
| Station name | text (user typed) |
| VHF Channel | text |
| Position | text (may later pick ETA waypoint — optional) |
| Remarks | text |

UI: Add row up to 3; empty OK.

##### Word-safe generate rules (always)

- Never exceed template row counts (1.12 ≤ 10, 1.13 ≤ 3, WP table ≤ template rows, etc.).
- Only write into known table cells / runs; do not insert/delete Word table rows unless mapped safely.
- Truncate or reject oversized strings with toast (soft max per cell, e.g. 120–200 chars) so layout does not explode.
- Checkbox → exact tokens Word expects (`X` / empty), not random unicode.
- Dates: one agreed format (`dd.mm.yyyy HH:mm` or as in sample) before write.
- Validate required cross-links (ports↔ETA, CSV if WP coords needed) **before** generate; abort with clear errors rather than half-written file.
- Work on a **copy** of the blank template; never mutate the master asset.

#### B. §§1.14–1.18 — voyage tables + **reusable libraries** (**AGREED 2026-12-16**)

Pattern for each: edit rows on the **voyage** form (Add up to Word max) **and** maintain a **catalog** of presets (add / edit / delete). On a new P.PLAN: **Pick from library** → append/fill next free voyage row (respect cap).

**UX (build):** dedicated sub-panels or tabs under P.PLAN, e.g.  
`Voyage · Libraries` with chips/tabs: **Bridges | Traffic | No-Go | Pilotage | Anchorages**.  
Each library: searchable list + “Use in plan” / “Save current row to library”. Keep it clean (same spirit as ETA GPS points / ports lists).

| § | Word table | Max data rows | Columns | Notes |
|---|------------|---------------|---------|-------|
| **1.14 Bridges** | T15 | **3** | Name, Position, Vertical Clearance, Horizontal Clearance | Plus field: **Minimum required vertical clearance for safe passage ___ m** (voyage or Settings default — prefer voyage with optional “save default”) |
| **1.15 Traffic** | T16 | **4** | Area, Description of Traffic | |
| **1.16 No-Go** | T17 | **4** | Area, Description / Precautions | |
| **1.17 Pilotage** | T18 | **4** | Pilotage from–to, Station name, VHF Channel, Position/time to be called | |
| **1.18 (Emergency) Anchorages** | T19 | **3** | Name, Position | |

Position fields: free text **or** pick ETA waypoint / CSV point (optional helper).

**Persistence:**

- Libraries → `pplanLibrary.catalogs.{bridges,traffic,noGo,pilotage,anchorages}[]` (survive across plans; independent of Home snapshots like other P.PLAN settings).
- Voyage selection → `pplanLibrary.voyage.{bridges,traffic,…}` capped arrays for generate.

Empty sections OK. Never write more rows than Word max.

#### B. §§1.19–1.20 (**AGREED 2026-12-16**)

##### 1.19 Nautical publications → working page

Checklist (each **Yes | No** exclusive pair, like Word):

1. Are all Nautical Publications up to date?
2. Are all voyage charts prepared, and passage planned berth to berth?
3. Are all voyage charts fully corrected to the latest available NtM?
4. **Last available weekly NtM edition?** — text field  
   - **Auto on new plan:** ISO week / year → `51/2026` (week of “create plan” / open new P.PLAN draft).  
   - User may edit anytime.
5. Digital publications: ECDIS / OneOcean / Regs4Ships up to date?

Store booleans + `ntmEdition` string on voyage draft. Generate: mark Yes/No cells exactly as template expects; write NtM string into grey box.

##### 1.20 Precautions at berth next port → working page

Optional free-text rows (user fills if wanted; empty OK):

| Label (fixed) | Input |
|---------------|--------|
| Specific watch arrangements | text |
| Specific security arrangements | text |
| Stowaways / Drug smuggling expected | text |
| Garbage regulations | text |
| Bunkers/Sludge to be taken/disposed | text |
| Others | text |
| Extra line 1–3 (blank labels in Word) | text (optional) |

Respect Word cell length caps on generate.

#### B. §§1.21–1.23 (**AGREED 2026-12-16**)

##### 1.21 Tide schedule next port → working page + **later import**

Word Table 21: grid **Date × HW/LW** — **5 data rows × 5 HW/LW columns** (+ date col) ≈ 5×6 cells (verify at build).

- Manual edit of all cells always available.
- **Future import (do not block first build):**  
  1. Upload **PDF** tide table → OCR/parse → fill grid  
  2. Upload **screenshot** (image) → OCR → fill grid  
  User confirms before apply. Store source path/name optional.
- Any other list/format OK if same info present (per Word note).

##### 1.22 Storage locations of route → working page

Word Table 22:

| | ECDIS | GPS | (extra slots…) |
|--|-------|-----|----------------|
| Location | (headers / labels) | | |
| Name | filename / route id | | |

- **Prefer auto from ETA Route CSV:** each saved/exported route file should be **numbered**; map into Name cells (ECDIS / GPS / extras) when possible.
- If CSV missing or names unclear → **notify** + allow **manual** fill (user always can edit).
- Cap writes to template column count (do not invent extra Word columns).

##### 1.23 Additional remarks → working page

- Single (or multi-line) **free text** field; empty OK.
- Soft max length on generate so Word line does not overflow.

#### B. §1.24 Voyage plan approval (**AGREED 2026-12-16**)

Roles in Word (fill **Name SURNAME / Rank** like sample; signature to the **right** of the name line):

| Slot | Rank label in template | UI |
|------|------------------------|-----|
| PREPARED BY | free / typically 2nd Officer | dropdown → pick crew |
| APPROVED BY | Master (fixed suffix) | dropdown → prefer Master rank |
| READ AND UNDERSTOOD | 1st Officer | dropdown |
| | 2nd Officer | dropdown |
| | 3rd Officer | dropdown |
| | (extra blank line) | optional 4th dropdown / leave empty |

**Data from CREW:**

- Name + rank from active crew list (`storage` crew / arrival or all non-archived).
- Format export text: **`FAMILY GIVEN / Rank`** (фамилия, потом имя — as second screenshot).
- **Signatures:** each crew member’s stored signature image (same as used elsewhere in docs) placed **to the right of the name** on generate when enabled.

**P.PLAN UI for 1.24:**

- Dedicated small **Signatures / Approval** panel (or subsection): five pickers (Prepared, Master, 1/O, 2/O, 3/O, optional extra).
- Pre-filter dropdowns by rank when possible (Master → Master; 1st Officer → Ch.Off / 1st Off; etc.) but allow any crew if rank missing.
- **Insert signatures** checkbox (default on or off — prefer **on** when signature exists, skip silently if missing + optional toast).
- Optional: remember last picks in `pplanLibrary.settings.approvalDefaults` for next plan.

**Word-safe generate:**

- Write name/rank text into grey name cells only.
- Embed signature images in fixed boxes / right of name without shifting table structure; if no image or checkbox off → leave signature area blank.
- Never invent people not in crew DB.

#### B. §1.25 Waypoint list (**AGREED 2026-12-16**)

Word Table 25 + FROM/TO line above table.

| Field | Source |
|-------|--------|
| FROM / TO | same as page 1 (`portOfCall` / `nextPortOfCall`) or ETA `fromPort`/`toPort` (keep consistent with port↔ETA check) |
| WP rows | **`etaLibrary.importedRoute.points`** (Route CSV already in ETA) |

**Column map (CSV → Word):**

| Word column | From ETA Route CSV point |
|-------------|--------------------------|
| WP No. | `index` (or row order) |
| Latitude | `lat` (format DDM / as elsewhere in app) |
| Longitude | `lon` |
| Course | `course` |
| Distance | `distanceNm` |
| Distance To Go | `ttlDistNm` (or remaining calc) |
| UKC | leave blank unless later linked |
| WP Bearing & Distance, Position Fixing Method | blank / optional later |
| Time Interval Position Fixing | blank or from §1.1 defaults by water type — optional later |

**Rules:**

- If no Route CSV imported → **toast**: import CSV in ETA first; do not invent WPs.
- Write at most **Word data-row capacity** (Table 25 rows minus header — verify at build; ~24). If CSV longer → fill first N + warn “truncated to N waypoints”.
- Never insert extra Word rows (Word-safe).
- Preview on P.PLAN working page (read-only table from CSV) optional but useful.

Generate: clone `.docx` → patch table cells → save/open.

#### B. Status — 2M-0101 sheet pass

Page/sections through **1.25** captured in this prompt. Ready for implementation when status → `READY TO BUILD` (after remaining open questions / File A UKC pass if desired).

---

## 4. Architecture (when building)

- `pplan.store.ts` mutations; `StorageService` selectors; additive `normalizePplanLibrary`.
- Section `'pplan'`; **omit** `pplanLibrary` (+ archives/catalogs) from Home `AppMainSnapshot`.
- Services: `pplan-ukc-excel.service.ts`, `pplan-voyage-plan-docx.service.ts`, `macs3-debrv-import.util.ts`.
- Templates: keep blank masters; **output folder** picker like **A&D** (`adWorkspace.folderPath` pattern) — generate filled file into that folder and/or open it.
- Density: voyage fields + **per-port density presets** (library on port or in P.PLAN Settings).
- UI: working form + Settings + Libraries + **Save/Load P.PLAN** (date/port/voyage) + Import DEBRV + Generate.
- Empty voyage defaults in shipped exe; §1.1 defaults 60/15/6.

### Build slices (order)

1. Nav + `/pplan` shell + `pplanLibrary` empty schema.
2. Vessel + shipSpeeds surface (shared fields).
3. UKC editor + export 2M-0103.
4. DEBRV PDF import → form.
5. Wire ETA waypoint picker into UKC positions + start WP table.
6. Rest of 2M-0101 fields UI + docx export.
7. Polish cross-fill (UKC compliance → Table 5, squat → Table 3, etc.).

---

## 5. Open questions

- [x] File B = `2M-0101_Voyage_Plan.docx`
- [x] One form feeds both generates; user picks which file
- [x] MACS3 DEBRV.pdf is auxiliary import
- [x] ETA waypoints/coords reused (no second GPS store)
- [x] One-time vessel data → **P.PLAN Settings button** (not global Settings as primary UX)
- [x] 2M-0101 page 1 header mapping (density = manual + port presets)
- [x] TZ left/right = ETA departure/arrival port offsets
- [x] ETD/ETA datetimes from ETA draft
- [x] From/To = current/next port; warn if ≠ ETA from/to
- [x] Missing Route CSV → notify user
- [x] §1.1 fixing intervals → P.PLAN Settings, defaults 60/15/6
- [x] §1.2–1.5 on working page; DEBRV import for drafts/GM/cargo/ballast/FW/ROB bunkers
- [x] Arrival draught = departure draught (for now)
- [x] Bunkers total mt = HFO+LO+MDO from DEBRV
- [x] §1.6 UKC compliance = checkbox
- [x] §1.7 security level = `ship.presentMarsecLevel`
- [x] Publications (§1.8–1.9 + sample keys) = P.PLAN Settings, remembered
- [x] §1.10 weather = voyage text + stations table (format proposed)
- [x] §1.11 = free-text contingency notes (explained)
- [x] §1.12 Special Areas: up to 10 rows + 2 checkboxes + 3 text lines; empty OK
- [x] §1.13 Reporting: up to 3 user-typed rows; empty OK
- [x] Generate: hard caps / validation so Word template is never broken
- [x] §§1.14–1.18: voyage rows + reusable catalogs (Bridges/Traffic/No-Go/Pilotage/Anchorages); Word row caps 3/4/4/4/3
- [x] Bridges: min required vertical clearance field
- [x] §1.19 Yes/No checklist + NtM week auto `WW/YYYY` on new plan (editable)
- [x] §1.20 berth precautions — optional text fields
- [x] §1.21 tide grid + planned PDF/screenshot OCR import (later)
- [x] §1.22 route storage names from numbered CSV / manual fallback
- [x] §1.23 additional remarks free text
- [x] §1.24 approval: crew dropdowns + format NAME / Rank; signatures right of names; insert-signatures checkbox / panel
- [x] §1.25 WP list from ETA Route CSV; max 24 Word rows; toast if no CSV; truncate+warn if longer
- [x] Draught including squat = draught + formula squat
- [x] Density manual + per-port presets / pick
- [x] §1.2 bunkers: pick HS/LS column, Recalc, reserve ×2 or ×3, total=req+reserve, ROB user-filled
- [x] Output folder like A&D; fill blank template → deliver ready file
- [x] Rolling period from GM formula (find or user supplies later); amplitude TBD
- [x] P.PLAN independent + Save/Load by date/port/voyage
- [x] Weather stations: voyage + catalog pick/create
- [x] §1.6 fill both Word and UKC Compliance when calculable
- [x] Approval names: FAMILY then GIVEN
- [x] UKC voyage block ports/dates/drafts/disp/density (Dep/Sea/Arr rules above)
- [x] UKC speeds from shipSpeeds (SLOW AHEAD pilot / FULL AHEAD sea); static draft from draught; list default 0; CATZOC from ZOC table; tide from import; 42/43 default 0; overhead n/a
- [ ] Exact rolling-period formula text (if not found in docs)
- [ ] Restricted vs unrestricted squat for Word 1.4 (Excel already has its own formulas)

---

## 6. Agent prompt (paste when READY TO BUILD)

```
Implement P.PLAN from docs/PPLAN_IMPLEMENTATION_PROMPT.md (status READY TO BUILD).

- Nav P.PLAN next to PHONE; /pplan; AppSection pplan; pplan.store + normalizer.
- One working form with ALL fields needed by 2M-0103 and 2M-0101 (bind existing ship/ETA/shipSpeeds/crew; add missing vessel + voyage fields).
- Generate: user selects 2M-0103.xlsx OR 2M-0101.docx → fill ORIGINAL template only on allowed inputs; keep locks/formulas/layout.
- Import: parse MACS3 DEBRV.pdf (Condition Summary) into form fields with confirm.
- Reuse etaLibrary.waypoints (+ route) for UKC lat/lon and Voyage Plan WP table — do not duplicate GPS storage.
- Follow CREW state/UI rules; tsc + build + tests for new util/store/normalizer.
```

---

## 7. Planning log

| Date | Note |
|------|------|
| 2026-12-16 | Kickoff. UKC Excel cell-mapped. |
| 2026-12-16 | Confirmed File B = `2M-0101_Voyage_Plan.docx` (26 tables mapped at high level). One form → generate either file. Auxiliary MACS3 `DEBRV.pdf` import mapped from sample. ETA waypoints/coords called out as shared GPS source for UKC positions + WP table. |
| 2026-12-16 | P.PLAN gets its own **Settings** button for one-time vessel fields. CSV missing → notify. **2M-0101 page 1** agreed: Vessel/Voyage from ship; From/To = current/next; TZ + ETD/ETA from ETA draft; port mismatch toast. Density still TBD. Sheet-by-sheet via grey screenshots. |
| 2026-12-16 | **Page 2:** §1.1 → Settings defaults 60/15/6. §1.2–1.5 on working P.PLAN + Import DEBRV. Dep=Arr draught. Squat-including draught parked (UKC later). |
| 2026-12-16 | **Page 3:** Bunkers = HFO+LO+MDO sum from DEBRV. §1.6 checkbox. §1.7 ← MARSEC from Settings. Pubs remembered in P.PLAN Settings. Weather voyage text+stations. §1.11 contingency free text. |
| 2026-12-16 | **§1.12–1.13:** Special Areas ≤10 rows + foot checkboxes + 3 texts; Reporting ≤3 rows user-typed; Word-safe caps/validation rules. |
| 2026-12-16 | **§1.14–1.18:** Libraries + pick-into-plan for Bridges/Traffic/No-Go/Pilotage/Anchorages; Word caps enforced; min bridge vertical clearance field. |
| 2026-12-16 | **§1.19–1.20:** Pubs checklist Yes/No; NtM auto week/year; berth precautions optional texts. |
| 2026-12-16 | **§1.21–1.23:** Tide grid + future PDF/screenshot import; route file names from numbered CSV or manual; remarks text. |
| 2026-12-16 | **§1.24:** Crew pickers (Prepared/Master/1–3/O); text like `FAMILY GIVEN / Rank`; crew signatures to the right; checkbox/panel to insert sigs. |
| 2026-12-16 | **§1.25:** Fill WP table from ETA Route CSV (No/Lat/Lon/Course/Dist/DTG); FROM/TO from ports; max 24 rows; no CSV → notify. 2M-0101 page pass largely complete. |
| 2026-12-16 | Decisions 2–10: squat=draft+formula; density manual+port presets; bunker recalc HS/LS ×2/×3; A&D-style out folder; rolling←GM; P.PLAN archive by date/port/voy; weather catalog; dual UKC compliance; FAMILY GIVEN. UKC greens still pending joint pass. |
| 2026-12-16 | **UKC top voyage grid:** Port Dep/Arr known; dates from ETA; Draft F/A identical all 3 cols; Displacement identical from DEBRV; Density per port presets/manual; Sea port/date untouched. |
| 2026-12-16 | **UKC calc block:** speed defaults SLOW/FULL/SLOW; static=draft; list≠squat default 0; CSV WP pick+later pilot/mid presets; CATZOC A1–U auto −allowance; tide from tables; 42/43 default 0; overhead n/a. Status → READY TO BUILD. |
| 2026-12-16 | **Generate v1:** blank templates in `public/templates/pplan/`. UKC Excel fill (unlocked greens). Voyage Plan docx header + §1.1 + draughts. Generate accordion UI + output folder. |
