
type ExpenseUnit = "kebaya" | "makeup";

type ApiResponse = { ok?: boolean; message?: string; data?: any; [key: string]: any };

async function readApiJson<T = ApiResponse>(response: Response): Promise<T> {
  const raw = await response.text();
  let result: T;

  try {
    result = JSON.parse(raw) as T;
  } catch {
    const preview = raw.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);
    throw new Error(
      `API tidak mengirim JSON yang valid (HTTP ${response.status}). ${preview || "Respons kosong."}`
    );
  }

  const data = result as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(String(data.message || `Permintaan gagal (HTTP ${response.status}).`));
  }
  return result;
}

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
