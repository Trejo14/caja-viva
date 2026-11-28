export const BACKEND_URL = (process.env.EXPO_PUBLIC_BACKEND_URL || "http://192.168.0.100:8080").replace(/\/$/, "");
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL || "https://caja-viva.vercel.app").replace(/\/$/, "");
export const RPC_URL = process.env.EXPO_PUBLIC_RPC_URL || "https://api.devnet.solana.com";
export const MXN_PER_USDC = Number(process.env.EXPO_PUBLIC_MXN_PER_USDC || 18);
export const USDC_MINT = process.env.EXPO_PUBLIC_USDC_MINT || "";
export const AGENT_PUBKEY = process.env.EXPO_PUBLIC_AGENT_PUBKEY || "";
export const CHAIN = "solana:devnet" as const;
