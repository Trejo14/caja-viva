import { BN, baseToPesos, customerPda, formatPesos, payFiadoIx } from "@caja-viva/shared";
import {
  CORS,
  HttpError,
  MXN_PER_USDC,
  baseUrl,
  handleError,
  json,
  parseKey,
  parseUsdcAmount,
  program,
  readAccount,
  serializeForWallet,
} from "@/lib/solana";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return json({ label: "Caja Viva · Fiado", icon: `${baseUrl(req)}/icon.svg` });
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/**
 * POST /api/pay/fiado?store=&customer=&amount=&reference=  body { account }
 * `amount` es opcional: si falta se liquida todo lo que se debe.
 */
export async function POST(req: Request) {
  try {
    const q = new URL(req.url).searchParams;
    const store = parseKey(q.get("store"), "store");
    const customer = parseKey(q.get("customer"), "customer");
    const reference = q.get("reference") ? parseKey(q.get("reference"), "reference") : undefined;
    const account = await readAccount(req);
    if (!account.equals(customer)) {
      throw new HttpError(400, "Esta wallet no es la del cliente de este fiado");
    }

    const prog = program();
    const c = await prog.account.customer.fetchNullable(customerPda(store, customer));
    if (!c) throw new HttpError(404, "Cliente no encontrado en esta tienda");
    if (c.owed.isZero()) throw new HttpError(400, "No hay nada pendiente. ¡Gracias!");

    let amount = q.get("amount") ? parseUsdcAmount(q.get("amount")) : BigInt(c.owed.toString());
    if (amount > BigInt(c.owed.toString())) amount = BigInt(c.owed.toString());

    const ix = await payFiadoIx(prog, { store, payer: account, amount: new BN(amount.toString()), reference });
    const transaction = await serializeForWallet(account, [ix]);
    const pesos = baseToPesos(amount.toString(), MXN_PER_USDC);
    return json({ transaction, message: `Abono de ${formatPesos(pesos)} MXN a tu cuenta con ${c.name}` });
  } catch (e) {
    return handleError(e);
  }
}
