/**
 * AMANDA MAKEUP & ATTIRE - GOOGLE APPS SCRIPT BACKEND
 * Sheet 1: Data Penyewaan Kebaya 2027 (header row 1, 18 kolom)
 * Sheet 2: Data Booking MUA 2027 (judul row 1, kosong row 2, header row 3, 16 kolom)
 * Sheet 3: Pengeluaran makeup dan Attire (header row 1, 10 kolom - pemasukan & pengeluaran manual)
 *
 * Deploy sebagai Web App: Execute as Me, Who has access: Anyone.
 * Lindungi endpoint dengan Script Property API_TOKEN.
 */

const CONFIG = {
  SHEET_KEBAYA: "Data Penyewaan Kebaya 2027",
  SHEET_MUA: "Data Booking MUA 2027",
  SHEET_KAS: "Pengeluaran makeup dan Attire",
  TITLE_MUA: "DATA BOOKING MAKEUP (MUA)",
  TIMEZONE: "Asia/Jakarta"
};

const HEADERS_KEBAYA = [
  "No", "ID Sewa", "Tgl Sewa", "Nama Penyewa", "WhatsApp", "Alamat",
  "Tgl Acara", "Tgl Kembali", "Paket/Kebaya", "Kode Kebaya", "Ukuran",
  "Warna", "Harga Sewa", "DP", "Sisa", "Status Pembayaran", "Status Sewa", "Keterangan"
];

const HEADERS_MUA = [
  "No", "ID Booking", "Tgl Booking", "Nama Klien", "WhatsApp", "Alamat",
  "Tgl Acara", "Jam Makeup", "Paket Makeup", "Jumlah Orang", "Total Harga",
  "DP", "Sisa", "Status Pembayaran", "Status Booking", "Keterangan"
];

const HEADERS_KAS = [
  "No", "ID Kas", "Tanggal", "Jenis", "Judul", "Kategori", "Deskripsi",
  "Metode", "Nominal", "Keterangan"
];

const MONEY_HEADERS = ["Harga Sewa", "Total Harga", "DP", "Sisa", "Nominal"];
const RUPIAH_FORMAT = '"Rp. "#,##0';

function doGet(e) {
  try {
    authorize_(e.parameter.token);
    const action = e.parameter.action || "dashboard";
    if (action === "dashboard") return json_({ ok: true, data: dashboard_() });
    if (action === "list") return json_({ ok: true, data: list_(e.parameter.type) });
    return json_({ ok: false, message: "Aksi GET tidak dikenal." });
  } catch (err) {
    return json_({ ok: false, message: err.message || String(err) });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || "{}");
    authorize_(body.token);
    const type = body.type;
    const action = body.action;
    if (action === "create") return json_({ ok: true, data: create_(type, body.data || {}) });
    if (action === "update") return json_({ ok: true, data: update_(type, body.id, body.data || {}) });
    if (action === "delete") return json_({ ok: true, data: delete_(type, body.id) });
    return json_({ ok: false, message: "Aksi POST tidak dikenal." });
  } catch (err) {
    return json_({ ok: false, message: err.message || String(err) });
  }
}

function authorize_(provided) {
  const expected = PropertiesService.getScriptProperties().getProperty("API_TOKEN");
  if (!expected) throw new Error("Script Property API_TOKEN belum diatur.");
  if (!provided || provided !== expected) throw new Error("Akses API ditolak.");
}

function spreadsheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("Spreadsheet tidak ditemukan. Buat Apps Script dari dalam file Google Spreadsheet.");
  return ss;
}

function sheetConfig_(type) {
  if (type === "kebaya") return { name: CONFIG.SHEET_KEBAYA, headers: HEADERS_KEBAYA, headerRow: 1, idHeader: "ID Sewa", prefix: "SW" };
  if (type === "mua") return { name: CONFIG.SHEET_MUA, headers: HEADERS_MUA, headerRow: 3, idHeader: "ID Booking", prefix: "BM" };
  if (type === "kas") return { name: CONFIG.SHEET_KAS, headers: HEADERS_KAS, headerRow: 1, idHeader: "ID Kas", prefix: "KS" };
  throw new Error("Jenis transaksi tidak valid.");
}

function getSheet_(type) {
  const cfg = sheetConfig_(type);
  const sheet = spreadsheet_().getSheetByName(cfg.name);
  if (!sheet) {
    if (type === "kas") {
      throw new Error('Sheet "' + cfg.name + '" belum tersedia. Jalankan fungsi setupKeuangan() di Apps Script terlebih dahulu (aman, tidak menghapus data lama).');
    }
    throw new Error('Sheet "' + cfg.name + '" tidak ditemukan. Jalankan setupDatabase() terlebih dahulu.');
  }
  return { sheet: sheet, cfg: cfg };
}

/**
 * AMAN untuk spreadsheet yang sudah berisi data 2027.
 * Menyiapkan header & format di sheet "Pengeluaran makeup dan Attire" tanpa menghapus data kebaya/MUA.
 */
function setupKeuangan() {
  const ss = spreadsheet_();
  let kas = ss.getSheetByName(CONFIG.SHEET_KAS);
  if (!kas) {
    kas = ss.insertSheet(CONFIG.SHEET_KAS);
  }
  if (kas.getLastRow() === 0) {
    kas.getRange(1, 1, 1, HEADERS_KAS.length).setValues([HEADERS_KAS]);
  } else {
    // Pastikan kolom "Judul" ada tanpa menghapus/menggeser data lama
    const lastCol = Math.max(kas.getLastColumn(), 1);
    const existingHeaders = kas.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(h => String(h).trim());
    if (existingHeaders.indexOf("Judul") === -1) {
      const lastRow = kas.getLastRow();
      const existingData = lastRow > 1 ? kas.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues() : [];
      const remapped = existingData.map(row => {
        const obj = {};
        existingHeaders.forEach((h, i) => { obj[h] = row[i] || ""; });
        return HEADERS_KAS.map(h => obj[h] || "");
      });
      kas.clearContents();
      kas.getRange(1, 1, 1, HEADERS_KAS.length).setValues([HEADERS_KAS]);
      if (remapped.length > 0) {
        kas.getRange(2, 1, remapped.length, HEADERS_KAS.length).setValues(remapped);
      }
    }
  }
  // Rapikan header & format kolom (aman untuk data yang sudah ada)
  const headerRange = kas.getRange(1, 1, 1, HEADERS_KAS.length);
  headerRange
    .setFontFamily("Arial")
    .setFontWeight("bold")
    .setBackground("#f4edf3")
    .setFontColor("#241e2c");
  kas.setFrozenRows(1);

  // Validasi dropdown untuk Jenis & Metode serta format Rupiah pada Nominal
  const jenisRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(["Pengeluaran Kebaya", "Pengeluaran Makeup", "Pengeluaran"], true)
    .setAllowInvalid(true)
    .build();
  const metodeRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(["Transfer", "Cash", "QRIS", "Lainnya"], true)
    .setAllowInvalid(false)
    .build();
  kas.getRange(2, 4, 500, 1).setDataValidation(jenisRule);
  kas.getRange(2, 8, 500, 1).setDataValidation(metodeRule);
  formatRupiahSemuaSheet();

  kas.autoResizeColumns(1, HEADERS_KAS.length);
  return 'Sheet "' + CONFIG.SHEET_KAS + '" siap digunakan dengan kolom Judul & format "Rp." di semua sheet. Data lama tetap aman.';
}

/**
 * AMAN untuk semua sheet yang sudah ada.
 * Mengubah nilai angka lama menjadi Number asli dan menerapkan format tampilan "Rp. "#,##0
 * pada kolom Harga Sewa, Total Harga, DP, Sisa, dan Nominal di ketiga sheet.
 */
function formatRupiahSemuaSheet() {
  const ss = spreadsheet_();
  ["kebaya", "mua", "kas"].forEach(type => {
    const cfg = sheetConfig_(type);
    const sheet = ss.getSheetByName(cfg.name);
    if (!sheet) return;
    const lastRow = sheet.getLastRow();
    const rowCount = Math.max(lastRow - cfg.headerRow, 0);
    if (rowCount > 0) {
      cfg.headers.forEach((header, idx) => {
        if (MONEY_HEADERS.indexOf(header) === -1) return;
        const col = idx + 1;
        const range = sheet.getRange(cfg.headerRow + 1, col, rowCount, 1);
        const raw = range.getDisplayValues();
        const converted = raw.map(r => {
          const parsed = parseMoney_(r[0]);
          return [parsed === "" ? "" : parsed];
        });
        range.setValues(converted);
        range.setNumberFormat(RUPIAH_FORMAT);
      });
    }
    // Format juga baris kosong ke bawah agar input manual di Sheets otomatis berformat "Rp."
    formatMoneyColumns_(sheet, cfg, cfg.headerRow + 1, 500);
  });
  return 'Format "Rp. " berhasil diterapkan pada semua kolom uang di ketiga sheet.';
}

/**
 * Jalankan SATU KALI setelah menautkan Apps Script ke spreadsheet BARU.
 * Ini mengosongkan data lama di ketiga sheet, lalu menyiapkan header asli.
 * Sheet MUA mempertahankan format template: judul baris 1, baris 2 kosong, header baris 3.
 */
function setupDatabase() {
  const ss = spreadsheet_();
  const kebaya = ss.getSheetByName(CONFIG.SHEET_KEBAYA) || ss.insertSheet(CONFIG.SHEET_KEBAYA);
  const mua = ss.getSheetByName(CONFIG.SHEET_MUA) || ss.insertSheet(CONFIG.SHEET_MUA);
  const kas = ss.getSheetByName(CONFIG.SHEET_KAS) || ss.insertSheet(CONFIG.SHEET_KAS);

  kebaya.clearContents();
  kebaya.getRange(1, 1, 1, HEADERS_KEBAYA.length).setValues([HEADERS_KEBAYA]);
  kebaya.setFrozenRows(1);

  mua.clearContents();
  mua.getRange(1, 1).setValue(CONFIG.TITLE_MUA);
  mua.getRange(3, 1, 1, HEADERS_MUA.length).setValues([HEADERS_MUA]);
  mua.setFrozenRows(3);

  kas.clearContents();
  kas.getRange(1, 1, 1, HEADERS_KAS.length).setValues([HEADERS_KAS]);
  kas.setFrozenRows(1);

  [kebaya, mua, kas].forEach(sh => {
    sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), sh.getLastColumn() || 1).setFontFamily("Arial");
    sh.autoResizeColumns(1, sh.getLastColumn());
  });
  return "Database 2027 siap. Data transaksi lama telah dikosongkan dan header dipasang kembali.";
}

function dashboard_() {
  const kasSheet = spreadsheet_().getSheetByName(CONFIG.SHEET_KAS);
  return {
    kebaya: list_("kebaya"),
    mua: list_("mua"),
    kas: kasSheet ? list_("kas") : []
  };
}

function list_(type) {
  const { sheet, cfg } = getSheet_(type);
  const lastRow = sheet.getLastRow();
  if (lastRow <= cfg.headerRow) return [];
  const values = sheet.getRange(cfg.headerRow + 1, 1, lastRow - cfg.headerRow, cfg.headers.length).getDisplayValues();
  return values.filter(row => row.some(cell => String(cell).trim() !== "")).map(row => {
    const obj = {};
    cfg.headers.forEach((header, i) => { obj[header] = row[i] || ""; });
    return obj;
  });
}

function create_(type, data) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const { sheet, cfg } = getSheet_(type);
    const id = nextId_(sheet, cfg);
    const rows = list_(type);
    const rowNo = rows.length + 1;
    const output = cfg.headers.map(header => {
      if (header === "No") return String(rowNo);
      if (header === cfg.idHeader) return id;
      return normalizeValue_(header, data[header]);
    });
    sheet.appendRow(output);
    formatMoneyColumns_(sheet, cfg, sheet.getLastRow(), 1);
    return { id: id };
  } finally {
    lock.releaseLock();
  }
}

function update_(type, id, data) {
  if (!id) throw new Error("ID transaksi wajib diisi.");
  const { sheet, cfg } = getSheet_(type);
  const row = findRow_(sheet, cfg, String(id));
  if (!row) throw new Error("Transaksi tidak ditemukan: " + id);
  const old = sheet.getRange(row, 1, 1, cfg.headers.length).getDisplayValues()[0];
  const output = cfg.headers.map((header, i) => {
    if (header === "No" || header === cfg.idHeader) return old[i];
    return Object.prototype.hasOwnProperty.call(data, header) ? normalizeValue_(header, data[header]) : normalizeValue_(header, old[i]);
  });
  sheet.getRange(row, 1, 1, cfg.headers.length).setValues([output]);
  formatMoneyColumns_(sheet, cfg, row, 1);
  return { id: String(id) };
}

function delete_(type, id) {
  if (!id) throw new Error("ID transaksi wajib diisi.");
  const { sheet, cfg } = getSheet_(type);
  const row = findRow_(sheet, cfg, String(id));
  if (!row) throw new Error("Transaksi tidak ditemukan: " + id);
  sheet.deleteRow(row);
  renumber_(sheet, cfg);
  return { id: String(id), deleted: true };
}

function findRow_(sheet, cfg, id) {
  const last = sheet.getLastRow();
  if (last <= cfg.headerRow) return 0;
  const ids = sheet.getRange(cfg.headerRow + 1, cfg.headers.indexOf(cfg.idHeader) + 1, last - cfg.headerRow, 1).getDisplayValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]).trim() === id) return cfg.headerRow + 1 + i;
  return 0;
}

function nextId_(sheet, cfg) {
  const last = sheet.getLastRow();
  let max = 0;
  if (last > cfg.headerRow) {
    const values = sheet.getRange(cfg.headerRow + 1, cfg.headers.indexOf(cfg.idHeader) + 1, last - cfg.headerRow, 1).getDisplayValues();
    values.forEach(row => {
      const match = String(row[0]).match(/(\d+)$/);
      if (match) max = Math.max(max, Number(match[1]));
    });
  }
  return cfg.prefix + String(max + 1).padStart(3, "0");
}

function renumber_(sheet, cfg) {
  const last = sheet.getLastRow();
  if (last <= cfg.headerRow) return;
  const count = last - cfg.headerRow;
  sheet.getRange(cfg.headerRow + 1, 1, count, 1).setValues(Array.from({ length: count }, (_, i) => [String(i + 1)]));
}

function parseMoney_(value) {
  if (value === undefined || value === null || String(value).trim() === "") return "";
  const digits = String(value).replace(/[^\d-]/g, "");
  if (digits === "" || digits === "-") return "";
  const num = Number(digits);
  return isNaN(num) ? "" : num;
}

function formatMoneyColumns_(sheet, cfg, startRow, numRows) {
  cfg.headers.forEach((header, idx) => {
    if (MONEY_HEADERS.indexOf(header) === -1) return;
    sheet.getRange(startRow, idx + 1, numRows, 1).setNumberFormat(RUPIAH_FORMAT);
  });
}

function normalizeValue_(header, value) {
  if (value === undefined || value === null) return "";
  if (MONEY_HEADERS.indexOf(header) >= 0) {
    return parseMoney_(value);
  }
  if (["Tgl Sewa", "Tgl Booking", "Tgl Acara", "Tgl Kembali", "Tanggal"].indexOf(header) >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
    const p = String(value).split("-");
    return p[2] + "/" + p[1] + "/" + p[0];
  }
  return String(value).trim();
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
