/**
 * Pregenera los audios de "pago recibido" para la app (baja latencia, sin red).
 *   npm run pregen-audio -w @caja-viva/backend
 * Escribe mobile/assets/audio/*.mp3 y mobile/src/audioClips.ts (mapa de require()).
 * La app reproduce "pago-recibido" + "<N>-pesos" y, si N no está pregenerado, usa la voz del sistema.
 */
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AUDIO_DIR, speak } from "../src/voice.js";

const OUT = join(process.cwd(), "..", "mobile", "assets", "audio");
mkdirSync(OUT, { recursive: true });

const amounts = [
  ...Array.from({ length: 100 }, (_, i) => i + 1),
  ...Array.from({ length: 38 }, (_, i) => 150 + i * 50), // 150..2000
];
const clips: Record<string, string> = {
  "pago-recibido": "Pago recibido,",
  "abono-recibido": "Abono de fiado recibido,",
  ...Object.fromEntries(amounts.map((n) => [`${n}-pesos`, n === 1 ? "un peso." : `${n} pesos.`])),
};

const entries: string[] = [];
for (const [id, text] of Object.entries(clips)) {
  const r = await speak(text, "asistente", `clip-${id}`);
  if (!r) throw new Error("Configura ELEVENLABS_API_KEY y ELEVENLABS_ASSISTANT_VOICE_ID");
  copyFileSync(join(AUDIO_DIR, `clip-${id}.mp3`), join(OUT, `${id}.mp3`));
  entries.push(`  "${id}": require("../assets/audio/${id}.mp3"),`);
  process.stdout.write(".");
}
writeFileSync(
  join(process.cwd(), "..", "mobile", "src", "audioClips.ts"),
  `// Generado por backend/scripts/pregen-audio.ts\nexport const CLIPS: Record<string, number> = {\n${entries.join("\n")}\n};\n`
);
console.log(`\n${entries.length} audios en ${OUT}`);
