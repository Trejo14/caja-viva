import { BN, baseToPesos, formatPesos, paySaleIx } from "@caja-viva/shared";
import {
  CORS,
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

/** Solana Pay Transaction Request: etiqueta e ícono para la wallet. */
export async function GET(req: Request) {
  return json({ label: "Caja Viva", icon: `${baseUrl(req)}/icon.svg` });
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/** POST /api/pay/sale?store=&amount=&reference=  body { account } */
export async function POST(req: Request) {
  try {
    const q = new URL(req.url).searchParams;
    const store = parseKey(q.get("store"), "store");
    const reference = q.get("reference") ? parseKey(q.get("reference"), "reference") : undefined;
    const amount = parseUsdcAmount(q.get("amount"));
    const account = await readAccount(req);

    const ix = await paySaleIx(program(), {
      store,
      payer: account,
      amount: new BN(amount.toString()),
      reference,
    });
    const transaction = await serializeForWallet(account, [ix]);
    const pesos = baseToPesos(amount.toString(), MXN_PER_USDC);
    return json({ transaction, message: `Caja Viva · ${formatPesos(pesos)} MXN. ¡Gracias por su compra!` });
  } catch (e) {
    return handleError(e);
  }
}
