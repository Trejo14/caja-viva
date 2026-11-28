// Copia el IDL y los tipos generados por `anchor build` a /shared/src/idl.
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const target = join(here, "..", "..", "program", "target");
const out = join(here, "..", "src", "idl");
copyFileSync(join(target, "idl", "caja_viva.json"), join(out, "caja_viva.json"));
copyFileSync(join(target, "types", "caja_viva.ts"), join(out, "caja_viva.ts"));
const idl = JSON.parse(readFileSync(join(out, "caja_viva.json"), "utf8"));
writeFileSync(join(out, "address.ts"), `export const PROGRAM_ADDRESS = "${idl.address}";\n`);
console.log("IDL sincronizado, programa", idl.address);
