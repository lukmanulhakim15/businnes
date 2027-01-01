"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

type Kind = "kebaya" | "mua";
type Page = "dashboard" | "kebaya" | "mua" | "pemasukan" | "pengeluaran";
type Row = Record<string, string>;
type ApiResult = { ok?: boolean; message?: string; data?: any };

/** Membaca respons API dengan aman. Jika server mengirim HTML (misalnya halaman login Google),
 * tampilkan pesan yang bisa ditindaklanjuti, bukan error JSON "Unexpected token <". */
async function readApiResponse(response: Response): Promise<ApiResult> {
  const raw = await response.text();
  let result: ApiResult;
  try {
    result = JSON.parse(raw) as ApiResult;
  } catch {
    const preview = raw.replace(/\s+/g, " ").slice(0, 220);
    const contentType = response.headers.get("content-type") || "tidak diketahui";
    if (/^\s*<!doctype html|^\s*<html/i.test(raw) || contentType.includes("text/html")) {
      throw new Error(`Server mengembalikan halaman HTML, bukan JSON (HTTP ${response.status}). Periksa URL/izin deployment Google Apps Script dan pastikan Web App dapat diakses oleh Anyone. Respons: ${preview}`);
    }
    throw new Error(`Respons server bukan JSON yang valid (HTTP ${response.status}). Content-Type: ${contentType}. Respons: ${preview}`);
  }
  if (!response.ok) {
    throw new Error(result.message || `Permintaan gagal (HTTP ${response.status}).`);
  }
  return result;
}
type Dashboard = { kebaya: Row[]; mua: Row[]; kas: Row[] };

type CashEntry = {
  key: string;
  id: string;
  date: string;
  sortKey: number;
  monthKey: string;
  jenis: "Pemasukan" | "Pengeluaran";
  source: "manual" | "kebaya" | "mua";
  sourceLabel: string;
  judul: string;
  kategori: string;
  deskripsi: string;
  metode: string;
  nominal: number;
  keterangan: string;
  raw: Row;
};

const fields: Record<Kind, string[]> = {
  kebaya: ["Tgl Sewa", "Nama Penyewa", "WhatsApp", "Alamat", "Tgl Acara", "Tgl Kembali", "Paket/Kebaya", "Kode Kebaya", "Ukuran", "Warna", "Harga Sewa", "DP", "Status Pembayaran", "Status Sewa", "Keterangan"],
  mua: ["Tgl Booking", "Nama Klien", "WhatsApp", "Alamat", "Tgl Acara", "Jam Makeup", "Paket Makeup", "Jumlah Orang", "Total Harga", "DP", "Status Pembayaran", "Status Booking", "Keterangan"]
};
const labels: Record<string, string> = {
  "Tgl Sewa": "Tanggal sewa", "Nama Penyewa": "Nama penyewa", "Tgl Booking": "Tanggal booking",
  "Nama Klien": "Nama klien", "Tgl Acara": "Tanggal acara", "Tgl Kembali": "Tanggal kembali",
  "Paket/Kebaya": "Paket / kebaya", "Kode Kebaya": "Kode kebaya", "Jam Makeup": "Jam makeup",
  "Jumlah Orang": "Jumlah orang", "Harga Sewa": "Harga sewa", "Total Harga": "Total harga",
  "DP": "DP", "WhatsApp": "WhatsApp", "Alamat": "Alamat", "Ukuran": "Ukuran", "Warna": "Warna",
  "Status Pembayaran": "Status pembayaran", "Status Sewa": "Status sewa", "Status Booking": "Status booking",
  "Keterangan": "Keterangan", "Paket Makeup": "Paket makeup"
};

type ExpenseUnit = "kebaya" | "makeup";

const EXPENSE_CATEGORIES: Record<ExpenseUnit, string[]> = {
  kebaya: [
    "Laundry & Perawatan Kebaya",
    "Pembelian Kebaya / Bahan",
    "Aksesoris / Veil / Siger",
    "Payet & Permak",
    "Plastik / Cover / Hanger",
    "Transportasi Kebaya",
    "Promosi & Foto Kebaya",
    "Lainnya"
  ],
  makeup: [
    "Perlengkapan Makeup",
    "Skincare & Prep",
    "Bulu Mata / Soflens / Lem",
    "Brush / Spons / Higienitas",
    "Fee Asisten / Hairdo",
    "Transportasi MUA",
    "Promosi & Konten MUA",
    "Lainnya"
  ]
};

function parseExpenseUnit(row: Row): ExpenseUnit {
  const j = (row.Jenis || "").toLowerCase();
  if (j.includes("kebaya") || j.includes("attire")) return "kebaya";
  if (j.includes("makeup") || j.includes("mua")) return "makeup";
  const text = `${row.Kategori || ""} ${row.Judul || ""} ${row.Deskripsi || ""}`.toLowerCase();
  if (text.includes("kebaya") || text.includes("attire") || text.includes("laundry") || text.includes("payet") || text.includes("veil") || text.includes("siger")) {
    return "kebaya";
  }
  return "makeup";
}

const KAS_METHODS = ["Transfer", "Cash", "QRIS", "Lainnya"];

function rupiah(value: unknown) {
  const n = Number(String(value ?? "").replace(/[^\d-]/g, "")) || 0;
  const formatted = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.abs(n));
  return `${n < 0 ? "-" : ""}Rp. ${formatted}`;
}
function dateInput(value: string) {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const m = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
}
function dateDisplay(value: string) {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : value;
}
function todayInput() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function moneyNumber(value: string) {
  return String(value ?? "").replace(/[^\d]/g, "");
}
function parseDateMeta(value: string): { sortKey: number; monthKey: string } {
  const iso = dateInput(value || "");
  if (!iso) return { sortKey: 0, monthKey: "" };
  const [y, m, d] = iso.split("-").map(Number);
  return { sortKey: y * 10000 + m * 100 + d, monthKey: `${iso.slice(0, 7)}` };
}
function formatMonthLabel(monthKey: string) {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  return new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(new Date(y, m - 1, 1));
}
function receivedAmount(row: Row, service: Kind) {
  const orderStatus = (row[service === "kebaya" ? "Status Sewa" : "Status Booking"] || "").toLowerCase();
  if (orderStatus.includes("batal")) return 0;
  const payStatus = (row["Status Pembayaran"] || "").toLowerCase();
  const total = Number(moneyNumber(row[service === "kebaya" ? "Harga Sewa" : "Total Harga"] || "")) || 0;
  const dp = Number(moneyNumber(row.DP || "")) || 0;
  if (payStatus.includes("lunas")) return total || dp;
  return dp;
}
function parseKasJenis(value: string): "Pemasukan" | "Pengeluaran" {
  const v = (value || "").toLowerCase().trim();
  return v.includes("pengeluaran") || v.includes("keluar") ? "Pengeluaran" : "Pemasukan";
}
function statusClass(value: string) {
  const v = value.toLowerCase();
  if (v.includes("lunas") || v.includes("selesai") || v.includes("kembali")) return "status good";
  if (v.includes("batal")) return "status bad";
  return "status pending";
}

function Icon({ name, className = "icon" }: { name: string; className?: string }) {
  switch (name) {
    case "grid":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>;
    case "kebaya":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 3l3 3 3-3" /><path d="M9 3L5 8l3 2v11h8V10l3-2-4-5" /><path d="M8 13h8" /></svg>;
    case "sparkle":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.3L19 10l-5.1 1.7L12 17l-1.9-5.3L5 10l5.1-1.7L12 3z" /><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z" /></svg>;
    case "cashflow":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h13" /><path d="M14 4l3 3-3 3" /><path d="M20 17H7" /><path d="M10 14l-3 3 3 3" /></svg>;
    case "arrowDownLeft":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 7L7 17" /><path d="M17 17H7V7" /></svg>;
    case "arrowUpRight":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17L17 7" /><path d="M7 7h10v10" /></svg>;
    case "scale":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v18" /><path d="M5 7h14" /><path d="M5 7l-3 7h6l-3-7z" /><path d="M19 7l-3 7h6l-3-7z" /><path d="M8 21h8" /></svg>;
    case "info":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><circle cx="12" cy="7.5" r="0.5" fill="currentColor" /></svg>;
    case "receipt":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2V3z" /><path d="M9 8h6M9 12h6M9 16h4" /></svg>;
    case "trend":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></svg>;
    case "wallet":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" /><path d="M16 12h5v4h-5a2 2 0 0 1 0-4z" /></svg>;
    case "clock":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
    case "refresh":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></svg>;
    case "logout":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /><path d="M10 17l5-5-5-5" /><path d="M15 12H3" /></svg>;
    case "plus":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;
    case "search":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>;
    case "arrow":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
    case "lock":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>;
    case "inbox":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 13l2-8h12l2 8v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6z" /><path d="M4 13h5l1.5 2.5h3L15 13h5" /></svg>;
    case "calendar":
      return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></svg>;
    default:
      return null;
  }
}

export default function Home() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [kind, setKind] = useState<Kind>("kebaya");
  const [page, setPage] = useState<Page>("dashboard");
  const [data, setData] = useState<Dashboard>({ kebaya: [], mua: [], kas: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState<Row>({});
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");

  // Keuangan (Pemasukan otomatis & Pengeluaran terpisah: Kebaya & Makeup) state
  const [incomeMonth, setIncomeMonth] = useState("");
  const [incomeQuery, setIncomeQuery] = useState("");
  const [expenseMonth, setExpenseMonth] = useState("");
  const [expenseQuery, setExpenseQuery] = useState("");
  const [kasModal, setKasModal] = useState(false);
  const [expenseModalUnit, setExpenseModalUnit] = useState<ExpenseUnit>("kebaya");
  const [editingKas, setEditingKas] = useState<Row | null>(null);
  const [kasForm, setKasForm] = useState<Row>({});

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const res = await fetch("/api/data?action=dashboard", { cache: "no-store" });
      if (res.status === 401) { setLoggedIn(false); return; }
      const json = await readApiResponse(res);
      if (!json.ok) throw new Error(json.message || "Tidak dapat memuat data.");
      setData({
        kebaya: json.data.kebaya || [],
        mua: json.data.mua || [],
        kas: json.data.kas || []
      });
    } catch (e) { setError(e instanceof Error ? e.message : "Gagal memuat data."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { if (loggedIn) void load(); }, [loggedIn, load]);
  useEffect(() => {
    if (!loggedIn) return;
    const timer = window.setInterval(() => { void load(); }, 15000);
    return () => window.clearInterval(timer);
  }, [loggedIn, load]);

  const rows = data[kind];
  const visibleRows = useMemo(() => rows.filter(row => Object.values(row).join(" ").toLowerCase().includes(query.toLowerCase())), [rows, query]);
  const totalRevenue = [...data.kebaya, ...data.mua].reduce((sum, row) => sum + (Number(moneyNumber(row["Harga Sewa"] || row["Total Harga"] || "")) || 0), 0);
  const totalDp = [...data.kebaya, ...data.mua].reduce((sum, row) => sum + (Number(moneyNumber(row.DP || "")) || 0), 0);
  const totalRemaining = Math.max(0, totalRevenue - totalDp);
  const currentFields = fields[kind];

  // Unified Cashflow Entries (Otomatis dari Kebaya/MUA + Manual dari Pengeluaran makeup dan Attire)
  const cashEntries = useMemo<CashEntry[]>(() => {
    const items: CashEntry[] = [];

    data.kebaya.forEach((row, i) => {
      const amt = receivedAmount(row, "kebaya");
      if (amt <= 0) return;
      const dateStr = row["Tgl Sewa"] || row["Tgl Acara"] || "";
      const meta = parseDateMeta(dateStr);
      const id = row["ID Sewa"] || `SW-${i}`;
      items.push({
        key: `kebaya-${id}-${i}`,
        id,
        date: dateStr,
        sortKey: meta.sortKey,
        monthKey: meta.monthKey,
        jenis: "Pemasukan",
        source: "kebaya",
        sourceLabel: "Otomatis · Kebaya",
        judul: row["Nama Penyewa"] || "Penyewaan Kebaya",
        kategori: "Penyewaan Kebaya",
        deskripsi: row["Paket/Kebaya"] || "",
        metode: row["Status Pembayaran"] || "-",
        nominal: amt,
        keterangan: row.Keterangan || "",
        raw: row
      });
    });

    data.mua.forEach((row, i) => {
      const amt = receivedAmount(row, "mua");
      if (amt <= 0) return;
      const dateStr = row["Tgl Booking"] || row["Tgl Acara"] || "";
      const meta = parseDateMeta(dateStr);
      const id = row["ID Booking"] || `BM-${i}`;
      items.push({
        key: `mua-${id}-${i}`,
        id,
        date: dateStr,
        sortKey: meta.sortKey,
        monthKey: meta.monthKey,
        jenis: "Pemasukan",
        source: "mua",
        sourceLabel: "Otomatis · MUA",
        judul: row["Nama Klien"] || "Booking Makeup",
        kategori: "Booking Makeup",
        deskripsi: row["Paket Makeup"] || "",
        metode: row["Status Pembayaran"] || "-",
        nominal: amt,
        keterangan: row.Keterangan || "",
        raw: row
      });
    });

    data.kas.forEach((row, i) => {
      const jenis = parseKasJenis(row.Jenis || "");
      if (jenis !== "Pengeluaran") return;
      const unit = parseExpenseUnit(row);
      const amt = Number(moneyNumber(row.Nominal || "")) || 0;
      const dateStr = row.Tanggal || "";
      const meta = parseDateMeta(dateStr);
      const id = row["ID Kas"] || `KS-${i}`;
      items.push({
        key: `kas-${id}-${i}`,
        id,
        date: dateStr,
        sortKey: meta.sortKey,
        monthKey: meta.monthKey,
        jenis: "Pengeluaran",
        source: unit === "kebaya" ? "kebaya" : "mua",
        sourceLabel: unit === "kebaya" ? "Pengeluaran Kebaya" : "Pengeluaran Makeup",
        judul: row.Judul || row.Deskripsi || row.Kategori || (unit === "kebaya" ? "Pengeluaran Kebaya" : "Pengeluaran Makeup"),
        kategori: row.Kategori || (unit === "kebaya" ? "Pengeluaran Kebaya" : "Pengeluaran Makeup"),
        deskripsi: row.Deskripsi || "",
        metode: row.Metode || "-",
        nominal: amt,
        keterangan: row.Keterangan || "",
        raw: row
      });
    });

    return items.sort((a, b) => (b.sortKey - a.sortKey) || b.id.localeCompare(a.id));
  }, [data]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    cashEntries.forEach(item => { if (item.monthKey) set.add(item.monthKey); });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [cashEntries]);

  const cashSummary = useMemo(() => {
    let kebayaIncome = 0;
    let muaIncome = 0;
    let kebayaExpense = 0;
    let muaExpense = 0;
    let expenseCount = 0;
    cashEntries.forEach(item => {
      if (item.jenis === "Pemasukan") {
        if (item.source === "kebaya") kebayaIncome += item.nominal;
        else if (item.source === "mua") muaIncome += item.nominal;
      } else {
        if (item.source === "kebaya") kebayaExpense += item.nominal;
        else muaExpense += item.nominal;
        expenseCount += 1;
      }
    });
    const income = kebayaIncome + muaIncome;
    const expense = kebayaExpense + muaExpense;
    return { kebayaIncome, muaIncome, income, kebayaExpense, muaExpense, expense, expenseCount, net: income - expense };
  }, [cashEntries]);

  // Scoped & separated lists for Pemasukan page (otomatis: Kebaya & MUA terpisah)
  const incomeData = useMemo(() => {
    const q = incomeQuery.trim().toLowerCase();
    const match = (item: CashEntry) => {
      if (incomeMonth && item.monthKey !== incomeMonth) return false;
      if (!q) return true;
      return `${item.id} ${item.date} ${item.judul} ${item.kategori} ${item.deskripsi} ${item.metode} ${item.keterangan} ${item.nominal}`.toLowerCase().includes(q);
    };
    const kebayaRows = cashEntries.filter(i => i.jenis === "Pemasukan" && i.source === "kebaya" && match(i));
    const muaRows = cashEntries.filter(i => i.jenis === "Pemasukan" && i.source === "mua" && match(i));

    const sum = (list: CashEntry[]) => list.reduce((s, x) => s + x.nominal, 0);
    const kebayaMonthTotal = sum(cashEntries.filter(i => i.jenis === "Pemasukan" && i.source === "kebaya" && (!incomeMonth || i.monthKey === incomeMonth)));
    const muaMonthTotal = sum(cashEntries.filter(i => i.jenis === "Pemasukan" && i.source === "mua" && (!incomeMonth || i.monthKey === incomeMonth)));

    return {
      kebayaRows,
      muaRows,
      kebayaTotal: kebayaMonthTotal,
      muaTotal: muaMonthTotal,
      grandTotal: kebayaMonthTotal + muaMonthTotal
    };
  }, [cashEntries, incomeMonth, incomeQuery]);

  // Scoped & separated lists for Pengeluaran page (Kebaya & Makeup terpisah)
  const expenseData = useMemo(() => {
    const q = expenseQuery.trim().toLowerCase();
    const allMonthExpense = cashEntries.filter(i => i.jenis === "Pengeluaran" && (!expenseMonth || i.monthKey === expenseMonth));
    const match = (item: CashEntry) => {
      if (!q) return true;
      return `${item.id} ${item.date} ${item.judul} ${item.kategori} ${item.deskripsi} ${item.metode} ${item.keterangan} ${item.nominal}`.toLowerCase().includes(q);
    };
    const kebayaAll = allMonthExpense.filter(i => i.source === "kebaya");
    const makeupAll = allMonthExpense.filter(i => i.source !== "kebaya");
    const kebayaTotal = kebayaAll.reduce((s, x) => s + x.nominal, 0);
    const makeupTotal = makeupAll.reduce((s, x) => s + x.nominal, 0);
    const total = kebayaTotal + makeupTotal;
    const monthIncome = cashEntries
      .filter(i => i.jenis === "Pemasukan" && (!expenseMonth || i.monthKey === expenseMonth))
      .reduce((s, x) => s + x.nominal, 0);
    return {
      kebayaRows: kebayaAll.filter(match),
      makeupRows: makeupAll.filter(match),
      kebayaTotal,
      makeupTotal,
      kebayaCount: kebayaAll.length,
      makeupCount: makeupAll.length,
      total,
      count: allMonthExpense.length,
      monthIncome,
      net: monthIncome - total
    };
  }, [cashEntries, expenseMonth, expenseQuery]);

  async function login(e: React.FormEvent) {
    e.preventDefault(); setLoginError("");
    try {
      const res = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
      const json = await readApiResponse(res);
      if (!json.ok) { setLoginError(json.message || "Login gagal."); return; }
      setLoggedIn(true); setPassword("");
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Login gagal. Periksa koneksi server.");
    }
  }
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setLoggedIn(false); setData({ kebaya: [], mua: [], kas: [] });
  }
  function openCreate() {
    setEditing(null);
    const initial: Row = {};
    currentFields.forEach(f => { initial[f] = ""; });
    initial["Status Pembayaran"] = "Belum Lunas";
    initial[kind === "kebaya" ? "Status Sewa" : "Status Booking"] = "Booking";
    setForm(initial); setModal(true);
  }
  function openEdit(row: Row) {
    setEditing(row); setForm({ ...row }); setModal(true);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); setSaving(true);
    try {
      const payload = { ...form };
      ["Tgl Sewa", "Tgl Booking", "Tgl Acara", "Tgl Kembali"].forEach(f => { if (payload[f]) payload[f] = dateDisplay(payload[f]); });
      const amountKey = kind === "kebaya" ? "Harga Sewa" : "Total Harga";
      const total = Number(moneyNumber(payload[amountKey] || ""));
      const dp = Number(moneyNumber(payload.DP || ""));
      payload.Sisa = String(Math.max(0, total - dp));
      const res = await fetch("/api/data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: editing ? "update" : "create", type: kind, id: editing?.[kind === "kebaya" ? "ID Sewa" : "ID Booking"], data: payload }) });
      const json = await readApiResponse(res);
      if (!json.ok) throw new Error(json.message || "Gagal menyimpan.");
      setModal(false); setToast(editing ? "Data berhasil diperbarui." : "Data berhasil ditambahkan.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Gagal menyimpan data."); }
    finally { setSaving(false); }
  }
  async function remove(row: Row) {
    const idKey = kind === "kebaya" ? "ID Sewa" : "ID Booking";
    if (!confirm(`Hapus transaksi ${row[idKey]}? Tindakan ini tidak dapat dibatalkan.`)) return;
    try {
      const res = await fetch("/api/data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", type: kind, id: row[idKey] }) });
      const json = await readApiResponse(res);
      if (!json.ok) throw new Error(json.message || "Gagal menghapus data.");
      setToast("Data berhasil dihapus."); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Gagal menghapus data."); }
  }

  // Pengeluaran handlers (2 form terpisah: Pengeluaran Kebaya & Pengeluaran Makeup)
  function openCreateExpense(unit: ExpenseUnit) {
    setEditingKas(null);
    setExpenseModalUnit(unit);
    setKasForm({
      Tanggal: todayInput(),
      Jenis: unit === "kebaya" ? "Pengeluaran Kebaya" : "Pengeluaran Makeup",
      Judul: "",
      Kategori: "",
      Deskripsi: "",
      Metode: "Transfer",
      Nominal: "",
      Keterangan: ""
    });
    setKasModal(true);
  }
  function openEditKas(row: Row) {
    const unit = parseExpenseUnit(row);
    setEditingKas(row);
    setExpenseModalUnit(unit);
    setKasForm({
      ...row,
      Jenis: unit === "kebaya" ? "Pengeluaran Kebaya" : "Pengeluaran Makeup",
      Judul: row.Judul || row.Deskripsi || "",
      Tanggal: dateInput(row.Tanggal || "") || row.Tanggal || "",
      Nominal: moneyNumber(row.Nominal || "")
    });
    setKasModal(true);
  }
  async function saveKas(e: React.FormEvent) {
    e.preventDefault(); setSaving(true);
    try {
      const jenisLabel = expenseModalUnit === "kebaya" ? "Pengeluaran Kebaya" : "Pengeluaran Makeup";
      const payload: Row = {
        ...kasForm,
        Tanggal: dateDisplay(kasForm.Tanggal || todayInput()),
        Jenis: jenisLabel,
        Nominal: moneyNumber(kasForm.Nominal || "")
      };
      if (!payload.Nominal || Number(payload.Nominal) <= 0) {
        throw new Error("Nominal harus lebih dari 0.");
      }
      const res = await fetch("/api/data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: editingKas ? "update" : "create",
          type: "kas",
          id: editingKas?.["ID Kas"],
          data: payload
        })
      });
      const json = await readApiResponse(res);
      if (!json.ok) throw new Error(json.message || "Gagal menyimpan pengeluaran.");
      setKasModal(false);
      setToast(editingKas ? `${jenisLabel} diperbarui.` : `${jenisLabel} berhasil dicatat.`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Gagal menyimpan pengeluaran."); }
    finally { setSaving(false); }
  }
  async function removeKas(row: Row) {
    const id = row["ID Kas"];
    if (!confirm(`Hapus catatan pengeluaran ${id}? Tindakan ini tidak dapat dibatalkan.`)) return;
    try {
      const res = await fetch("/api/data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", type: "kas", id })
      });
      const json = await readApiResponse(res);
      if (!json.ok) throw new Error(json.message || "Gagal menghapus pengeluaran.");
      setToast("Pengeluaran berhasil dihapus."); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Gagal menghapus pengeluaran."); }
  }

  const pageTitle =
    page === "dashboard" ? "Dashboard" :
    page === "kebaya" ? "Penyewaan Kebaya" :
    page === "mua" ? "Booking Makeup" :
    page === "pemasukan" ? "Pemasukan" :
    "Pengeluaran";

  if (!loggedIn) return <main className="login-shell">
    <section className="login-card">
      <div className="brand-mark">A</div><p className="eyebrow">AMANDA MAKEUP & ATTIRE</p>
      <h1>Selamat datang</h1><p className="muted">Masuk untuk mengelola penyewaan kebaya, booking makeup, dan arus kas tahun 2027.</p>
      <form onSubmit={login} className="login-form">
        <label>Username<input value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" required /></label>
        <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required /></label>
        {loginError && <p className="error">{loginError}</p>}
        <button className="primary full">Masuk ke aplikasi <Icon name="arrow" className="icon sm" /></button>
      </form>
      <p className="tiny muted login-footer"><Icon name="lock" className="icon sm" /> Akses hanya untuk administrator yang memiliki kredensial.</p>
    </section>
  </main>;

  return <main className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark small">A</div><div><b>Amanda</b><span>MAKEUP & ATTIRE</span></div></div>
      <div className="nav-label">MENU UTAMA</div>
      <nav className="nav-list" aria-label="Menu utama">
        <button className={`nav-item ${page === "dashboard" ? "active" : ""}`} onClick={() => setPage("dashboard")}><span className="nav-icon"><Icon name="grid" /></span><span className="nav-text-full">Dashboard</span><span className="nav-text-short">Beranda</span></button>
        <button className={`nav-item ${page === "kebaya" ? "active" : ""}`} onClick={() => { setPage("kebaya"); setKind("kebaya"); }}><span className="nav-icon"><Icon name="kebaya" /></span><span className="nav-text-full">Penyewaan Kebaya</span><span className="nav-text-short">Kebaya</span></button>
        <button className={`nav-item ${page === "mua" ? "active" : ""}`} onClick={() => { setPage("mua"); setKind("mua"); }}><span className="nav-icon"><Icon name="sparkle" /></span><span className="nav-text-full">Booking Makeup</span><span className="nav-text-short">Makeup</span></button>
        <div className="nav-label nav-section-gap">KEUANGAN</div>
        <button className={`nav-item nav-income ${page === "pemasukan" ? "active" : ""}`} onClick={() => setPage("pemasukan")}><span className="nav-icon"><Icon name="arrowDownLeft" /></span><span className="nav-text-full">Pemasukan</span><span className="nav-text-short">Masuk</span></button>
        <button className={`nav-item nav-expense ${page === "pengeluaran" ? "active" : ""}`} onClick={() => setPage("pengeluaran")}><span className="nav-icon"><Icon name="arrowUpRight" /></span><span className="nav-text-full">Pengeluaran</span><span className="nav-text-short">Keluar</span></button>
      </nav>
      <div className="sidebar-bottom"><div className="sidebar-bottom-row"><span className="online-dot"></span> Terhubung ke backend</div><small>Google Spreadsheet · 2027</small></div>
    </aside>
    <section className="main-area">
      <header className="topbar"><div className="topbar-title"><span className="eyebrow">MANAJEMEN USAHA</span><h2>{pageTitle}</h2></div><div className="top-actions"><span className="year-pill"><Icon name="calendar" className="icon sm" /> TAHUN 2027</span><button className="ghost" onClick={load} aria-label="Sinkronkan"><Icon name="refresh" className={`icon sm ${loading ? "spinning" : ""}`} /><span className="action-label">Sinkronkan</span></button><button className="ghost logout-btn" onClick={logout} aria-label="Keluar"><Icon name="logout" className="icon sm" /><span className="action-label">Keluar</span></button></div></header>
      {error && <div className="alert"><span>{error}</span><button onClick={() => setError("")} aria-label="Tutup pesan">×</button></div>}
      {toast && <div className="toast"><span>{toast}</span><button onClick={() => setToast("")} aria-label="Tutup pesan">×</button></div>}
      {page === "dashboard" ? <div className="content">
        <div className="welcome"><div><p className="eyebrow">RINGKASAN BISNIS</p><h1>Ringkasan Amanda</h1><p className="muted">Pantau aktivitas penyewaan kebaya, layanan makeup, dan saldo bersih usaha dalam satu tempat.</p></div><div className="date-box"><span>HARI INI</span><b>{new Intl.DateTimeFormat("id-ID", { dateStyle: "full" }).format(new Date())}</b></div></div>

        <section className="cashflow-hero" aria-label="Ringkasan arus kas usaha">
          <div className="cashflow-hero-head">
            <div>
              <p className="eyebrow">ARUS KAS &amp; SALDO BERSIH</p>
              <h3>Ringkasan Keuangan Usaha</h3>
            </div>
            <div className="hero-links">
              <button className="text-button" onClick={() => setPage("pemasukan")}>Lihat pemasukan <Icon name="arrow" className="icon sm" /></button>
              <button className="text-button" onClick={() => setPage("pengeluaran")}>Lihat pengeluaran <Icon name="arrow" className="icon sm" /></button>
            </div>
          </div>
          <div className="cashflow-grid">
            <button type="button" className="cf-card income cf-clickable" onClick={() => setPage("pemasukan")}>
              <div className="cf-top"><span>Total uang masuk</span><i><Icon name="arrowDownLeft" className="icon" /></i></div>
              <strong>{rupiah(cashSummary.income)}</strong>
              <small>Kebaya: {rupiah(cashSummary.kebayaIncome)} · MUA: {rupiah(cashSummary.muaIncome)}</small>
            </button>
            <button type="button" className="cf-card expense cf-clickable" onClick={() => setPage("pengeluaran")}>
              <div className="cf-top"><span>Total uang keluar</span><i><Icon name="arrowUpRight" className="icon" /></i></div>
              <strong>{rupiah(cashSummary.expense)}</strong>
              <small>Kebaya: {rupiah(cashSummary.kebayaExpense)} · Makeup: {rupiah(cashSummary.muaExpense)}</small>
            </button>
            <div className={`cf-card balance ${cashSummary.net < 0 ? "negative" : ""}`}>
              <div className="cf-top"><span>Saldo bersih usaha</span><i><Icon name="scale" className="icon" /></i></div>
              <strong>{rupiah(cashSummary.net)}</strong>
              <small>{cashSummary.net > 0 ? "Surplus · Uang masuk lebih besar" : cashSummary.net < 0 ? "Defisit · Pengeluaran melebihi pemasukan" : "Imbang · Belum ada selisih kas"}</small>
            </div>
          </div>
        </section>

        <div className="stats-grid">
          <Stat label="Total transaksi" value={String(data.kebaya.length + data.mua.length)} note="Kebaya + booking MUA" icon={<Icon name="receipt" className="icon lg" />} tone="plum" />
          <Stat label="Total nilai transaksi" value={rupiah(totalRevenue)} note="Akumulasi nilai pesanan" icon={<Icon name="trend" className="icon lg" />} tone="sage" />
          <Stat label="Total DP tercatat" value={rupiah(totalDp)} note="Pembayaran uang muka" icon={<Icon name="wallet" className="icon lg" />} tone="gold" />
          <Stat label="Sisa pembayaran" value={rupiah(totalRemaining)} note="Estimasi dari total dikurangi DP" icon={<Icon name="clock" className="icon lg" />} tone="mauve" />
        </div>
        <div className="split-grid">
          <section className="panel service-panel kebaya"><div className="panel-head"><div><h3>Penyewaan Kebaya</h3><p className="muted">Ringkasan transaksi kebaya</p></div><button className="text-button" onClick={() => { setPage("kebaya"); setKind("kebaya"); }}>Lihat data <Icon name="arrow" className="icon sm" /></button></div><div className="big-number">{data.kebaya.length}<small>transaksi</small></div><p className="service-value">Total nilai: <b>{rupiah(data.kebaya.reduce((s, r) => s + Number(moneyNumber(r["Harga Sewa"] || "")), 0))}</b></p></section>
          <section className="panel service-panel mua"><div className="panel-head"><div><h3>Booking Makeup</h3><p className="muted">Ringkasan layanan MUA</p></div><button className="text-button" onClick={() => { setPage("mua"); setKind("mua"); }}>Lihat data <Icon name="arrow" className="icon sm" /></button></div><div className="big-number">{data.mua.length}<small>booking</small></div><p className="service-value">Total nilai: <b>{rupiah(data.mua.reduce((s, r) => s + Number(moneyNumber(r["Total Harga"] || "")), 0))}</b></p></section>
        </div>
        <section className="panel recent-panel"><div className="panel-head"><div><h3>Transaksi terbaru</h3><p className="muted">Gabungan data dari kedua sheet</p></div></div><div className="table-wrap"><table><thead><tr><th>Jenis</th><th>ID</th><th>Nama</th><th>Tanggal acara</th><th>Nilai</th><th>Status</th></tr></thead><tbody>{[...data.kebaya.map(r => ({ ...r, __kind: "Kebaya" } as Row)), ...data.mua.map(r => ({ ...r, __kind: "MUA" } as Row))].slice(-8).reverse().map((r, i) => <tr key={i}><td><span className={`kind-chip ${r.__kind === "Kebaya" ? "kebaya" : "mua"}`}>{r.__kind}</span></td><td><span className="id-badge">{r["ID Sewa"] || r["ID Booking"]}</span></td><td><b>{r["Nama Penyewa"] || r["Nama Klien"]}</b></td><td>{r["Tgl Acara"]}</td><td><b>{rupiah(r["Harga Sewa"] || r["Total Harga"])}</b></td><td><span className={statusClass(r["Status Pembayaran"] || "")}>{r["Status Pembayaran"] || "-"}</span></td></tr>)}</tbody></table>{!data.kebaya.length && !data.mua.length && <div className="empty"><span className="empty-icon"><Icon name="inbox" className="icon lg" /></span><span>Belum ada transaksi tahun 2027.</span></div>}</div></section>
      </div> : page === "pemasukan" ? <div className="content">
        <div className="list-heading">
          <div>
            <p className="eyebrow">UANG MASUK 2027</p>
            <h1>Pemasukan Usaha</h1>
            <p className="muted">Dihitung otomatis dari transaksi Penyewaan Kebaya dan Booking Makeup yang sudah diterima.</p>
          </div>
        </div>

        <div className="stats-grid cols-3">
          <Stat label={`Total pemasukan${incomeMonth ? ` (${formatMonthLabel(incomeMonth)})` : ""}`} value={rupiah(incomeData.grandTotal)} note="Otomatis dari Kebaya + Booking MUA" icon={<Icon name="arrowDownLeft" className="icon lg" />} tone="sage" />
          <Stat label="Dari Penyewaan Kebaya" value={rupiah(incomeData.kebayaTotal)} note={`${incomeData.kebayaRows.length} transaksi diterima`} icon={<Icon name="kebaya" className="icon lg" />} tone="plum" />
          <Stat label="Dari Booking Makeup" value={rupiah(incomeData.muaTotal)} note={`${incomeData.muaRows.length} booking diterima`} icon={<Icon name="sparkle" className="icon lg" />} tone="gold" />
        </div>

        <div className="toolbar">
          <div className="search-wrap">
            <span className="search-icon"><Icon name="search" className="icon" /></span>
            <input className="search" placeholder="Cari judul, nama, paket, ID..." value={incomeQuery} onChange={e => setIncomeQuery(e.target.value)} />
          </div>
          <div className="toolbar-right">
            <select className="month-select" aria-label="Filter bulan pemasukan" value={incomeMonth} onChange={e => setIncomeMonth(e.target.value)}>
              <option value="">Semua bulan</option>
              {availableMonths.map(m => <option key={m} value={m}>{formatMonthLabel(m)}</option>)}
            </select>
          </div>
        </div>

        <div className="stacked-sections">
          {/* 1. Pemasukan Penyewaan Kebaya */}
          <section className="panel recent-panel section-card kebaya">
            <div className="panel-head">
              <div>
                <div className="section-title-row">
                  <h3>Pemasukan Penyewaan Kebaya</h3>
                  <span className="kind-chip kebaya">Otomatis · {incomeData.kebayaRows.length} data</span>
                </div>
                <p className="muted">Uang diterima dari status Lunas / DP pada menu Penyewaan Kebaya (batal tidak dihitung).</p>
              </div>
              <div className="section-head-right">
                <span className="subtotal-pill in">{rupiah(incomeData.kebayaTotal)}</span>
                <button className="text-button" onClick={() => { setKind("kebaya"); setPage("kebaya"); }}>Kelola Kebaya <Icon name="arrow" className="icon sm" /></button>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>ID</th><th>Tanggal</th><th>Nama Penyewa</th><th>Paket / Kebaya</th><th>Status</th><th>Uang Masuk</th><th>Aksi</th></tr></thead>
                <tbody>
                  {incomeData.kebayaRows.map(item => (
                    <tr key={item.key}>
                      <td><span className="id-badge">{item.id}</span></td>
                      <td>{item.date || "-"}</td>
                      <td><b>{item.judul}</b></td>
                      <td>{item.deskripsi || "-"}</td>
                      <td><span className={statusClass(item.metode)}>{item.metode}</span></td>
                      <td><span className="amount-text in">+{rupiah(item.nominal)}</span></td>
                      <td><div className="row-actions"><button onClick={() => { setKind("kebaya"); setPage("kebaya"); }}>Lihat</button></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!incomeData.kebayaRows.length && <div className="empty compact-empty">Belum ada pemasukan dari Penyewaan Kebaya pada filter ini.</div>}
            </div>
          </section>

          {/* 2. Pemasukan Booking Makeup (MUA) */}
          <section className="panel recent-panel section-card mua">
            <div className="panel-head">
              <div>
                <div className="section-title-row">
                  <h3>Pemasukan Booking Makeup (MUA)</h3>
                  <span className="kind-chip mua">Otomatis · {incomeData.muaRows.length} data</span>
                </div>
                <p className="muted">Uang diterima dari status Lunas / DP pada menu Booking Makeup (batal tidak dihitung).</p>
              </div>
              <div className="section-head-right">
                <span className="subtotal-pill in">{rupiah(incomeData.muaTotal)}</span>
                <button className="text-button" onClick={() => { setKind("mua"); setPage("mua"); }}>Kelola MUA <Icon name="arrow" className="icon sm" /></button>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>ID</th><th>Tanggal</th><th>Nama Klien</th><th>Paket Makeup</th><th>Status</th><th>Uang Masuk</th><th>Aksi</th></tr></thead>
                <tbody>
                  {incomeData.muaRows.map(item => (
                    <tr key={item.key}>
                      <td><span className="id-badge">{item.id}</span></td>
                      <td>{item.date || "-"}</td>
                      <td><b>{item.judul}</b></td>
                      <td>{item.deskripsi || "-"}</td>
                      <td><span className={statusClass(item.metode)}>{item.metode}</span></td>
                      <td><span className="amount-text in">+{rupiah(item.nominal)}</span></td>
                      <td><div className="row-actions"><button onClick={() => { setKind("mua"); setPage("mua"); }}>Lihat</button></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!incomeData.muaRows.length && <div className="empty compact-empty">Belum ada pemasukan dari Booking Makeup pada filter ini.</div>}
            </div>
          </section>
        </div>
      </div> : page === "pengeluaran" ? <div className="content">
        <div className="list-heading">
          <div>
            <p className="eyebrow">UANG KELUAR 2027</p>
            <h1>Pengeluaran Usaha</h1>
            <p className="muted">Dipisahkan rapi menjadi Pengeluaran Kebaya dan Pengeluaran Makeup (MUA).</p>
          </div>
          <div className="heading-actions">
            <button className="btn-kebaya" onClick={() => openCreateExpense("kebaya")}><Icon name="plus" className="icon sm" /> Pengeluaran Kebaya</button>
            <button className="btn-makeup" onClick={() => openCreateExpense("makeup")}><Icon name="plus" className="icon sm" /> Pengeluaran Makeup</button>
          </div>
        </div>

        <div className="stats-grid">
          <Stat label={`Total pengeluaran${expenseMonth ? ` (${formatMonthLabel(expenseMonth)})` : ""}`} value={rupiah(expenseData.total)} note={`${expenseData.count} total catatan`} icon={<Icon name="arrowUpRight" className="icon lg" />} tone="rose" />
          <Stat label="Pengeluaran Kebaya" value={rupiah(expenseData.kebayaTotal)} note={`${expenseData.kebayaCount} catatan kebaya`} icon={<Icon name="kebaya" className="icon lg" />} tone="plum" />
          <Stat label="Pengeluaran Makeup" value={rupiah(expenseData.makeupTotal)} note={`${expenseData.makeupCount} catatan makeup`} icon={<Icon name="sparkle" className="icon lg" />} tone="gold" />
          <Stat label="Saldo bersih usaha" value={rupiah(expenseData.net)} note={expenseData.net > 0 ? "Status: Surplus" : expenseData.net < 0 ? "Status: Defisit" : "Status: Imbang"} icon={<Icon name="scale" className="icon lg" />} tone={expenseData.net < 0 ? "rose" : "sage"} />
        </div>

        <div className="toolbar">
          <div className="search-wrap">
            <span className="search-icon"><Icon name="search" className="icon" /></span>
            <input className="search" placeholder="Cari judul, kategori, keterangan, ID..." value={expenseQuery} onChange={e => setExpenseQuery(e.target.value)} />
          </div>
          <div className="toolbar-right">
            <select className="month-select" aria-label="Filter bulan pengeluaran" value={expenseMonth} onChange={e => setExpenseMonth(e.target.value)}>
              <option value="">Semua bulan</option>
              {availableMonths.map(m => <option key={m} value={m}>{formatMonthLabel(m)}</option>)}
            </select>
          </div>
        </div>

        <div className="stacked-sections">
          {/* 1. Pengeluaran Kebaya */}
          <section className="panel recent-panel section-card kebaya">
            <div className="panel-head">
              <div>
                <div className="section-title-row">
                  <h3>Pengeluaran Kebaya</h3>
                  <span className="kind-chip kebaya">{expenseData.kebayaRows.length} data</span>
                </div>
                <p className="muted">Biaya laundry, permak, payet, pembelian kebaya/veil/siger, dan perawatan attire.</p>
              </div>
              <div className="section-head-right">
                <span className="subtotal-pill out">−{rupiah(expenseData.kebayaTotal)}</span>
                <button className="btn-kebaya sm" onClick={() => openCreateExpense("kebaya")}><Icon name="plus" className="icon sm" /> Tambah</button>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>ID</th><th>Tanggal</th><th>Judul &amp; Kategori</th><th>Metode</th><th>Nominal</th><th>Keterangan</th><th>Aksi</th></tr></thead>
                <tbody>
                  {expenseData.kebayaRows.map(item => (
                    <tr key={item.key}>
                      <td><span className="id-badge">{item.id}</span></td>
                      <td>{item.date || "-"}</td>
                      <td><b>{item.judul}</b><small>{[item.kategori, item.deskripsi].filter(Boolean).join(" · ")}</small></td>
                      <td>{item.metode}</td>
                      <td><span className="amount-text out">−{rupiah(item.nominal)}</span></td>
                      <td>{item.keterangan || "-"}</td>
                      <td>
                        <div className="row-actions">
                          <button onClick={() => openEditKas(item.raw)} aria-label="Edit">Edit</button>
                          <button className="danger-text" onClick={() => removeKas(item.raw)} aria-label="Hapus">Hapus</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!expenseData.kebayaRows.length && <div className="empty compact-empty">Belum ada pengeluaran kebaya pada filter ini. Klik “Pengeluaran Kebaya” untuk menambahkan.</div>}
            </div>
          </section>

          {/* 2. Pengeluaran Makeup (MUA) */}
          <section className="panel recent-panel section-card mua">
            <div className="panel-head">
              <div>
                <div className="section-title-row">
                  <h3>Pengeluaran Makeup (MUA)</h3>
                  <span className="kind-chip mua">{expenseData.makeupRows.length} data</span>
                </div>
                <p className="muted">Biaya perlengkapan makeup, skincare, bulu mata, spons, fee asisten, dan transport MUA.</p>
              </div>
              <div className="section-head-right">
                <span className="subtotal-pill out">−{rupiah(expenseData.makeupTotal)}</span>
                <button className="btn-makeup sm" onClick={() => openCreateExpense("makeup")}><Icon name="plus" className="icon sm" /> Tambah</button>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>ID</th><th>Tanggal</th><th>Judul &amp; Kategori</th><th>Metode</th><th>Nominal</th><th>Keterangan</th><th>Aksi</th></tr></thead>
                <tbody>
                  {expenseData.makeupRows.map(item => (
                    <tr key={item.key}>
                      <td><span className="id-badge">{item.id}</span></td>
                      <td>{item.date || "-"}</td>
                      <td><b>{item.judul}</b><small>{[item.kategori, item.deskripsi].filter(Boolean).join(" · ")}</small></td>
                      <td>{item.metode}</td>
                      <td><span className="amount-text out">−{rupiah(item.nominal)}</span></td>
                      <td>{item.keterangan || "-"}</td>
                      <td>
                        <div className="row-actions">
                          <button onClick={() => openEditKas(item.raw)} aria-label="Edit">Edit</button>
                          <button className="danger-text" onClick={() => removeKas(item.raw)} aria-label="Hapus">Hapus</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!expenseData.makeupRows.length && <div className="empty compact-empty">Belum ada pengeluaran makeup pada filter ini. Klik “Pengeluaran Makeup” untuk menambahkan.</div>}
            </div>
          </section>
        </div>
      </div> : <div className="content">
        <div className="list-heading"><div><p className="eyebrow">DATABASE TRANSAKSI 2027</p><h1>{kind === "kebaya" ? "Data Penyewaan Kebaya" : "Data Booking Makeup"}</h1><p className="muted">Data tersimpan pada sheet Google Spreadsheet masing-masing.</p></div><button className="primary" onClick={openCreate}><Icon name="plus" className="icon sm" /> Tambah data</button></div>
        <div className="toolbar"><div className="search-wrap"><span className="search-icon"><Icon name="search" className="icon" /></span><input className="search" placeholder="Cari nama, ID, paket, tanggal..." value={query} onChange={e => setQuery(e.target.value)} /></div><span className="count-pill">{visibleRows.length} data</span></div>
        <section className="panel table-panel"><div className="table-wrap"><table><thead><tr><th>ID</th><th>Nama</th><th>Tanggal acara</th><th>Paket</th><th>Total</th><th>DP</th><th>Sisa</th><th>Pembayaran</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{visibleRows.map((r, i) => <tr key={r["ID Sewa"] || r["ID Booking"] || i}><td><span className="id-badge">{r["ID Sewa"] || r["ID Booking"]}</span></td><td><b>{r["Nama Penyewa"] || r["Nama Klien"]}</b><small>{r.WhatsApp || "-"}</small></td><td>{r["Tgl Acara"] || "-"}</td><td>{r["Paket/Kebaya"] || r["Paket Makeup"] || "-"}</td><td><b>{rupiah(r["Harga Sewa"] || r["Total Harga"])}</b></td><td>{rupiah(r.DP)}</td><td>{rupiah(r.Sisa)}</td><td><span className={statusClass(r["Status Pembayaran"] || "")}>{r["Status Pembayaran"] || "-"}</span></td><td>{r["Status Sewa"] || r["Status Booking"] || "-"}</td><td><div className="row-actions"><button onClick={() => openEdit(r)} aria-label="Edit">Edit</button><button className="danger-text" onClick={() => remove(r)} aria-label="Hapus">Hapus</button></div></td></tr>)}</tbody></table>{loading && <div className="empty"><span className="empty-icon"><Icon name="refresh" className="icon lg spinning" /></span><span>Memuat data...</span></div>}{!loading && !visibleRows.length && <div className="empty"><span className="empty-icon"><Icon name="inbox" className="icon lg" /></span><span>Belum ada data. Klik “Tambah data” untuk mulai mencatat.</span></div>}</div></section>
      </div>}
    </section>

    {modal && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setModal(false); }}><form className="modal" onSubmit={save}><div className="modal-head"><div><p className="eyebrow">{editing ? "UBAH TRANSAKSI" : "TRANSAKSI BARU"}</p><h2>{editing ? "Edit data" : "Tambah data"} {kind === "kebaya" ? "Kebaya" : "MUA"}</h2></div><button type="button" className="close" onClick={() => setModal(false)} aria-label="Tutup modal">×</button></div><div className="form-grid">{currentFields.map(field => <label className={["Alamat", "Keterangan"].includes(field) ? "wide" : ""} key={field}>{labels[field] || field}{field.startsWith("Tgl ") ? <input type="date" value={dateInput(form[field] || "")} onChange={e => setForm({ ...form, [field]: e.target.value })} /> : field === "Status Pembayaran" ? <select value={form[field] || "Belum Lunas"} onChange={e => setForm({ ...form, [field]: e.target.value })}><option>Belum Lunas</option><option>DP</option><option>Lunas</option></select> : field === "Status Sewa" || field === "Status Booking" ? <select value={form[field] || ""} onChange={e => setForm({ ...form, [field]: e.target.value })}>{(kind === "kebaya" ? ["Booking", "Sedang Disewa", "Sudah Kembali", "Batal"] : ["Booking", "Dikonfirmasi", "Selesai", "Batal"]).map(x => <option key={x}>{x}</option>)}</select> : field === "Alamat" || field === "Keterangan" ? <textarea rows={2} value={form[field] || ""} onChange={e => setForm({ ...form, [field]: e.target.value })} /> : <input value={form[field] || ""} onChange={e => setForm({ ...form, [field]: e.target.value })} required={["Nama Penyewa", "Nama Klien", kind === "kebaya" ? "Harga Sewa" : "Total Harga"].includes(field)} />}</label>)}</div><div className="modal-foot"><p className="muted">ID dan sisa pembayaran dibuat otomatis oleh sistem.</p><button type="button" className="ghost" onClick={() => setModal(false)}>Batal</button><button className="primary" disabled={saving}>{saving ? "Menyimpan..." : "Simpan transaksi"}</button></div></form></div>}

    {kasModal && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setKasModal(false); }}>
      <form className={`modal kas-modal ${expenseModalUnit === "kebaya" ? "mode-kebaya" : "mode-makeup"}`} onSubmit={saveKas}>
        <div className="modal-head">
          <div className="modal-title-wrap">
            <span className={`modal-badge ${expenseModalUnit === "kebaya" ? "kebaya" : "makeup"}`}>
              <Icon name={expenseModalUnit === "kebaya" ? "kebaya" : "sparkle"} className="icon" />
            </span>
            <div>
              <p className={`eyebrow ${expenseModalUnit === "kebaya" ? "eyebrow-kebaya" : "eyebrow-makeup"}`}>
                {editingKas ? `UBAH PENGELUARAN ${expenseModalUnit === "kebaya" ? "KEBAYA" : "MAKEUP"}` : `FORM PENGELUARAN ${expenseModalUnit === "kebaya" ? "KEBAYA" : "MAKEUP"}`}
              </p>
              <h2>{editingKas ? "Edit" : "Catat"} Pengeluaran {expenseModalUnit === "kebaya" ? "Kebaya" : "Makeup"}</h2>
            </div>
          </div>
          <button type="button" className="close" onClick={() => setKasModal(false)} aria-label="Tutup modal">×</button>
        </div>

        <div className="kas-section">
          <div className="kas-section-title">1. Judul Pengeluaran {expenseModalUnit === "kebaya" ? "Kebaya" : "Makeup"}</div>
          <div className="form-grid kas-grid">
            <label className="wide">Judul Pengeluaran
              <input placeholder={expenseModalUnit === "kebaya" ? "Contoh: Laundry 3 kebaya pengantin" : "Contoh: Beli foundation & bulu mata"} value={kasForm.Judul || ""} onChange={e => setKasForm({ ...kasForm, Judul: e.target.value })} required />
            </label>
          </div>
        </div>

        <div className="kas-section">
          <div className="kas-section-title">2. Tanggal &amp; Metode Pembayaran</div>
          <div className="form-grid kas-grid">
            <label>Tanggal Pengeluaran
              <input type="date" value={dateInput(kasForm.Tanggal || "")} onChange={e => setKasForm({ ...kasForm, Tanggal: e.target.value })} required />
            </label>
            <label>Metode Pembayaran
              <select value={kasForm.Metode || "Transfer"} onChange={e => setKasForm({ ...kasForm, Metode: e.target.value })}>
                {KAS_METHODS.map(m => <option key={m}>{m}</option>)}
              </select>
            </label>
          </div>
        </div>

        <div className="kas-section">
          <div className="kas-section-title">3. Kategori &amp; Nominal Pengeluaran</div>
          <div className="form-grid kas-grid">
            <label>Kategori Pengeluaran
              <input list="kas-category-options" placeholder="Pilih atau ketik kategori..." value={kasForm.Kategori || ""} onChange={e => setKasForm({ ...kasForm, Kategori: e.target.value })} required />
              <datalist id="kas-category-options">
                {EXPENSE_CATEGORIES[expenseModalUnit].map(c => <option key={c} value={c} />)}
              </datalist>
            </label>
            <label>Nominal Pengeluaran (Rp.)
              <input inputMode="numeric" placeholder="Contoh: 150000" value={kasForm.Nominal || ""} onChange={e => setKasForm({ ...kasForm, Nominal: moneyNumber(e.target.value) })} required />
              <span className="nominal-preview">{kasForm.Nominal ? rupiah(kasForm.Nominal) : "Rp. 0"}</span>
            </label>
          </div>
        </div>

        <div className="kas-section">
          <div className="kas-section-title">4. Rincian &amp; Catatan Tambahan</div>
          <div className="form-grid kas-grid">
            <label className="wide">Deskripsi (opsional)
              <input placeholder={expenseModalUnit === "kebaya" ? "Contoh: Cuci kilat kebaya maroon & veil putih" : "Contoh: Stok makeup untuk acara bulan Januari"} value={kasForm.Deskripsi || ""} onChange={e => setKasForm({ ...kasForm, Deskripsi: e.target.value })} />
            </label>
            <label className="wide">Keterangan / Bukti Nota (opsional)
              <textarea rows={2} placeholder="Nomor nota, nama toko, atau catatan tambahan..." value={kasForm.Keterangan || ""} onChange={e => setKasForm({ ...kasForm, Keterangan: e.target.value })} />
            </label>
          </div>
        </div>

        <div className="modal-foot">
          <p className="muted">ID pengeluaran (KS001, dst.) dibuat otomatis dan saldo bersih langsung terbarui.</p>
          <button type="button" className="ghost" onClick={() => setKasModal(false)}>Batal</button>
          <button className={expenseModalUnit === "kebaya" ? "btn-kebaya" : "btn-makeup"} disabled={saving}>
            {saving ? "Menyimpan..." : `Simpan Pengeluaran ${expenseModalUnit === "kebaya" ? "Kebaya" : "Makeup"}`}
          </button>
        </div>
      </form>
    </div>}
  </main>;
}

function Stat({ label, value, note, icon, tone }: { label: string; value: string; note: string; icon: ReactNode; tone?: string }) {
  return <div className={`stat-card${tone ? ` tone-${tone}` : ""}`}><div className="stat-top"><span>{label}</span><i>{icon}</i></div><strong>{value}</strong><small>{note}</small></div>;
}
