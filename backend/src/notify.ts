import twilio from "twilio";
import { config } from "./config.js";

const client = config.twilio.sid && config.twilio.token ? twilio(config.twilio.sid, config.twilio.token) : null;

/** Manda SMS si Twilio está configurado y hay teléfono; siempre regresa el link para compartir por WhatsApp. */
export async function sendReminder(telefono: string | undefined, texto: string, link: string) {
  const body = `${texto}\n${link}`;
  const digits = (telefono ?? "").replace(/\D/g, "");
  const whatsapp = `https://wa.me/${digits}?text=${encodeURIComponent(body)}`;
  if (client && config.twilio.from && telefono) {
    try {
      await client.messages.create({ to: telefono, from: config.twilio.from, body });
      return { via: "sms" as const, whatsapp };
    } catch (e) {
      console.warn("Twilio falló:", (e as Error).message);
    }
  }
  return { via: "link" as const, whatsapp };
}
