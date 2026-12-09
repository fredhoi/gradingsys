import { NextResponse } from "next/server";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      password?: unknown;
    };
    const submittedPassword =
      typeof body.password === "string" ? body.password : "";

    const expectedPassword =
      process.env.ADMIN_PASSWORD ??
      process.env.NEXT_PUBLIC_ADMIN_PASSWORD ??
      "admin2026";

    if (!submittedPassword || submittedPassword !== expectedPassword) {
      return NextResponse.json(
        { ok: false, error: "管理員密碼錯誤，請重新確認。" },
        { status: 401 }
      );
    }

    const supabaseConfigured = Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
    );

    const response = NextResponse.json({
      ok: true,
      mode: supabaseConfigured ? "supabase" : "demo",
    });

    response.cookies.set("gradingsys_admin_auth", "1", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 12,
    });

    return response;
  } catch {
    return NextResponse.json(
      { ok: false, error: "驗證請求格式錯誤。" },
      { status: 400 }
    );
  }
}
