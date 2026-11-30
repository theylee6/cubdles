import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { serverEnv } from "@/lib/env.server";
import { allow, LIMITS } from "@/lib/rate-limit";

export type GifItem = {
  id: string;
  url: string;
  width: number;
  height: number;
  title: string;
};

type GiphyImage = {
  url?: string;
  webp?: string;
  width?: string;
  height?: string;
};
type GiphyGif = {
  id: string;
  title?: string;
  images?: { fixed_width?: GiphyImage };
};

const ALLOWED =
  /^https:\/\/(media\d*|i)\.giphy\.com\/[A-Za-z0-9/._-]+\.(gif|webp)$/;

/** Clean GIPHY's image link: drop tracking query strings; only accept GIPHY's own media hosts. */
function clean(u: string | undefined): string | null {
  if (!u) return null;
  const base = u.split("?")[0];
  return ALLOWED.test(base) ? base : null;
}

/**
 * GIF search for the chat picker (signed-in members only). The GIPHY key stays on the server.
 * GET /api/gifs?q=hug  (empty q = trending). Rated PG-13 or milder.
 */
export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user)
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const key = serverEnv.GIPHY_API_KEY;
  if (!key) return NextResponse.json({ configured: false, items: [] });
  if (!(await allow(LIMITS.gifSearchUser, user.id)))
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 50);
  const params = new URLSearchParams({
    api_key: key,
    limit: "24",
    rating: "pg-13",
    bundle: "messaging_non_clips",
  });
  if (q) {
    params.set("q", q);
    params.set("lang", "en");
  }
  try {
    const res = await fetch(
      `https://api.giphy.com/v1/gifs/${q ? "search" : "trending"}?${params}`,
      {
        signal: AbortSignal.timeout(6000),
        next: { revalidate: q ? 300 : 900 },
      },
    );
    if (!res.ok) {
      console.error("giphy request failed", res.status);
      return NextResponse.json(
        { configured: true, items: [], error: "unavailable" },
        { status: 502 },
      );
    }
    const body = (await res.json()) as { data?: GiphyGif[] };
    const items: GifItem[] = (body.data ?? []).flatMap((g) => {
      const img = g.images?.fixed_width;
      const url = clean(img?.webp) ?? clean(img?.url);
      const width = Number(img?.width);
      const height = Number(img?.height);
      if (!url || !width || !height) return [];
      return [
        { id: g.id, url, width, height, title: (g.title ?? "").slice(0, 120) },
      ];
    });
    return NextResponse.json({ configured: true, items });
  } catch (e) {
    console.error("giphy unavailable", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { configured: true, items: [], error: "unavailable" },
      { status: 502 },
    );
  }
}
