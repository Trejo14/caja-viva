import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "./config.js";

export const AUDIO_DIR = join(process.cwd(), "audio-cache");
mkdirSync(AUDIO_DIR, { recursive: true });

const eleven = config.eleven.apiKey ? new ElevenLabsClient({ apiKey: config.eleven.apiKey }) : null;

/** ElevenLabs Speech-to-Text (español). */
export async function transcribe(audio: Buffer, filename: string): Promise<string> {
  if (!eleven) throw new Error("Falta ELEVENLABS_API_KEY");
  const res: any = await eleven.speechToText.convert({
    modelId: config.eleven.sttModel,
    file: new File([new Uint8Array(audio)], filename || "audio.m4a"),
    languageCode: "spa",
  });
  return String(res.text ?? res.transcripts?.[0]?.text ?? "").trim();
}

async function streamToBuffer(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * ElevenLabs Text-to-Speech. Guarda el mp3 en audio-cache y regresa { id, url }.
 * `voz`: "asistente" para respuestas, "tendero" para la voz clonada (recordatorios).
 */
export async function speak(text: string, voz: "asistente" | "tendero" = "asistente", id: string = randomUUID()) {
  if (!eleven) return null;
  const voiceId = voz === "tendero" ? config.eleven.tenderoVoice : config.eleven.assistantVoice;
  if (!voiceId) return null;
  const stream = await eleven.textToSpeech.convert(voiceId, {
    text,
    modelId: config.eleven.ttsModel,
    languageCode: "es",
    outputFormat: "mp3_44100_128",
  } as any);
  const buf = await streamToBuffer(stream as unknown as ReadableStream<Uint8Array>);
  writeFileSync(join(AUDIO_DIR, `${id}.mp3`), buf);
  return { id, url: `${config.publicUrl}/audio/${id}.mp3` };
}

/** Instant Voice Cloning a partir de una muestra del tendero. */
export async function cloneVoice(name: string, sample: Buffer, filename: string): Promise<string> {
  if (!eleven) throw new Error("Falta ELEVENLABS_API_KEY");
  const res: any = await eleven.voices.ivc.create({
    name,
    files: [new File([new Uint8Array(sample)], filename)],
    description: "Voz del tendero para recordatorios de Caja Viva",
  } as any);
  return res.voiceId;
}
