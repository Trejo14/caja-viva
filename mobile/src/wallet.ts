/**
 * Mobile Wallet Adapter: conecta la wallet del tendero (Phantom, Solflare, Seed Vault…)
 * y firma init_store, add_customer y set_agent.
 */
import { transact, type Web3MobileWallet } from "@solana-mobile/mobile-wallet-adapter-protocol-web3js";
import { Connection, PublicKey, Transaction, type TransactionInstruction } from "@solana/web3.js";
import { Buffer } from "buffer";
import { CHAIN, RPC_URL } from "./config";

export const connection = new Connection(RPC_URL, "confirmed");

const IDENTITY = { name: "Caja Viva", uri: "https://caja-viva.vercel.app", icon: "favicon.ico" };

let authToken: string | null = null;
let owner: PublicKey | null = null;

async function authorize(wallet: Web3MobileWallet): Promise<PublicKey> {
  const res = authToken
    ? await wallet.reauthorize({ auth_token: authToken, identity: IDENTITY }).catch(() => null)
    : null;
  const auth = res ?? (await wallet.authorize({ chain: CHAIN, identity: IDENTITY }));
  authToken = auth.auth_token;
  owner = new PublicKey(Buffer.from(auth.accounts[0].address, "base64"));
  return owner;
}

export async function connectWallet(): Promise<PublicKey> {
  return transact(authorize);
}

export function currentOwner() {
  return owner;
}

/** Arma, firma con la wallet y envía una transacción con las instrucciones dadas. */
export async function signAndSend(build: (owner: PublicKey) => Promise<TransactionInstruction[]>): Promise<string> {
  const sig = await transact(async (wallet) => {
    const pk = await authorize(wallet);
    const ixs = await build(pk);
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
    const tx = new Transaction({ feePayer: pk, blockhash, lastValidBlockHeight }).add(...ixs);
    const [s] = await wallet.signAndSendTransactions({ transactions: [tx] });
    return s;
  });
  await connection.confirmTransaction(sig, "confirmed");
  return sig;
}
