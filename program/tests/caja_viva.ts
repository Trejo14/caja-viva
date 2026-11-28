import * as anchor from "@anchor-lang/core";
import { Program, BN } from "@anchor-lang/core";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";
import {
  createMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  getAccount,
} from "@solana/spl-token";
import { assert } from "chai";
import { CajaViva } from "../target/types/caja_viva";

const USDC = (n: number) => new BN(Math.round(n * 1_000_000));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("caja_viva", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.cajaViva as Program<CajaViva>;
  const conn = provider.connection;
  const payerWallet = (provider.wallet as anchor.Wallet).payer;

  let mint: PublicKey;
  const owner = Keypair.generate();
  const owner2 = Keypair.generate();
  const agent = Keypair.generate();
  const buyer = Keypair.generate();
  const rosa = Keypair.generate();
  const pepe = Keypair.generate();

  const storePda = (o: PublicKey) =>
    PublicKey.findProgramAddressSync([Buffer.from("store"), o.toBuffer()], program.programId)[0];
  const customerPda = (s: PublicKey, w: PublicKey) =>
    PublicKey.findProgramAddressSync(
      [Buffer.from("customer"), s.toBuffer(), w.toBuffer()],
      program.programId
    )[0];
  const repPda = (w: PublicKey) =>
    PublicKey.findProgramAddressSync([Buffer.from("rep"), w.toBuffer()], program.programId)[0];

  async function airdrop(pk: PublicKey) {
    const sig = await conn.requestAirdrop(pk, 2 * LAMPORTS_PER_SOL);
    await conn.confirmTransaction(sig, "confirmed");
  }

  async function fund(kp: Keypair, usdc: number) {
    const ata = await getOrCreateAssociatedTokenAccount(conn, payerWallet, mint, kp.publicKey);
    await mintTo(conn, payerWallet, mint, ata.address, payerWallet, USDC(usdc).toNumber());
    return ata.address;
  }

  async function expectError(p: Promise<unknown>, code: string) {
    try {
      await p;
    } catch (e: any) {
      const got = e?.error?.errorCode?.code ?? e?.message ?? String(e);
      assert.include(String(got), code);
      return;
    }
    assert.fail(`se esperaba el error ${code}`);
  }

  const payFiado = (store: PublicKey, kp: Keypair, amount: BN) =>
    program.methods
      .payFiado(amount)
      .accountsPartial({
        payer: kp.publicKey,
        store,
        customer: customerPda(store, kp.publicKey),
        reputation: repPda(kp.publicKey),
        mint,
        storeOwner: (store.equals(storePda(owner.publicKey)) ? owner : owner2).publicKey,
      })
      .signers([kp])
      .rpc();

  before(async () => {
    await Promise.all([owner, owner2, agent, buyer, rosa, pepe].map((k) => airdrop(k.publicKey)));
    mint = await createMint(conn, payerWallet, payerWallet.publicKey, null, 6);
    await fund(buyer, 1000);
    await fund(rosa, 1000);
    await fund(pepe, 1000);

    for (const o of [owner, owner2]) {
      await program.methods
        .initStore(USDC(100))
        .accountsPartial({ owner: o.publicKey, store: storePda(o.publicKey), mint })
        .signers([o])
        .rpc();
    }
    await program.methods
      .setAgent(agent.publicKey, USDC(100))
      .accountsPartial({ owner: owner.publicKey, store: storePda(owner.publicKey) })
      .signers([owner])
      .rpc();
  });

  it("la venta suma a las ventas del día", async () => {
    const store = storePda(owner.publicKey);
    const reference = Keypair.generate().publicKey;
    await program.methods
      .paySale(USDC(2.5))
      .accountsPartial({ payer: buyer.publicKey, store, mint, storeOwner: owner.publicKey })
      .remainingAccounts([{ pubkey: reference, isSigner: false, isWritable: false }])
      .signers([buyer])
      .rpc();
    await program.methods
      .paySale(USDC(1))
      .accountsPartial({ payer: buyer.publicKey, store, mint, storeOwner: owner.publicKey })
      .signers([buyer])
      .rpc();

    const s = await program.account.store.fetch(store);
    assert.equal(s.salesToday.toString(), USDC(3.5).toString());
    assert.equal(s.totalSales.toString(), USDC(3.5).toString());

    // la transacción se puede encontrar por la reference de Solana Pay
    const sigs = await conn.getSignaturesForAddress(reference, {}, "confirmed");
    assert.equal(sigs.length, 1);
  });

  it("agrega clientes y fiado sobre el límite falla", async () => {
    const store = storePda(owner.publicKey);
    for (const [kp, name] of [
      [rosa, "Doña Rosa"],
      [pepe, "Don Pepe"],
    ] as const) {
      await program.methods
        .addCustomer(name, USDC(50))
        .accountsPartial({ owner: owner.publicKey, store, customerWallet: kp.publicKey })
        .signers([owner])
        .rpc();
    }
    await program.methods
      .addFiado(USDC(40), 7)
      .accountsPartial({ authority: owner.publicKey, store, customer: customerPda(store, rosa.publicKey) })
      .signers([owner])
      .rpc();
    await expectError(
      program.methods
        .addFiado(USDC(20), 7)
        .accountsPartial({ authority: owner.publicKey, store, customer: customerPda(store, rosa.publicKey) })
        .signers([owner])
        .rpc(),
      "OverLimit"
    );
    const c = await program.account.customer.fetch(customerPda(store, rosa.publicKey));
    assert.equal(c.owed.toString(), USDC(40).toString());
    assert.equal(c.name, "Doña Rosa");
  });

  it("un desconocido no puede apuntar fiado", async () => {
    const store = storePda(owner.publicKey);
    await expectError(
      program.methods
        .addFiado(USDC(1), 7)
        .accountsPartial({ authority: buyer.publicKey, store, customer: customerPda(store, pepe.publicKey) })
        .signers([buyer])
        .rpc(),
      "Unauthorized"
    );
  });

  it("el agente sobre su tope diario falla", async () => {
    // El agente apunta 30 (tope 100), luego el dueño baja el tope a 35: otros 10 del agente fallan.
    // A Pepe se le apunta con due_days = 0 para usarlo en la prueba de pago tarde.
    const store = storePda(owner.publicKey);
    await program.methods
      .addFiado(USDC(30), 0)
      .accountsPartial({ authority: agent.publicKey, store, customer: customerPda(store, pepe.publicKey) })
      .signers([agent])
      .rpc();
    await program.methods
      .setAgent(agent.publicKey, USDC(35))
      .accountsPartial({ owner: owner.publicKey, store })
      .signers([owner])
      .rpc();
    await expectError(
      program.methods
        .addFiado(USDC(10), 7)
        .accountsPartial({ authority: agent.publicKey, store, customer: customerPda(store, rosa.publicKey) })
        .signers([agent])
        .rpc(),
      "OverAgentCap"
    );
    // el dueño no tiene tope de agente
    await program.methods
      .addFiado(USDC(10), 7)
      .accountsPartial({ authority: owner.publicKey, store, customer: customerPda(store, rosa.publicKey) })
      .signers([owner])
      .rpc();
    const s = await program.account.store.fetch(store);
    assert.equal(s.agentFiadoToday.toString(), USDC(30).toString());
    assert.equal(s.fiadoOutstanding.toString(), USDC(80).toString());
  });

  it("pagar a tiempo sube on_time", async () => {
    const store = storePda(owner.publicKey);
    const ownerAta = await getOrCreateAssociatedTokenAccount(conn, payerWallet, mint, owner.publicKey);
    const before = (await getAccount(conn, ownerAta.address)).amount;

    await payFiado(store, rosa, USDC(20)); // abono parcial: no cuenta aún
    let rep = await program.account.reputation.fetch(repPda(rosa.publicKey));
    assert.equal(rep.onTime, 0);

    await payFiado(store, rosa, USDC(30)); // liquida
    rep = await program.account.reputation.fetch(repPda(rosa.publicKey));
    assert.equal(rep.onTime, 1);
    assert.equal(rep.late, 0);
    assert.equal(rep.totalRepaid.toString(), USDC(50).toString());

    const after = (await getAccount(conn, ownerAta.address)).amount;
    assert.equal((after - before).toString(), USDC(50).toString());
    const c = await program.account.customer.fetch(customerPda(store, rosa.publicKey));
    assert.equal(c.owed.toNumber(), 0);
  });

  it("pagar tarde sube late", async () => {
    // A Pepe se le apuntó con due_days = 0 → vence de inmediato.
    const store = storePda(owner.publicKey);
    await sleep(2500);
    await expectError(payFiado(store, pepe, USDC(31)), "Overpay");
    await payFiado(store, pepe, USDC(30));
    const rep = await program.account.reputation.fetch(repPda(pepe.publicKey));
    assert.equal(rep.late, 1);
    assert.equal(rep.onTime, 0);
  });

  it("la reputación se comparte entre dos tiendas", async () => {
    const store2 = storePda(owner2.publicKey);
    await program.methods
      .addCustomer("Rosa", USDC(100))
      .accountsPartial({ owner: owner2.publicKey, store: store2, customerWallet: rosa.publicKey })
      .signers([owner2])
      .rpc();
    await program.methods
      .addFiado(USDC(15), 3)
      .accountsPartial({ authority: owner2.publicKey, store: store2, customer: customerPda(store2, rosa.publicKey) })
      .signers([owner2])
      .rpc();
    await payFiado(store2, rosa, USDC(15));

    const rep = await program.account.reputation.fetch(repPda(rosa.publicKey));
    assert.equal(rep.stores, 2);
    assert.equal(rep.onTime, 2);
    assert.equal(rep.totalRepaid.toString(), USDC(65).toString());
  });
});
