/**
 * Prepara devnet para la demo de Caja Viva.
 *
 *   ANCHOR_PROVIDER_URL=https://api.devnet.solana.com ANCHOR_WALLET=~/.config/solana/id.json \
 *     npx ts-node scripts/demo-setup.ts
 *
 * - Crea un mint "USDC de prueba" (6 decimales) cuya autoridad es tu wallet de deploy.
 * - Crea/reutiliza llaves en program/.demo/: tendero, cliente, rosa, tendero2, agente.
 * - Les manda SOL desde tu wallet y les acuña USDC de prueba.
 * - Crea la tienda del tendero (con agente) y una segunda tienda, y da de alta a doña Rosa en ambas.
 * - Opcional: TENDERO_PUBKEY=<tu wallet del celular> para fondearla también.
 * Escribe todo en program/.demo/demo.json e imprime las variables de entorno para web/backend/mobile.
 */
import * as anchor from "@anchor-lang/core";
import { BN, Program } from "@anchor-lang/core";
import {
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import * as fs from "fs";
import * as path from "path";
import { CajaViva } from "../target/types/caja_viva";

const DIR = path.join(__dirname, "..", ".demo");
const USDC = (n: number) => new BN(Math.round(n * 1_000_000));
const MXN_PER_USDC = Number(process.env.MXN_PER_USDC ?? 18);
const pesos = (mxn: number) => USDC(mxn / MXN_PER_USDC);

function loadOrCreate(name: string): Keypair {
  const f = path.join(DIR, `${name}.json`);
  if (fs.existsSync(f)) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(f, "utf8"))));
  const kp = Keypair.generate();
  fs.writeFileSync(f, JSON.stringify(Array.from(kp.secretKey)));
  return kp;
}

async function main() {
  fs.mkdirSync(DIR, { recursive: true });
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.cajaViva as Program<CajaViva>;
  const conn = provider.connection;
  const admin = (provider.wallet as anchor.Wallet).payer;

  const tendero = loadOrCreate("tendero");
  const cliente = loadOrCreate("cliente");
  const rosa = loadOrCreate("rosa");
  const tendero2 = loadOrCreate("tendero2");
  const agente = loadOrCreate("agente");
  const extra = process.env.TENDERO_PUBKEY ? new PublicKey(process.env.TENDERO_PUBKEY) : null;

  console.log("Admin:", admin.publicKey.toBase58(), (await conn.getBalance(admin.publicKey)) / LAMPORTS_PER_SOL, "SOL");

  // 1) SOL para comisiones
  const targets = [tendero.publicKey, cliente.publicKey, rosa.publicKey, tendero2.publicKey, agente.publicKey];
  if (extra) targets.push(extra);
  const tx = new Transaction();
  for (const pk of targets) {
    const bal = await conn.getBalance(pk);
    if (bal < 0.05 * LAMPORTS_PER_SOL) {
      tx.add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: pk, lamports: 0.1 * LAMPORTS_PER_SOL }));
    }
  }
  if (tx.instructions.length) await sendAndConfirmTransaction(conn, tx, [admin]);
  console.log("SOL enviado a", tx.instructions.length, "wallets");

  // 2) Mint de USDC de prueba
  const mintFile = path.join(DIR, "mint.json");
  let mint: PublicKey;
  if (fs.existsSync(mintFile)) {
    mint = new PublicKey(JSON.parse(fs.readFileSync(mintFile, "utf8")).mint);
  } else {
    mint = await createMint(conn, admin, admin.publicKey, null, 6);
    fs.writeFileSync(mintFile, JSON.stringify({ mint: mint.toBase58() }));
  }
  console.log("Mint USDC de prueba:", mint.toBase58());

  for (const pk of [cliente.publicKey, rosa.publicKey, ...(extra ? [extra] : [])]) {
    const ata = await getOrCreateAssociatedTokenAccount(conn, admin, mint, pk);
    await mintTo(conn, admin, mint, ata.address, admin, USDC(1000).toNumber());
  }
  // ATA de los tenderos (para que reciban sin crear cuenta)
  for (const pk of [tendero.publicKey, tendero2.publicKey]) {
    await getOrCreateAssociatedTokenAccount(conn, admin, mint, pk);
  }
  console.log("USDC acuñado a cliente y doña Rosa");

  // 3) Tiendas
  const storePda = (o: PublicKey) =>
    PublicKey.findProgramAddressSync([Buffer.from("store"), o.toBuffer()], program.programId)[0];
  const customerPda = (s: PublicKey, w: PublicKey) =>
    PublicKey.findProgramAddressSync([Buffer.from("customer"), s.toBuffer(), w.toBuffer()], program.programId)[0];

  const exists = async (pk: PublicKey) => (await conn.getAccountInfo(pk)) !== null;

  for (const o of [tendero, tendero2]) {
    const store = storePda(o.publicKey);
    if (!(await exists(store))) {
      await program.methods
        .initStore(pesos(1000))
        .accountsPartial({ owner: o.publicKey, store, mint })
        .signers([o])
        .rpc();
    }
  }
  const store1 = storePda(tendero.publicKey);
  const store2 = storePda(tendero2.publicKey);
  await program.methods
    .setAgent(agente.publicKey, pesos(1000))
    .accountsPartial({ owner: tendero.publicKey, store: store1 })
    .signers([tendero])
    .rpc();

  // 4) Clientes de fiado
  const altas: [Keypair, PublicKey, string, number][] = [
    [tendero, store1, "Doña Rosa", 500],
    [tendero, store1, "Don Beto", 300],
    [tendero2, store2, "Rosa", 800],
  ];
  for (const [o, store, name, limitMxn] of altas) {
    const wallet = name === "Don Beto" ? cliente.publicKey : rosa.publicKey;
    if (!(await exists(customerPda(store, wallet)))) {
      await program.methods
        .addCustomer(name, pesos(limitMxn))
        .accountsPartial({ owner: o.publicKey, store, customerWallet: wallet })
        .signers([o])
        .rpc();
    }
  }
  // Un fiado ya vencido de don Beto, para que el cron sugiera recordatorio.
  const beto = await program.account.customer.fetch(customerPda(store1, cliente.publicKey));
  if (beto.owed.isZero()) {
    await program.methods
      .addFiado(pesos(120), 0)
      .accountsPartial({ authority: tendero.publicKey, store: store1, customer: customerPda(store1, cliente.publicKey) })
      .signers([tendero])
      .rpc();
  }

  const out = {
    cluster: "devnet",
    programId: program.programId.toBase58(),
    mint: mint.toBase58(),
    mxnPerUsdc: MXN_PER_USDC,
    tendero: tendero.publicKey.toBase58(),
    tendero2: tendero2.publicKey.toBase58(),
    agente: agente.publicKey.toBase58(),
    cliente: cliente.publicKey.toBase58(),
    rosa: rosa.publicKey.toBase58(),
    store: store1.toBase58(),
    store2: store2.toBase58(),
  };
  fs.writeFileSync(path.join(DIR, "demo.json"), JSON.stringify(out, null, 2));
  console.log("\n=== demo.json ===\n" + JSON.stringify(out, null, 2));
  console.log(`
=== Variables de entorno ===
NEXT_PUBLIC_PROGRAM_ID=${out.programId}
NEXT_PUBLIC_USDC_MINT=${out.mint}
USDC_MINT=${out.mint}
DEMO_STORE=${out.store}
AGENT_SECRET_KEY=${JSON.stringify(Array.from(agente.secretKey))}

Importa la llave del tendero (program/.demo/tendero.json) en Phantom/Solflare del celular
para firmar con Mobile Wallet Adapter, o corre con TENDERO_PUBKEY=<tu wallet>.
`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
