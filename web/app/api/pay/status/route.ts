import { findReference, FindReferenceError } from "@solana/pay";
import { connection, handleError, json, parseKey } from "@/lib/solana";

export const dynamic = "force-dynamic";

/** GET /api/pay/status?reference=  → { paid, signature? } */
export async function GET(req: Request) {
  try {
    const reference = parseKey(new URL(req.url).searchParams.get("reference"), "reference");
    try {
      const sig = await findReference(connection(), reference, { finality: "confirmed" });
      if (sig.err) return json({ paid: false, failed: true, signature: sig.signature });
      return json({ paid: true, signature: sig.signature });
    } catch (e) {
      if (e instanceof FindReferenceError) return json({ paid: false });
      throw e;
    }
  } catch (e) {
    return handleError(e);
  }
}
