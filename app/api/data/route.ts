
import { NextResponse } from "next/server";
import { hasSession } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function config() {
  const url = process.env.GAS_URL?.trim();
  const token = process.env.GAS_API_TOKEN?.trim();

  if (!url || !token) {
    throw new Error(
      "Konfigurasi GAS_URL dan GAS_API_TOKEN belum lengkap di Environment Variables."
    );
  }

  if (
    !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec(?:\?.*)?$/.test(
      url
    )
  ) {
    throw new Error(
      "GAS_URL tidak valid. Gunakan URL deployment Google Apps Script yang berakhiran /exec."
    );
  }

  return { url, token };
}

async function parseUpstreamResponse(response: Response) {
  const raw = await response.text();
  const contentType = response.headers.get("content-type") || "";

  let data: unknown;

  try {
    data = JSON.parse(raw);
  } catch {
    const preview = raw
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 250);

    if (/<!doctype html|<html/i.test(raw)) {
      throw new Error(
        `Google Apps Script mengembalikan HTML, bukan JSON. HTTP ${response.status}. Respons: ${preview || "HTML kosong"}`
      );
    }

    throw new Error(
      `Respons Google Apps Script bukan JSON yang valid. HTTP ${response.status}. Content-Type: ${contentType}. Respons: ${preview || "Respons kosong"}`
    );
  }

  if (!response.ok) {
    const message =
      typeof data === "object" &&
      data !== null &&
      "message" in data
        ? String(data.message)
        : `Google Apps Script gagal. HTTP ${response.status}.`;

    throw new Error(message);
  }

  return data;
}

/**
 * Memeriksa apakah perubahan status Booking Makeup
 * benar-benar sudah tersimpan di Google Spreadsheet.
 */
async function verifyMuaLunasUpdate(
  url: string,
  token: string,
  id: string
): Promise<boolean> {
  const target = new URL(url);

  target.searchParams.set("action", "list");
  target.searchParams.set("type", "mua");
  target.searchParams.set("token", token);

  const response = await fetch(target.toString(), {
    method: "GET",
    cache: "no-store",
    redirect: "follow",
    headers: {
      Accept: "application/json"
    },
    signal: AbortSignal.timeout(30000)
  });

  const result = await parseUpstreamResponse(response);

  if (
    typeof result !== "object" ||
    result === null ||
    !("ok" in result) ||
    result.ok !== true ||
    !("data" in result) ||
    !Array.isArray(result.data)
  ) {
    return false;
  }

  return result.data.some((item: unknown) => {
    if (typeof item !== "object" || item === null) {
      return false;
    }

    const row = item as Record<string, unknown>;

    const bookingId = String(row["ID Booking"] ?? "").trim();
    const paymentStatus = String(
      row["Status Pembayaran"] ?? ""
    )
      .trim()
      .toLowerCase();

    return (
      bookingId === id.trim() &&
      paymentStatus === "lunas"
    );
  });
}

export async function GET(request: Request) {
  if (!(await hasSession())) {
    return NextResponse.json(
      {
        ok: false,
        message: "Sesi berakhir. Silakan login kembali."
      },
      { status: 401 }
    );
  }

  try {
    const { url, token } = config();

    const incoming = new URL(request.url);

    const action =
      incoming.searchParams.get("action") || "dashboard";

    const type =
      incoming.searchParams.get("type") || "";

    const target = new URL(url);

    target.searchParams.set("action", action);
    target.searchParams.set("token", token);

    if (type) {
      target.searchParams.set("type", type);
    }

    const upstream = await fetch(target.toString(), {
      method: "GET",
      cache: "no-store",
      redirect: "follow",
      headers: {
        Accept: "application/json"
      },
      signal: AbortSignal.timeout(30000)
    });

    const data = await parseUpstreamResponse(upstream);

    return NextResponse.json(data);
  } catch (error) {
    console.error("[API DATA GET]", error);

    return NextResponse.json(
      {
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : "Gagal mengambil data dari Google Spreadsheet."
      },
      { status: 502 }
    );
  }
}

export async function POST(request: Request) {
  if (!(await hasSession())) {
    return NextResponse.json(
      {
        ok: false,
        message: "Sesi berakhir. Silakan login kembali."
      },
      { status: 401 }
    );
  }

  try {
    const { url, token } = config();

    let body: Record<string, unknown>;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          ok: false,
          message: "Format permintaan tidak valid."
        },
        { status: 400 }
      );
    }

    const upstream = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
        Accept: "application/json"
      },
      body: JSON.stringify({
        ...body,
        token
      }),
      cache: "no-store",
      redirect: "follow",
      signal: AbortSignal.timeout(30000)
    });

    try {
      const data = await parseUpstreamResponse(upstream);

      return NextResponse.json(data);
    } catch (upstreamError) {
      /**
       * Penanganan khusus update Booking Makeup menjadi Lunas.
       * Google terkadang mengembalikan HTML meskipun perubahan
       * sudah berhasil ditulis ke Spreadsheet.
       */
      const updateData =
        typeof body.data === "object" &&
        body.data !== null
          ? (body.data as Record<string, unknown>)
          : {};

      const isMuaLunasUpdate =
        body.action === "update" &&
        body.type === "mua" &&
        typeof body.id === "string" &&
        String(
          updateData["Status Pembayaran"] ?? ""
        )
          .trim()
          .toLowerCase() === "lunas";

      if (isMuaLunasUpdate) {
        try {
          const verified = await verifyMuaLunasUpdate(
            url,
            token,
            body.id as string
          );

          if (verified) {
            console.log(
              "[API DATA POST] Booking Makeup berhasil diverifikasi:",
              body.id
            );

            return NextResponse.json({
              ok: true,
              data: {
                id: body.id,
                verified: true
              }
            });
          }
        } catch (verifyError) {
          console.error(
            "[VERIFY MUA UPDATE]",
            verifyError
          );
        }
      }

      throw upstreamError;
    }
  } catch (error) {
    console.error("[API DATA POST]", error);

    return NextResponse.json(
      {
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : "Gagal menyimpan data ke Google Spreadsheet."
      },
      { status: 502 }
    );
  }
}
