/**
 * Crea una voz literaria personalizada con Voice Design (Gemini 3.8 Flash TTS)
 * y guarda su ID en `voz.json` junto con un audio de muestra en `muestra-voz.wav`.
 *
 * Uso:
 *   npm run crear-voz
 *   node --env-file-if-exists=.env crear-voz.mjs --descripcion "Tu descripción..."
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ARCHIVO_VOZ = path.join(__dirname, "voz.json");
const ARCHIVO_MUESTRA = path.join(__dirname, "muestra-voz.wav");

const DESCRIPCION_DEFAULT =
  "A warm, serene Mexican Spanish female audiobook narrator in her late 40s " +
  "with a gentle, articulate timbre, natural warmth, and an unhurried, intimate storytelling pace.";

function leerArgumento(nombre) {
  const idx = process.argv.indexOf(nombre);
  return idx !== -1 ? process.argv[idx + 1] : null;
}

async function main() {
  if (!process.env.GEMINI_API_KEY) {
    console.error("Falta GEMINI_API_KEY. Copia .env.example a .env y agrega tu clave de Google AI Studio.");
    process.exit(1);
  }

  const descripcion = leerArgumento("--descripcion") || DESCRIPCION_DEFAULT;
  const nombre = leerArgumento("--nombre") || "Narradora literaria Elizabeth Terán";

  // Voice Design y Gemini 3.8 TTS requieren apiVersion: "v1beta"
  const client = new GoogleGenAI({ apiVersion: "v1beta" });

  console.log("Creando voz personalizada con Gemini 3.8 Flash TTS (Voice Design)...");
  const vozCreada = await client.voices.create({
    store: true,
    voice: {
      model: "gemini-3.8-flash-tts",
      type: "prompted",
      display_name: nombre,
      gender: "female",
      language_code: "es-MX",
      prompted: {
        input: descripcion,
      },
    },
  });

  const registro = {
    id: vozCreada.id,
    display_name: nombre,
    model: "gemini-3.8-flash-tts",
    language_code: "es-MX",
    description: descripcion,
    created_at: new Date().toISOString(),
  };

  await fs.writeFile(ARCHIVO_VOZ, JSON.stringify(registro, null, 2) + "\n", "utf8");
  console.log(`Voz creada con éxito: ${vozCreada.id}`);
  console.log(`Guardada en: ${ARCHIVO_VOZ}`);

  if (vozCreada.sample_audio?.data) {
    const bytes = Buffer.from(vozCreada.sample_audio.data, "base64");
    await fs.writeFile(ARCHIVO_MUESTRA, bytes);
    console.log(`Muestra de audio guardada en: ${ARCHIVO_MUESTRA}`);
    console.log("Escucha muestra-voz.wav para validar el tono antes de generar las narraciones.");
  }
}

main().catch((err) => {
  console.error("Error al crear la voz:", err?.message || err);
  process.exit(1);
});
