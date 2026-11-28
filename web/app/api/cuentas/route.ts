import { baseToPesos } from "@caja-viva/shared";
import { MXN_PER_USDC, handleError, json, parseKey, program } from "@/lib/solana";

export const dynamic = "force-dynamic";

/** GET /api/cuentas?wallet=  → cuentas de fiado de esa wallet en todas las tiendas (Customer.wallet en offset 40). */
export async function GET(req: Request) {
  try {
    const wallet = parseKey(new URL(req.url).searchParams.get("wallet"), "wallet");
    const rows = await program().account.customer.all([{ memcmp: { offset: 40, bytes: wallet.toBase58() } }]);
    const cuentas = rows.map(({ account: c }) => ({
      store: c.store.toBase58(),
      name: c.name,
      owedPesos: baseToPesos(c.owed, MXN_PER_USDC),
      limitPesos: baseToPesos(c.limit, MXN_PER_USDC),
      dueTs: c.dueTs.toNumber(),
    }));
    cuentas.sort((a, b) => b.owedPesos - a.owedPesos);
    return json({ cuentas });
  } catch (e) {
    return handleError(e);
  }
}
