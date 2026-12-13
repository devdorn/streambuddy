import { NextResponse } from "next/server";
import { resolveProviderUrl } from "@/lib/links";

export const dynamic = "force-dynamic";

/** Opens a title on a streaming service: direct link if known, otherwise the service's search. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; provider: string }> }) {
  const { id, provider } = await params;
  const url = await resolveProviderUrl(Number(id), provider);
  if (!url) return new NextResponse("Unknown title or service", { status: 404 });
  return NextResponse.redirect(url, 302);
}
