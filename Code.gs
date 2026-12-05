// ═══════════════════════════════════════════════════════════════════
// OutreachNest — Pakistan Fuel + Solar Prices  |  Apps Script Web App v4
// Fuel Sheet:  15Qzjr9tgA5gYz3QnHBuhEJPp9VGyu6hgNaG1pV7m2fk  Tab: Fuel Prices
// Solar Sheet: 19YkxmNTe3xK3wgCL3g5YFTUV3nPy1dfw5ptdm-0bxNA  Tab: Sheet1
// Auth:        FUEL_API_SECRET in Script Properties  (field name: "secret")
// ═══════════════════════════════════════════════════════════════════

// ── Fuel config ──────────────────────────────────────────────────────
var SHEET_ID  = '15Qzjr9tgA5gYz3QnHBuhEJPp9VGyu6hgNaG1pV7m2fk';
var TAB_NAME  = 'Fuel Prices';
var MONTHS    = ['Jan','Feb','Mar','Apr','May','Jun',
                 'Jul','Aug','Sep','Oct','Nov','Dec'];

// ── Solar config ─────────────────────────────────────────────────────
var SOLAR_SHEET_ID = '19YkxmNTe3xK3wgCL3g5YFTUV3nPy1dfw5ptdm-0bxNA';
var SOLAR_TAB_NAME = 'Solar Prices';

// ════════════════════════════════════════════════════════════════════
// SHARED HELPERS
// ════════════════════════════════════════════════════════════════════

/** JSON response — Apps Script always returns HTTP 200 (platform limitation). */
function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Retrieve shared secret from Script Properties. Never log it. */
function getSecret_() {
  var s = PropertiesService.getScriptProperties().getProperty('FUEL_API_SECRET');
  if (!s) throw new Error('FUEL_API_SECRET not set in Script Properties.');
  return s;
}

/** Constant-time string comparison — prevents timing-based secret leakage. */
function safeCompare_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ════════════════════════════════════════════════════════════════════
// FUEL HELPERS
// ════════════════════════════════════════════════════════════════════

/**
 * Sort fuel sheet data rows (row 2 onwards) by date descending — latest date first.
 * Column A contains dates as text strings like "4 Dec 2026".
 */
function sortFuelSheetByDate_(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 3) return; // nothing to sort (only header + 1 row)
  var dataRange = sheet.getRange(2, 1, lastRow - 1, 6);
  var rows = dataRange.getValues();

  // Parse "D MMM YYYY" → comparable number YYYYMMDD
  var MONTHS_MAP = {Jan:1,Feb:2,Mar:3,Apr:4,May:5,Jun:6,Jul:7,Aug:8,Sep:9,Oct:10,Nov:11,Dec:12};
  function dateKey(str) {
    if (!str) return 0;
    var parts = String(str).trim().split(' ');
    if (parts.length !== 3) return 0;
    var d = parseInt(parts[0], 10);
    var m = MONTHS_MAP[parts[1]] || 0;
    var y = parseInt(parts[2], 10);
    return y * 10000 + m * 100 + d;
  }

  rows.sort(function(a, b) { return dateKey(b[0]) - dateKey(a[0]); }); // descending
  dataRange.setValues(rows);
}

function getSheet_() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName(TAB_NAME);
  if (!sh) throw new Error('Tab "' + TAB_NAME + '" not found in spreadsheet.');
  return sh;
}

function normalizeCellDate_(raw) {
  if (raw === null || raw === undefined || raw === '') return '';
  if (raw instanceof Date) {
    if (isNaN(raw.getTime())) return '';
    var tz = SpreadsheetApp.openById(SHEET_ID).getSpreadsheetTimeZone();
    return Utilities.formatDate(raw, tz, 'd MMM yyyy');
  }
  var s = String(raw).trim();
  if (!s) return '';
  var parts = s.split(' ');
  if (parts.length === 3) {
    var day = parseInt(parts[0], 10);
    if (!isNaN(day) && day >= 1 && day <= 31) {
      return day + ' ' + parts[1] + ' ' + parts[2];
    }
  }
  return s;
}

function validDate_(v) {
  if (v === null || v === undefined) throw new Error('Missing field: date.');
  if (typeof v !== 'string')        throw new Error('Field "date" must be a string.');
  var s = v.trim();
  var parts = s.split(' ');
  if (parts.length !== 3) throw new Error('Date must be "D Mon YYYY", got: "' + s + '"');
  if (!/^\d{1,2}$/.test(parts[0])) throw new Error('Day must be 1-2 digits, got: "' + parts[0] + '"');
  var day = parseInt(parts[0], 10);
  if (day < 1 || day > 31) throw new Error('Invalid day: ' + day);
  var mon = MONTHS.indexOf(parts[1]);
  if (mon === -1) throw new Error('Invalid month: "' + parts[1] + '" — use Jan/Feb/.../Dec');
  if (!/^\d{4}$/.test(parts[2])) throw new Error('Year must be 4 digits, got: "' + parts[2] + '"');
  var year = parseInt(parts[2], 10);
  if (year < 2020 || year > 2050) throw new Error('Year out of range [2020,2050]: ' + year);
  var maxDays = [31,28,31,30,31,30,31,31,30,31,30,31];
  if ((year%4===0 && year%100!==0) || year%400===0) maxDays[1]=29;
  if (day > maxDays[mon]) throw new Error('Day '+day+' invalid for '+parts[1]+' '+year+' (max '+maxDays[mon]+')');
  return day + ' ' + parts[1] + ' ' + year;
}

function validPrice_(v, name) {
  if (v === null || v === undefined || v === '')
    throw new Error('Missing field: ' + name + '.');
  var s = String(v).trim();
  if (!/^\d+(\.\d+)?$/.test(s))
    throw new Error('Invalid ' + name + ': "' + s + '" — must be a plain positive number');
  var n = parseFloat(s);
  if (!isFinite(n))       throw new Error('Invalid ' + name + ': not a finite number');
  if (n < 50 || n > 2000) throw new Error('Invalid ' + name + ': ' + n + ' out of range [50, 2000]');
  return n;
}

function readAllRows_(sheet) {
  var last = sheet.getLastRow();
  if (last < 2) return { rows: [], invalid: [], allDates: [] };
  var data = sheet.getRange(2, 1, last - 1, 6).getValues();
  var rows = [], invalid = [], allDates = [];
  for (var i = 0; i < data.length; i++) {
    var r       = data[i];
    var dateStr = normalizeCellDate_(r[0]);
    if (!dateStr) continue;
    allDates.push({ sheetRow: i + 2, date: dateStr });
    // Cols: A=date, B=petrol, C=diesel, D=ldo, E=kerosene, F=lpg
    // (D=LDO after reorderColumns was run — swapped from original D=kerosene)
    var p  = parseFloat(r[1]), d  = parseFloat(r[2]);
    var ld = r[3] !== '' && r[3] !== null && r[3] !== undefined ? parseFloat(r[3]) : null;
    var k  = parseFloat(r[4]), l  = parseFloat(r[5]);
    var priceStrings = [r[1], r[2], r[4], r[5]];
    var hasNonNumeric = priceStrings.some(function(pv) {
      if (typeof pv === 'number') return !isFinite(pv);
      var ps = String(pv).trim();
      return ps !== '' && !/^\d+(\.\d+)?$/.test(ps);
    });
    if (isNaN(p) || isNaN(d) || isNaN(k) || isNaN(l) || hasNonNumeric) {
      invalid.push({ sheetRow: i+2, date: dateStr, reason: 'non-numeric or malformed price(s)', raw: [r[1],r[2],r[3],r[4],r[5]] });
      continue;
    }
    rows.push({ sheetRow: i+2, date: dateStr, petrol: p, diesel: d, kerosene: k, lpg: l, ldo: ld });
  }
  return { rows: rows, invalid: invalid, allDates: allDates };
}

// ════════════════════════════════════════════════════════════════════
// SOLAR HELPERS
// ════════════════════════════════════════════════════════════════════

function getSolarSheet_() {
  var ss = SpreadsheetApp.openById(SOLAR_SHEET_ID);
  var sh = ss.getSheetByName(SOLAR_TAB_NAME);
  if (!sh) throw new Error('Solar tab "' + SOLAR_TAB_NAME + '" not found.');
  return sh;
}

/**
 * Read all solar rows from Sheet.
 * Columns: Category | Name | Price | Unit | UpdatedAt
 * Returns array of { sheetRow, category, name, price, unit, updatedAt }
 */
function readAllSolarRows_(sheet) {
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var data = sheet.getRange(2, 1, last - 1, 5).getValues();
  var rows = [];
  for (var i = 0; i < data.length; i++) {
    var r = data[i];
    var cat  = String(r[0] || '').trim();
    var name = String(r[1] || '').trim();
    if (!cat && !name) continue; // skip fully blank rows
    var price = parseFloat(r[2]);
    var unit  = String(r[3] || '').trim();
    var updAt = String(r[4] || '').trim();
    rows.push({
      sheetRow:  i + 2,
      category:  cat,
      name:      name,
      price:     isNaN(price) ? 0 : price,
      unit:      unit,
      updatedAt: updAt
    });
  }
  return rows;
}

/** Validate solar price — positive number, max 10,000,000 (Rs.) */
function validSolarPrice_(v) {
  if (v === null || v === undefined || v === '')
    throw new Error('Missing field: price.');
  var s = String(v).trim();
  if (!/^\d+(\.\d+)?$/.test(s))
    throw new Error('Invalid price: "' + s + '" — must be a plain positive number');
  var n = parseFloat(s);
  if (!isFinite(n))          throw new Error('Price is not a finite number.');
  if (n < 1 || n > 10000000) throw new Error('Price out of range [1, 10000000]: ' + n);
  return n;
}

/** Validate category string — alphanumeric + spaces, max 50 chars */
function validSolarCategory_(v) {
  if (!v || String(v).trim() === '') throw new Error('Missing field: category.');
  var s = String(v).trim();
  if (s.length > 50) throw new Error('Category too long (max 50 chars).');
  return s;
}

/** Validate item name — max 100 chars */
function validSolarName_(v) {
  if (!v || String(v).trim() === '') throw new Error('Missing field: name.');
  var s = String(v).trim();
  if (s.length > 100) throw new Error('Name too long (max 100 chars).');
  return s;
}

/** Today's date string "D Mon YYYY" in sheet timezone */
function todayStr_() {
  var tz = SpreadsheetApp.openById(SOLAR_SHEET_ID).getSpreadsheetTimeZone();
  return Utilities.formatDate(new Date(), tz, 'd MMM yyyy');
}

// ════════════════════════════════════════════════════════════════════
// SOLAR doPost ACTIONS
// ════════════════════════════════════════════════════════════════════

/**
 * Handle solar actions:
 *   upsert  — add new item OR update price of existing (matched by category+name)
 *   delete  — delete row by category+name
 */
function handleSolarPost_(body) {
  var sheet = getSolarSheet_();
  var rows  = readAllSolarRows_(sheet);
  var now   = todayStr_();

  // ── DELETE ────────────────────────────────────────────────────────
  if (body.action === 'solar-delete') {
    var delCat  = validSolarCategory_(body.category);
    var delName = validSolarName_(body.name);

    var toDelete = rows.filter(function(r) {
      return r.category.toLowerCase() === delCat.toLowerCase() &&
             r.name.toLowerCase()     === delName.toLowerCase();
    });
    if (toDelete.length === 0)
      return jsonOut_({ ok: false, error: 'No item found: "' + delCat + ' / ' + delName + '".' });

    // Delete from bottom to top
    toDelete.sort(function(a,b){ return b.sheetRow - a.sheetRow; });
    toDelete.forEach(function(r) { sheet.deleteRow(r.sheetRow); });
    SpreadsheetApp.flush();
    return jsonOut_({ ok: true, action: 'solar-deleted', category: delCat, name: delName, rowsDeleted: toDelete.length });
  }

  // ── UPSERT (add or update) ────────────────────────────────────────
  var cat   = validSolarCategory_(body.category);
  var name  = validSolarName_(body.name);
  var price = validSolarPrice_(body.price);
  var unit  = String(body.unit || 'per unit').trim().substring(0, 50);

  var existing = rows.filter(function(r) {
    return r.category.toLowerCase() === cat.toLowerCase() &&
           r.name.toLowerCase()     === name.toLowerCase();
  });

  var newRow = [cat, name, price, unit, now];
  var action, sheetRow;

  if (existing.length > 0) {
    // Update existing row
    var rng = sheet.getRange(existing[0].sheetRow, 1, 1, 5);
    rng.setValues([newRow]);
    action   = 'solar-updated';
    sheetRow = existing[0].sheetRow;
  } else {
    // Insert as row 2 — newest first
    sheet.insertRowBefore(2);
    var rng2 = sheet.getRange(2, 1, 1, 5);
    rng2.setValues([newRow]);
    action   = 'solar-inserted';
    sheetRow = 2;
  }

  SpreadsheetApp.flush();

  // Verify write
  var saved = sheet.getRange(sheetRow, 1, 1, 5).getValues()[0];
  var sPrice = parseFloat(saved[2]);
  if (Math.abs(sPrice - price) > 0.01)
    return jsonOut_({ ok: false, error: 'Write verification failed for price.' });

  return jsonOut_({
    ok: true, action: action, sheetRow: sheetRow,
    written: { category: String(saved[0]), name: String(saved[1]),
               price: sPrice, unit: String(saved[3]), updatedAt: String(saved[4]) }
  });
}

// ════════════════════════════════════════════════════════════════════
// MAIN doPost — routes fuel vs solar
// ════════════════════════════════════════════════════════════════════

function doPost(e) {

  // ── 1. Parse body ──────────────────────────────────────────────────
  if (!e || !e.postData || !e.postData.contents)
    return jsonOut_({ ok: false, error: 'Empty request body.' });
  var body;
  try { body = JSON.parse(e.postData.contents); }
  catch (pe) { return jsonOut_({ ok: false, error: 'Invalid JSON: ' + pe.message }); }

  // ── 2. Authenticate ───────────────────────────────────────────────
  var secret;
  try { secret = getSecret_(); }
  catch (se) { return jsonOut_({ ok: false, error: se.message }); }
  if (!safeCompare_(String(body.secret || ''), secret))
    return jsonOut_({ ok: false, error: 'Unauthorized.' });

  // ── 3. Lock ───────────────────────────────────────────────────────
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); }
  catch (le) { return jsonOut_({ ok: false, error: 'Server busy — lock timeout. Retry shortly.' }); }

  try {

    // ── Route solar actions ───────────────────────────────────────
    if (body.action === 'solar-upsert' || body.action === 'solar-delete') {
      return handleSolarPost_(body);
    }

    // ── Fuel: delete ──────────────────────────────────────────────
    if (body.action === 'delete') {
      var delDate  = validDate_(body.date);
      var sheet2   = getSheet_();
      var readRes2 = readAllRows_(sheet2);
      var toDelete = readRes2.allDates.filter(function(r) { return r.date === delDate; });
      if (toDelete.length === 0)
        return jsonOut_({ ok: false, error: 'No row found for date "' + delDate + '".' });
      toDelete.sort(function(a,b){ return b.sheetRow - a.sheetRow; });
      toDelete.forEach(function(r) { sheet2.deleteRow(r.sheetRow); });
      SpreadsheetApp.flush();
      return jsonOut_({ ok: true, action: 'deleted', date: delDate, rowsDeleted: toDelete.length });
    }

    // ── Fuel: upsert ──────────────────────────────────────────────
    var date     = validDate_(body.date);
    var petrol   = validPrice_(body.petrol,   'petrol');
    var diesel   = validPrice_(body.diesel,   'diesel');
    var kerosene = body.kerosene ? validPrice_(body.kerosene, 'kerosene') : null;
    var lpg      = body.lpg      ? validPrice_(body.lpg,      'lpg')      : null;
    var ldo      = body.ldo      ? parseFloat(body.ldo)                   : null;

    var sheet   = getSheet_();
    var readRes = readAllRows_(sheet);

    var dupsAll = readRes.allDates.filter(function(r) { return r.date === date; });
    if (dupsAll.length > 1) {
      return jsonOut_({ ok: false,
        error: 'Duplicate date "' + date + '" found in ' + dupsAll.length + ' rows.',
        duplicateRows: dupsAll.map(function(r) { return r.sheetRow; }) });
    }

    var existingValidRows = readRes.rows.filter(function(r) { return r.date === date; });
    // Write order matches Sheet columns: A=date, B=petrol, C=diesel, D=ldo, E=kerosene, F=lpg
    var newRow = [date, petrol, diesel, ldo !== null ? ldo : '', kerosene, lpg];
    var action, sheetRow;

    if (existingValidRows.length === 1) {
      var rng1 = sheet.getRange(existingValidRows[0].sheetRow, 1, 1, 6);
      rng1.getCell(1,1).setNumberFormat('@STRING@');
      rng1.setValues([newRow]);
      action   = 'updated';
      sheetRow = existingValidRows[0].sheetRow;
    } else {
      sheet.insertRowBefore(2);
      var rng2 = sheet.getRange(2, 1, 1, 6);
      rng2.getCell(1,1).setNumberFormat('@STRING@');
      rng2.setValues([newRow]);
      action   = 'inserted';
      sheetRow = 2;
    }

    // ── Sort all data rows by date descending (latest first) ──────────
    sortFuelSheetByDate_(sheet);
    SpreadsheetApp.flush();

    // After sort, find the row where our date now lives
    var allRows2 = sheet.getDataRange().getValues();
    sheetRow = 2; // fallback
    for (var si = 1; si < allRows2.length; si++) {
      if (normalizeCellDate_(allRows2[si][0]) === date) { sheetRow = si + 1; break; }
    }

    var saved    = sheet.getRange(sheetRow, 1, 1, 6).getValues()[0];
    var sDate    = normalizeCellDate_(saved[0]);
    var sP       = parseFloat(saved[1]);
    var sD       = parseFloat(saved[2]);
    // saved[3]=ldo, saved[4]=kerosene, saved[5]=lpg (matches new Sheet column order)
    var sLdo     = saved[3] !== '' ? parseFloat(saved[3]) : null;
    var sK       = saved[4] !== '' ? parseFloat(saved[4]) : null;
    var sL       = saved[5] !== '' ? parseFloat(saved[5]) : null;
    var mismatch = [];
    if (sDate !== date)                               mismatch.push('date');
    if (Math.abs(sP-petrol)   > 0.001)               mismatch.push('petrol');
    if (Math.abs(sD-diesel)   > 0.001)               mismatch.push('diesel');
    if (kerosene && sK && Math.abs(sK-kerosene) > 0.001) mismatch.push('kerosene');
    if (lpg      && sL && Math.abs(sL-lpg)      > 0.001) mismatch.push('lpg');
    if (mismatch.length > 0)
      return jsonOut_({ ok: false, error: 'Write verification failed: ' + mismatch.join(', ') });

    return jsonOut_({ ok: true, action: action, sheetRow: sheetRow,
                      written: { date: sDate, petrol: sP, diesel: sD, kerosene: sK, lpg: sL, ldo: sLdo } });

  } catch (err) {
    return jsonOut_({ ok: false, error: err.message });
  } finally {
    lock.releaseLock();
  }
}

// ════════════════════════════════════════════════════════════════════
// MAIN doGet — routes fuel vs solar
// ════════════════════════════════════════════════════════════════════

function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};

    // ?health=1 → lightweight ping
    if (params.health === '1')
      return jsonOut_({ ok: true, status: 'live', tab: TAB_NAME });

    // ?type=solar → return solar items grouped by category
    if (params.type === 'solar') {
      var sSheet = getSolarSheet_();
      var sRows  = readAllSolarRows_(sSheet);
      // Group by category
      var groups = {};
      sRows.forEach(function(r) {
        var cat = r.category || 'Other';
        if (!groups[cat]) groups[cat] = [];
        groups[cat].push({ name: r.name, price: r.price, unit: r.unit, updatedAt: r.updatedAt });
      });
      return jsonOut_({ ok: true, count: sRows.length, items: sRows, groups: groups });
    }

    // Default → fuel history
    var sheet   = getSheet_();
    var readRes = readAllRows_(sheet);
    var rows    = readRes.rows;
    var seen = {}, dupDates = [];
    readRes.allDates.forEach(function(r) {
      if (seen[r.date] && dupDates.indexOf(r.date) === -1) dupDates.push(r.date);
      seen[r.date] = true;
    });
    var history = rows.map(function(r) {
      return { date: r.date, petrol: r.petrol, diesel: r.diesel, kerosene: r.kerosene, lpg: r.lpg, ldo: r.ldo || null };
    });
    var resp = { ok: true, count: history.length, history: history };
    if (readRes.invalid.length > 0) resp.invalidRows    = readRes.invalid;
    if (dupDates.length > 0)        resp.duplicateDates = dupDates;
    return jsonOut_(resp);

  } catch (err) {
    return jsonOut_({ ok: false, error: err.message });
  }
}

// ════════════════════════════════════════════════════════════════════
// ONE-TIME UTILITY
// ════════════════════════════════════════════════════════════════════

/**
 * ONE-TIME FIX: Swap D and E columns back to correct order.
 * After reorderColumns ran, D=LDO and E=Kerosene but the actual
 * data values were not swapped correctly. This reads each row,
 * treats current D as kerosene and E as ldo (the wrong state),
 * and writes them back correctly: D=ldo, E=kerosene.
 * Run ONCE from Apps Script editor then delete or ignore.
 */
function fixLdoKeroseneSwap() {
  var sheet = getSheet_();
  var last = sheet.getLastRow();
  if (last < 2) { Logger.log('No data rows.'); return; }

  // Reference correct values from FUEL_HISTORY hardcoded in market.html
  // Key: date string -> { ldo, kerosene, lpg }
  var CORRECT = {
    '3 Dec 2026':  { ldo: 207.27, kerosene: 257.67, lpg: 294.08 },
    '1 Dec 2026':  { ldo: 207.27, kerosene: 257.67, lpg: 294.08 },
    '28 Nov 2026': { ldo: 207.27, kerosene: 257.67, lpg: 294.08 },
    '27 Nov 2026': { ldo: 220.28, kerosene: 273.22, lpg: 294.08 },
    '26 Nov 2026': { ldo: 220.28, kerosene: 273.22, lpg: 294.08 },
    '25 Nov 2026': { ldo: 220.28, kerosene: 273.22, lpg: 294.08 },
    '24 Nov 2026': { ldo: 220.28, kerosene: 273.22, lpg: 294.08 },
    '21 Nov 2026': { ldo: 220.28, kerosene: 273.22, lpg: 294.08 },
    '20 Nov 2026': { ldo: 231.72, kerosene: 283.64, lpg: 294.08 },
    '19 Nov 2026': { ldo: 231.72, kerosene: 283.64, lpg: 294.08 },
    '18 Nov 2026': { ldo: 231.72, kerosene: 283.64, lpg: 294.08 },
    '17 Nov 2026': { ldo: 231.72, kerosene: 283.64, lpg: 294.08 },
    '14 Nov 2026': { ldo: 231.72, kerosene: 308.52, lpg: 294.08 },
    '13 Nov 2026': { ldo: 251.37, kerosene: 308.52, lpg: 294.08 },
    '12 Nov 2026': { ldo: 251.37, kerosene: 308.52, lpg: 294.08 },
    '11 Nov 2026': { ldo: 251.37, kerosene: 323.67, lpg: 294.08 },
    '7 Nov 2026':  { ldo: 267.46, kerosene: 323.67, lpg: 294.08 },
    '6 Nov 2026':  { ldo: 267.46, kerosene: 323.67, lpg: 294.08 },
    '5 Nov 2026':  { ldo: 267.46, kerosene: 323.67, lpg: 294.08 },
    '4 Nov 2026':  { ldo: 267.46, kerosene: 323.67, lpg: 294.08 },
    '3 Nov 2026':  { ldo: 267.46, kerosene: 323.67, lpg: 294.08 },
    '31 Oct 2026': { ldo: 267.46, kerosene: 323.67, lpg: 279.34 },
  };

  var fixed = 0, skipped = 0;
  for (var i = 2; i <= last; i++) {
    var row = sheet.getRange(i, 1, 1, 6).getValues()[0];
    var dateStr = String(row[0]).trim();
    if (!dateStr) continue;
    var c = CORRECT[dateStr];
    if (!c) { Logger.log('Row ' + i + ': no correct data for "' + dateStr + '" — skipped'); skipped++; continue; }
    // Write D=ldo(col4), E=kerosene(col5), F=lpg(col6)
    sheet.getRange(i, 4, 1, 3).setValues([[c.ldo, c.kerosene, c.lpg]]);
    Logger.log('Row ' + i + ' (' + dateStr + '): ldo=' + c.ldo + ' kerosene=' + c.kerosene + ' lpg=' + c.lpg);
    fixed++;
  }
  SpreadsheetApp.flush();
  Logger.log('Done. Fixed: ' + fixed + ', Skipped: ' + skipped);
}

function fixAllDateFormats() {
  var sheet = getSheet_();
  var last = sheet.getLastRow();
  if (last < 2) { Logger.log('No data rows.'); return; }
  var MONTHS2 = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var tz = SpreadsheetApp.openById(SHEET_ID).getSpreadsheetTimeZone();
  for (var i = 2; i <= last; i++) {
    var cell = sheet.getRange(i, 1);
    var val  = cell.getValue();
    if (!val) continue;
    var dateStr;
    if (val instanceof Date) {
      if (isNaN(val.getTime())) continue;
      dateStr = Utilities.formatDate(val, tz, 'd MMM yyyy');
    } else {
      var s = String(val).trim();
      if (!s) continue;
      var parts = s.split(' ');
      if (parts.length === 3 && MONTHS2.indexOf(parts[1]) !== -1) continue;
      var d = new Date(s);
      if (isNaN(d.getTime())) continue;
      dateStr = Utilities.formatDate(d, tz, 'd MMM yyyy');
    }
    cell.setNumberFormat('@STRING@');
    cell.setValue(dateStr);
    Logger.log('Row ' + i + ': fixed to ' + dateStr);
  }
  SpreadsheetApp.flush();
  Logger.log('Done.');
}

// ════════════════════════════════════════════════════════════════════
// ONE-TIME: Sort existing fuel sheet rows by date descending
// Run this ONCE manually from Apps Script editor to fix current order
// ════════════════════════════════════════════════════════════════════
function fixSortFuelSheet() {
  var sheet = getSheet_();
  sortFuelSheetByDate_(sheet);
  SpreadsheetApp.flush();
  Logger.log('Fuel sheet sorted by date descending. Done.');
}

// ════════════════════════════════════════════════════════════════════
// ONE-TIME: Fix incorrect LDO, Kerosene, HSD values based on
// OGRA official price history (cross-verified from ograprices.com)
// Run ONCE from Apps Script editor then ignore.
// ════════════════════════════════════════════════════════════════════
function fixFuelSheetData() {
  var sheet = getSheet_();
  var data = sheet.getDataRange().getValues();

  // Correct values per OGRA official data
  // Format: 'Date string': [Petrol, HSD, LDO, Kerosene]
  // null = keep existing value
  var corrections = {
    '4 Dec 2026':  [311,    342,    207.27, 257.67],
    '2 Dec 2026':  [310,    340,    207.27, 257.67],
    '1 Dec 2026':  [310,    341,    207.27, 257.67],
    '28 Nov 2026': [312,    346,    207.27, 257.67],
    '27 Nov 2026': [313,    346,    207.27, 257.67],
    '26 Nov 2026': [314,    346,    207.27, 257.67],
    '25 Nov 2026': [318,    346,    207.27, 257.67],
    '24 Nov 2026': [319,    357,    207.27, 257.67],
    '21 Nov 2026': [322,    360,    251.37, 308.52],
    '20 Nov 2026': [323,    355,    251.37, 308.52],
    '19 Nov 2026': [322,    355,    251.37, 308.52],
    '18 Nov 2026': [325,    358,    251.37, 308.52],
    '17 Nov 2026': [328,    358,    251.37, 308.52],
    '14 Nov 2026': [330,    360,    251.37, 308.52],
    '13 Nov 2026': [332,    360,    251.37, 308.52],
    '12 Nov 2026': [335,    364,    251.37, 308.52],
    '11 Nov 2026': [338,    371,    251.37, 323.67],
    '7 Nov 2026':  [346,    378,    269.09, 323.67],
    '6 Nov 2026':  [352.59, 382.25, 269.09, 323.67],
    '5 Nov 2026':  [362,    387.81, 269.09, 323.67],
    '4 Nov 2026':  [369.06, 391.52, 269.09, 323.67],
    '3 Nov 2026':  [374.51, 395.2,  269.09, 323.67],
    '31 Oct 2026': [377.91, 402.96, 275.24, 330.96],
  };

  var updated = 0;
  var log = [];

  for (var i = 1; i < data.length; i++) {
    var dateVal = data[i][0];
    var dateStr = '';
    if (dateVal instanceof Date) {
      var months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      dateStr = dateVal.getDate() + ' ' + months[dateVal.getMonth()] + ' ' + dateVal.getFullYear();
    } else {
      dateStr = String(dateVal).trim();
    }

    if (!corrections[dateStr]) continue;

    var corr = corrections[dateStr];
    var row = i + 1;
    var rowData = data[i];
    var changes = [];

    // B=Petrol, C=HSD, D=LDO, E=Kerosene
    if (corr[0] !== null && Number(rowData[1]) !== corr[0]) {
      sheet.getRange(row, 2).setValue(corr[0]);
      changes.push('Petrol: ' + rowData[1] + '→' + corr[0]);
    }
    if (corr[1] !== null && Number(rowData[2]) !== corr[1]) {
      sheet.getRange(row, 3).setValue(corr[1]);
      changes.push('HSD: ' + rowData[2] + '→' + corr[1]);
    }
    if (corr[2] !== null && Number(rowData[3]) !== corr[2]) {
      sheet.getRange(row, 4).setValue(corr[2]);
      changes.push('LDO: ' + rowData[3] + '→' + corr[2]);
    }
    if (corr[3] !== null && Number(rowData[4]) !== corr[3]) {
      sheet.getRange(row, 5).setValue(corr[3]);
      changes.push('Kero: ' + rowData[4] + '→' + corr[3]);
    }

    if (changes.length > 0) {
      log.push(dateStr + ': ' + changes.join(', '));
      updated++;
    }
  }

  SpreadsheetApp.flush();

  var msg = updated > 0
    ? '✅ Fixed ' + updated + ' rows:\n\n' + log.join('\n')
    : '✅ No changes needed — all values already correct.';

  Logger.log(msg);
  SpreadsheetApp.getUi().alert(msg);
}
