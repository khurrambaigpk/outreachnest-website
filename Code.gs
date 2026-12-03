// ═══════════════════════════════════════════════════════════════════
// OutreachNest — Pakistan Fuel Prices  |  Apps Script Web App v3
// Sheet:  1geHCLecMpNChvXHC0RicKe8pAZHKdWjbO-JIJDixUF4
// Tab:    Untitled
// Auth:   FUEL_API_SECRET in Script Properties  (field name: "secret")
// ═══════════════════════════════════════════════════════════════════

var SHEET_ID = '15Qzjr9tgA5gYz3QnHBuhEJPp9VGyu6hgNaG1pV7m2fk';
var TAB_NAME = 'Sheet1';
var MONTHS   = ['Jan','Feb','Mar','Apr','May','Jun',
                'Jul','Aug','Sep','Oct','Nov','Dec'];

// ── Helpers ──────────────────────────────────────────────────────────

function getSheet_() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName(TAB_NAME);
  if (!sh) throw new Error('Tab "' + TAB_NAME + '" not found in spreadsheet.');
  return sh;
}

/**
 * Normalize a cell value to canonical "D Mon YYYY" (no leading zero on day).
 * Handles:
 *   - JS Date objects (Sheets date-formatted cells) — uses spreadsheet timezone
 *   - Strings: "27 Nov 2026" or "01 Dec 2026" → "1 Dec 2026"
 * Returns '' for empty/null/blank.
 */
function normalizeCellDate_(raw) {
  if (raw === null || raw === undefined || raw === '') return '';
  if (raw instanceof Date) {
    if (isNaN(raw.getTime())) return '';
    var tz  = SpreadsheetApp.openById(SHEET_ID).getSpreadsheetTimeZone();
    return Utilities.formatDate(raw, tz, 'd MMM yyyy');  // e.g. "27 Nov 2026"
  }
  var s = String(raw).trim();
  if (!s) return '';
  var parts = s.split(' ');
  if (parts.length === 3) {
    var day = parseInt(parts[0], 10);
    if (!isNaN(day) && day >= 1 && day <= 31) {
      return day + ' ' + parts[1] + ' ' + parts[2];  // strip leading zero
    }
  }
  return s;
}

/**
 * Strictly validate a date string from POST body.
 * Accepts "1 Dec 2026" or "01 Dec 2026". Rejects "3abc Dec 2026",
 * impossible dates (e.g. 30 Feb), out-of-range years.
 * Returns canonical "D Mon YYYY" (no leading zero).
 */
function validDate_(v) {
  if (v === null || v === undefined) throw new Error('Missing field: date.');
  if (typeof v !== 'string')        throw new Error('Field "date" must be a string.');
  var s = v.trim();
  var parts = s.split(' ');
  if (parts.length !== 3) throw new Error('Date must be "D Mon YYYY", got: "' + s + '"');

  // Strictly numeric day — reject "3abc", "0x3", leading/trailing chars
  if (!/^\d{1,2}$/.test(parts[0])) throw new Error('Day must be 1-2 digits, got: "' + parts[0] + '"');
  var day = parseInt(parts[0], 10);
  if (day < 1 || day > 31) throw new Error('Invalid day: ' + day);

  var mon = MONTHS.indexOf(parts[1]);
  if (mon === -1) throw new Error('Invalid month: "' + parts[1] + '" — use Jan/Feb/.../Dec');

  // Strictly numeric year
  if (!/^\d{4}$/.test(parts[2])) throw new Error('Year must be 4 digits, got: "' + parts[2] + '"');
  var year = parseInt(parts[2], 10);
  if (year < 2020 || year > 2050) throw new Error('Year out of range [2020,2050]: ' + year);

  // Calendar check — days per month (leap year aware)
  var maxDays = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if ((year % 4 === 0 && year % 100 !== 0) || year % 400 === 0) maxDays[1] = 29;
  if (day > maxDays[mon]) {
    throw new Error('Day ' + day + ' invalid for ' + parts[1] + ' ' + year +
                    ' (max ' + maxDays[mon] + ')');
  }

  return day + ' ' + parts[1] + ' ' + year;  // canonical, no leading zero
}

/**
 * Strictly validate a fuel price.
 * Rejects: "310abc", "0x1F", "", null, NaN, Infinity, < 50, > 2000.
 * Uses /^\d+(\.\d+)?$/ so only clean decimal strings pass.
 */
function validPrice_(v, name) {
  if (v === null || v === undefined || v === '')
    throw new Error('Missing field: ' + name + '.');
  var s = String(v).trim();
  // Only digits and optional single decimal point — no letters, no hex, no sign
  if (!/^\d+(\.\d+)?$/.test(s))
    throw new Error('Invalid ' + name + ': "' + s + '" — must be a plain positive number (e.g. 310 or 310.50)');
  var n = parseFloat(s);
  if (!isFinite(n))       throw new Error('Invalid ' + name + ': not a finite number');
  if (n < 50 || n > 2000) throw new Error('Invalid ' + name + ': ' + n + ' out of range [50, 2000]');
  return n;
}

/**
 * Read all data rows (skip header row 1).
 * Returns { rows: [...], invalid: [...] }.
 * rows — valid rows with sheetRow, date, petrol, diesel, kerosene, lpg.
 * invalid — rows skipped due to blank date or non-numeric prices (reported, not silently dropped).
 * Duplicate detection covers ALL rows including those with invalid prices.
 */
function readAllRows_(sheet) {
  var last = sheet.getLastRow();
  if (last < 2) return { rows: [], invalid: [], allDates: [] };

  var data = sheet.getRange(2, 1, last - 1, 5).getValues();
  var rows = [], invalid = [], allDates = [];

  for (var i = 0; i < data.length; i++) {
    var r       = data[i];
    var dateStr = normalizeCellDate_(r[0]);
    if (!dateStr) continue;  // fully blank rows silently skipped

    allDates.push({ sheetRow: i + 2, date: dateStr });

    // Strictly validate prices: reject "310abc" via isNaN after parseFloat,
    // AND reject non-numeric cell types
    var p = parseFloat(r[1]), d = parseFloat(r[2]),
        k = parseFloat(r[3]), l = parseFloat(r[4]);

    // Extra guard: parseFloat("310abc") = 310, so also check original value types
    var priceStrings = [r[1], r[2], r[3], r[4]];
    var hasNonNumeric = priceStrings.some(function(pv) {
      if (typeof pv === 'number') return !isFinite(pv);
      var ps = String(pv).trim();
      return ps !== '' && !/^\d+(\.\d+)?$/.test(ps);
    });

    if (isNaN(p) || isNaN(d) || isNaN(k) || isNaN(l) || hasNonNumeric) {
      invalid.push({ sheetRow: i + 2, date: dateStr, reason: 'non-numeric or malformed price(s)',
                     raw: [r[1], r[2], r[3], r[4]] });
      continue;
    }
    rows.push({ sheetRow: i + 2, date: dateStr,
                petrol: p, diesel: d, kerosene: k, lpg: l });
  }
  return { rows: rows, invalid: invalid, allDates: allDates };
}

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

// ── doPost — write one fuel record ───────────────────────────────────

function doPost(e) {

  // ── 1. Parse body ──────────────────────────────────────────────────
  if (!e || !e.postData || !e.postData.contents)
    return jsonOut_({ ok: false, error: 'Empty request body.' });
  var body;
  try { body = JSON.parse(e.postData.contents); }
  catch (pe) { return jsonOut_({ ok: false, error: 'Invalid JSON: ' + pe.message }); }

  // ── 2. Authenticate BEFORE acquiring lock ─────────────────────────
  var secret;
  try { secret = getSecret_(); }
  catch (se) { return jsonOut_({ ok: false, error: se.message }); }
  if (!safeCompare_(String(body.secret || ''), secret))
    return jsonOut_({ ok: false, error: 'Unauthorized.' });
  // Note: body.secret is never logged or echoed back

  // ── 3. Acquire lock ───────────────────────────────────────────────
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); }
  catch (le) { return jsonOut_({ ok: false, error: 'Server busy — lock timeout. Retry shortly.' }); }

  try {
    // ── 4a. Delete action ─────────────────────────────────────────────
    if (body.action === 'delete') {
      var delDate = validDate_(body.date);
      var sheet2  = getSheet_();
      var readRes2 = readAllRows_(sheet2);
      var toDelete = readRes2.allDates.filter(function(r) { return r.date === delDate; });
      if (toDelete.length === 0) {
        return jsonOut_({ ok: false, error: 'No row found for date "' + delDate + '".' });
      }
      // Delete from bottom to top so row indices stay valid
      toDelete.sort(function(a,b){ return b.sheetRow - a.sheetRow; });
      toDelete.forEach(function(r) { sheet2.deleteRow(r.sheetRow); });
      SpreadsheetApp.flush();
      return jsonOut_({ ok: true, action: 'deleted', date: delDate, rowsDeleted: toDelete.length });
    }

    // ── 4. Validate inputs ────────────────────────────────────────────
    var date     = validDate_(body.date);
    var petrol   = validPrice_(body.petrol,   'petrol');
    var diesel   = validPrice_(body.diesel,   'diesel');
    var kerosene = validPrice_(body.kerosene, 'kerosene');
    var lpg      = validPrice_(body.lpg,      'lpg');

    // ── 5. Read sheet and check for duplicates across ALL rows ────────
    var sheet   = getSheet_();
    var readRes = readAllRows_(sheet);

    // Duplicate check uses allDates — covers valid AND invalid-price rows
    var dupsAll = readRes.allDates.filter(function(r) { return r.date === date; });
    if (dupsAll.length > 1) {
      return jsonOut_({ ok: false,
        error: 'Duplicate date "' + date + '" found in ' + dupsAll.length +
               ' rows. Manual cleanup required before updating.',
        duplicateRows: dupsAll.map(function(r) { return r.sheetRow; }) });
    }

    // ── 6. Upsert ─────────────────────────────────────────────────────
    // Find matching valid row (if any) for update; dupsAll already confirmed ≤1
    var existingValidRows = readRes.rows.filter(function(r) { return r.date === date; });
    var newRow = [date, petrol, diesel, kerosene, lpg];
    var action, sheetRow;

    if (existingValidRows.length === 1) {
      var rng1 = sheet.getRange(existingValidRows[0].sheetRow, 1, 1, 5);
      rng1.getCell(1,1).setNumberFormat('@STRING@');  // force date col as plain text
      rng1.setValues([newRow]);
      action   = 'updated';
      sheetRow = existingValidRows[0].sheetRow;
    } else {
      // Insert as row 2 — newest first — push all existing data down
      sheet.insertRowBefore(2);
      var rng2 = sheet.getRange(2, 1, 1, 5);
      rng2.getCell(1,1).setNumberFormat('@STRING@');  // force date col as plain text
      rng2.setValues([newRow]);
      action   = 'inserted';
      sheetRow = 2;
    }

    // ── 7. Flush and verify every field ──────────────────────────────
    SpreadsheetApp.flush();  // commit write before read-back

    var saved    = sheet.getRange(sheetRow, 1, 1, 5).getValues()[0];
    var sDate    = normalizeCellDate_(saved[0]);
    var sP       = parseFloat(saved[1]);
    var sD       = parseFloat(saved[2]);
    var sK       = parseFloat(saved[3]);
    var sL       = parseFloat(saved[4]);

    var mismatch = [];
    if (sDate !== date)                       mismatch.push('date (wrote:"' + date + '" read:"' + sDate + '")');
    if (Math.abs(sP - petrol)   > 0.001)     mismatch.push('petrol');
    if (Math.abs(sD - diesel)   > 0.001)     mismatch.push('diesel');
    if (Math.abs(sK - kerosene) > 0.001)     mismatch.push('kerosene');
    if (Math.abs(sL - lpg)      > 0.001)     mismatch.push('lpg');

    if (mismatch.length > 0) {
      return jsonOut_({ ok: false,
        error:    'Write verification failed. Mismatch in: ' + mismatch.join(', '),
        wrote:    newRow,
        readBack: [sDate, sP, sD, sK, sL] });
    }

    return jsonOut_({ ok: true, action: action, sheetRow: sheetRow,
                      written: { date: sDate, petrol: sP, diesel: sD,
                                 kerosene: sK, lpg: sL } });

  } catch (err) {
    return jsonOut_({ ok: false, error: err.message });
  } finally {
    lock.releaseLock();
  }
}

// ── doGet — return all historical records (or health ping) ────────────

function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};

    // ?health=1 → lightweight ping only
    if (params.health === '1')
      return jsonOut_({ ok: true, status: 'live', tab: TAB_NAME });

    // Full history — no auth required (data already public via Sheet CSV)
    var sheet   = getSheet_();
    var readRes = readAllRows_(sheet);
    var rows    = readRes.rows;

    // Detect duplicate dates across all dates (including invalid-price rows)
    var seen = {}, dupDates = [];
    readRes.allDates.forEach(function(r) {
      if (seen[r.date] && dupDates.indexOf(r.date) === -1) dupDates.push(r.date);
      seen[r.date] = true;
    });

    var history = rows.map(function(r) {
      return { date: r.date, petrol: r.petrol, diesel: r.diesel,
               kerosene: r.kerosene, lpg: r.lpg };
    });

    var resp = { ok: true, count: history.length, history: history };
    if (readRes.invalid.length > 0) resp.invalidRows  = readRes.invalid;
    if (dupDates.length > 0)        resp.duplicateDates = dupDates;
    return jsonOut_(resp);

  } catch (err) {
    return jsonOut_({ ok: false, error: err.message });
  }
}

function fixAllDateFormats() {
  var sheet = getSheet_();
  var last = sheet.getLastRow();
  if (last < 2) { Logger.log('No data rows.'); return; }
  var MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var tz = SpreadsheetApp.openById(SHEET_ID).getSpreadsheetTimeZone();
  for (var i = 2; i <= last; i++) {
    var cell = sheet.getRange(i, 1);
    var val = cell.getValue();
    if (!val) continue;
    var dateStr;
    if (val instanceof Date) {
      if (isNaN(val.getTime())) continue;
      dateStr = Utilities.formatDate(val, tz, 'd MMM yyyy');
    } else {
      var s = String(val).trim();
      if (!s) continue;
      var parts = s.split(' ');
      if (parts.length === 3 && MONTHS.indexOf(parts[1]) !== -1) continue;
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
