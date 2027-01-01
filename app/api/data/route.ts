
import { NextResponse } from "next/server";
import { hasSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

function config() {
  const url = process.env.GAS_URL?.trim();
  const token = process.env.GAS_API_TOKEN?.trim();

  if (!url || !token) {
    throw new Error(
      "Konfigurasi GAS_URL dan GAS_API_TOKEN belum lengkap di Environment Variables."
    );
  }

  if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec(?:\?.*)?$/.test(url)) {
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
        `Google Apps Script mengembalikan HTML, bukan JSON. HTTP ${response.status}. Periksa URL deployment, izin akses Web App, dan versi deployment. Respons: ${preview || "HTML kosong"}`
      );
    }

    throw new Error(
      `Respons Google Apps Script bukan JSON yang valid. HTTP ${response.status}. Content-Type: ${contentType}. Respons: ${preview || "Respons kosong"}`
    );
  }

  if (!response.ok) {
    const message =
      typeof data === "object" && data !== null && "message" in data
        ? String(data.message)
        : `Google Apps Script gagal. HTTP ${response.status}.`;

    throw new Error(message);
  }

  return data;
}

export async function GET(request: Request) {
  if (!(await hasSession())) {
    return NextResponse.json(
      { ok: false, message: "Sesi berakhir. Silakan login kembali." },
      { status: 401 }
    );
  }

  try {
    const { url, token } = config();
    const incoming = new URL(request.url);
    const action = incoming.searchParams.get("action") || "dashboard";
    const type = incoming.searchParams.get("type") || "";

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
      }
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
      { ok: false, message: "Sesi berakhir. Silakan login kembali." },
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
        { ok: false, message: "Format permintaan tidak valid." },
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
      redirect: "follow"
    });

    const data = await parseUpstreamResponse(upstream);

    return NextResponse.json(data);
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
