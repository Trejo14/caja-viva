/**
 * Clona la voz del tendero con ElevenLabs Instant Voice Cloning.
 *   npm run clone-voice -w @caja-viva/backend -- ./muestra-tendero.mp3 "Don Chuy"
 * Imprime el voice_id para ELEVENLABS_TENDERO_VOICE_ID.
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { cloneVoice } from "../src/voice.js";

const [file, name = "Tendero Caja Viva"] = process.argv.slice(2);
if (!file) {
  console.error("Uso: npm run clone-voice -- <muestra.mp3> [nombre]");
  process.exit(1);
}
const id = await cloneVoice(name, readFileSync(file), basename(file));
console.log(`\nELEVENLABS_TENDERO_VOICE_ID=${id}\n`);
