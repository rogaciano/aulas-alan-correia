import { cookies, headers } from "next/headers";

import { apiBaseUrl } from "../../../../../lib/api";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const token = (await cookies()).get("auth_token")?.value ?? null;
  if (!token) {
    return new Response("Não autenticado", { status: 401 });
  }

  const reqHeaders = await headers();
  const range = reqHeaders.get("range");

  const upstream = await fetch(`${apiBaseUrl()}/videos/${encodeURIComponent(id)}/stream`, {
    headers: {
      Authorization: `Bearer ${token}`,
      ...(range ? { Range: range } : {}),
    },
  });

  const nextHeaders = new Headers();
  const passthrough = [
    "content-type",
    "content-length",
    "accept-ranges",
    "content-range",
    "content-disposition",
    "cache-control",
    "etag",
    "last-modified",
  ];
  for (const key of passthrough) {
    const v = upstream.headers.get(key);
    if (v) nextHeaders.set(key, v);
  }

  return new Response(upstream.body, { status: upstream.status, headers: nextHeaders });
}
