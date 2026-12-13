import { and, eq } from "drizzle-orm";
import { getDb } from "./db";
import { availability, titles } from "./db/schema";
import { providerByKey } from "./providers";

/** Where to send the user for a title on a service: JustWatch's direct link, else the service's search. */
export async function resolveProviderUrl(titleId: number, providerKey: string): Promise<string | null> {
  const prov = providerByKey(providerKey);
  if (!prov || !Number.isInteger(titleId)) return null;
  const db = await getDb();
  const [t] = await db.select().from(titles).where(eq(titles.id, titleId)).limit(1);
  if (!t) return null;
  const [a] = await db
    .select({ url: availability.url })
    .from(availability)
    .where(and(eq(availability.titleId, titleId), eq(availability.provider, prov.key)))
    .limit(1);
  if (a?.url && /^https:\/\//.test(a.url)) return a.url;
  return prov.searchUrl(t.titleEn || t.originalTitle);
}
