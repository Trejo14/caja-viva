import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import * as Speech from "expo-speech";
import { CLIPS } from "./audioClips";

let current: AudioPlayer | null = null;

function playOnce(source: string | number): Promise<void> {
  return new Promise((resolve) => {
    current?.remove();
    const p = createAudioPlayer(source as any);
    current = p;
    const sub = p.addListener("playbackStatusUpdate", (s) => {
      if (s.didJustFinish) {
        sub.remove();
        resolve();
      }
    });
    setTimeout(resolve, 15000); // por si acaso
    p.play();
  });
}

export async function modoReproduccion() {
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
}

export async function reproducirUrl(url: string) {
  await modoReproduccion();
  await playOnce(url);
}

export function hablar(texto: string) {
  Speech.speak(texto, { language: "es-MX" });
}

/** "Pago recibido, 45 pesos" con audios pregenerados (sin red); si no hay clip, voz del sistema. */
export async function anunciarPago(pesos: number, tipo: "venta" | "abono" = "venta") {
  const intro = tipo === "venta" ? "pago-recibido" : "abono-recibido";
  const n = Math.round(pesos);
  const clip = CLIPS[`${n}-pesos`];
  await modoReproduccion();
  if (CLIPS[intro] && clip && Math.abs(pesos - n) < 0.01) {
    await playOnce(CLIPS[intro]);
    await playOnce(clip);
  } else {
    hablar(`${tipo === "venta" ? "Pago recibido" : "Abono de fiado recibido"}, ${pesos} pesos`);
  }
}
