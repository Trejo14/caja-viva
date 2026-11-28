import "dotenv/config";

const env = (k: string, d = "") => process.env[k] ?? d;

export const config = {
  port: Number(env("PORT", "8080")),
  publicUrl: env("PUBLIC_URL", "http://localhost:8080").replace(/\/$/, ""),
  webUrl: env("WEB_URL", "http://localhost:3000").replace(/\/$/, ""),
  rpcUrl: env("RPC_URL", "https://api.devnet.solana.com"),
  mxnPerUsdc: Number(env("MXN_PER_USDC", "18")),
  agentSecret: env("AGENT_SECRET_KEY"),
  demoStore: env("DEMO_STORE"),
  claudeModel: env("CLAUDE_MODEL", "claude-opus-5-5"),
  eleven: {
    apiKey: env("ELEVENLABS_API_KEY"),
    tenderoVoice: env("ELEVENLABS_TENDERO_VOICE_ID"),
    assistantVoice: env("ELEVENLABS_ASSISTANT_VOICE_ID") || env("ELEVENLABS_TENDERO_VOICE_ID"),
    ttsModel: env("ELEVENLABS_TTS_MODEL", "eleven_v4"),
    sttModel: env("ELEVENLABS_STT_MODEL", "scribe_v2"),
  },
  firecrawlKey: env("FIRECRAWL_API_KEY"),
  priceSources: env("PRICE_SOURCES").split(",").map((s) => s.trim()).filter(Boolean),
  twilio: { sid: env("TWILIO_ACCOUNT_SID"), token: env("TWILIO_AUTH_TOKEN"), from: env("TWILIO_FROM") },
};
