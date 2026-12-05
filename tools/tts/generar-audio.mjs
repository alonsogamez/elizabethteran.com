/**
 * Genera audionarraciones estáticas (.mp3 / .wav) desde las páginas HTML v4 de preview
 * usando Gemini 3.8 Flash TTS (Interactions API, v1beta).
 *
 * Los textos se leen directamente de los HTML v4 para mantener una sola fuente de verdad.
 *
 * Ejemplos de uso:
 *   npm run simular                    # Revisa textos y segmentos sin llamar a la API
 *   npm run generar:carta              # Genera solo la carta a los lectores (.wav)
 *   npm run generar:alcazar            # Genera el primer capítulo de El Alcázar (.mp3)
 *   npm run generar:origenes           # Genera el primer capítulo de Los Orígenes (.mp3)
 *   npm run generar:victoria           # Genera el primer capítulo de La Victoria (.mp3)
 *   npm run generar:capitulos          # Genera los 3 primeros capítulos en .mp3
 *   npm run generar                    # Genera todas las piezas pendientes
 *   npm run generar -- --forzar        # Regenera incluso si el archivo ya existe
 *   npm run generar -- --lite          # Usa gemini-3.8-flash-lite-tts (más rápido/económico)
 *   npm run generar -- --voz Kore      # Usa una voz específica (prebuilt o voice_...)
 */
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  concatenarWavs,
  extraerAudioDeInteraccion,
  extraerBloquesDeContenedor,
  segmentarBloques,
} from "./lib.mjs";

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PROYECTO = path.resolve(__dirname, "..", "..");
const CARPETA_AUDIO = path.join(RAIZ_PROYECTO, "assets", "audio");
const CARPETA_CACHE = path.join(__dirname, ".cache");
const ARCHIVO_VOZ = path.join(__dirname, "voz.json");

const PIEZAS = [
  {
    id: "carta",
    titulo: "Carta a mis lectores",
    archivoHtml: "carta.html",
    salida: "carta-a-mis-lectores.wav",
    formato: "wav",
    contenedor: /<article\s+class="carta"[^>]*>([\s\S]*?)<\/article>/i,
    estilo:
      "Cálida, íntima, serena y cercana, en español de México; ritmo pausado y emotivo como una autora leyendo una carta personal a sus lectores.",
    encabezadoHablado: "A mis lectores.",
  },
  {
    id: "alcazar-cap1",
    titulo: "Capítulo 1 de El Alcázar de mi vida",
    archivoHtml: "el-alcazar-de-mi-vida.html",
    salida: "el-alcazar-capitulo-1.mp3",
    formato: "mp3",
    contenedor: /<div\s+class="fragmento-texto"[^>]*>([\s\S]*?)<\/div>/i,
    estilo:
      "Audiolibro literario en español de México, voz íntima, cálida y matizada; respeta con naturalidad las pausas narrativas y los diálogos.",
    encabezadoHablado: "El Alcázar de mi vida. Capítulo uno: ¡Fuiste tú!",
  },
  {
    id: "origenes-cap1",
    titulo: "Capítulo 1 de Los Orígenes de mi vida",
    archivoHtml: "los-origenes-de-mi-vida.html",
    salida: "los-origenes-capitulo-1.mp3",
    formato: "mp3",
    contenedor: /<div\s+class="fragmento-texto"[^>]*>([\s\S]*?)<\/div>/i,
    estilo:
      "Audiolibro literario en español de México, voz íntima, cálida y matizada; respeta con naturalidad las pausas narrativas y los diálogos.",
    encabezadoHablado: "Los Orígenes de mi vida. Capítulo uno: El castillo de arena.",
  },
  {
    id: "victoria-cap1",
    titulo: "Capítulo 1 de La Victoria de mi vida",
    archivoHtml: "la-victoria-de-mi-vida.html",
    salida: "la-victoria-capitulo-1.mp3",
    formato: "mp3",
    contenedor: /<div\s+class="fragmento-texto"[^>]*>([\s\S]*?)<\/div>/i,
    estilo:
      "Audiolibro literario en español de México, voz íntima, cálida y matizada; respeta con naturalidad las pausas narrativas y los diálogos.",
    encabezadoHablado: "La Victoria de mi vida. Capítulo uno: Incansable.",
  },
];

function leerArgumento(nombre) {
  const idx = process.argv.indexOf(nombre);
  return idx !== -1 ? process.argv[idx + 1] : null;
}

function tieneBandera(nombre) {
  return process.argv.includes(nombre);
}

function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function resolverVoz() {
  const vozCli = leerArgumento("--voz");
  if (vozCli) return vozCli;

  if (process.env.GEMINI_VOICE_ID) {
    return process.env.GEMINI_VOICE_ID.trim();
  }

  try {
    const contenido = await fs.readFile(ARCHIVO_VOZ, "utf8");
    const datos = JSON.parse(contenido);
    if (datos?.id) return datos.id;
  } catch {
    // No existe voz.json todavía; se usa voz preconstruida
  }

  return "Aoede";
}

async function resolverFfmpeg() {
  try {
    const mod = await import("ffmpeg-static");
    if (mod?.default) return mod.default;
  } catch {
    // Usa ffmpeg del PATH si ffmpeg-static no está instalado
  }
  return "ffmpeg";
}

async function convertirWavAMp3(rutaWav, rutaMp3, bitrate = "64k") {
  const ffmpegBin = await resolverFfmpeg();
  await execFileAsync(ffmpegBin, [
    "-y",
    "-i",
    rutaWav,
    "-codec:a",
    "libmp3lame",
    "-b:a",
    bitrate,
    "-ac",
    "1",
    "-ar",
    "24000",
    rutaMp3,
  ]);
}

async function existeArchivo(ruta) {
  try {
    await fs.access(ruta);
    return true;
  } catch {
    return false;
  }
}

function formatearDuracion(segundos) {
  const total = Math.round(segundos);
  const min = Math.floor(total / 60);
  const seg = String(total % 60).padStart(2, "0");
  return `${min}:${seg}`;
}

function hashSegmento({ modelo, voz, estilo, texto }) {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify([modelo, voz, estilo, texto]))
    .digest("hex")
    .slice(0, 12);
}

async function sintetizarSegmento(client, { modelo, voz, estilo, texto }) {
  // Gemini 3.8 TTS trata `text` estrictamente como transcripción literal:
  // las instrucciones de tono/ritmo van en `annotations` con `type: "speech_metadata"`.
  const pausasReintentoMs = [3000, 8000, 15000, 30000];
  let ultimoError = null;

  for (let intento = 0; intento <= pausasReintentoMs.length; intento++) {
    try {
      const interaction = await client.interactions.create({
        model: modelo,
        input: [
          {
            type: "user_input",
            content: [
              {
                type: "text",
                text: texto,
                annotations: [
                  {
                    type: "speech_metadata",
                    style: estilo,
                  },
                ],
              },
            ],
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [{ voice: voz }],
        },
      });

      const audio = extraerAudioDeInteraccion(interaction);
      return Buffer.from(audio.data, "base64");
    } catch (err) {
      ultimoError = err;
      const mensaje = String(err?.message || err);
      if (/per day|daily/i.test(mensaje)) {
        throw new Error(
          `Límite diario de la API de Gemini alcanzado (${mensaje}). Los segmentos ya generados quedaron guardados en tools/tts/.cache/ para reanudar sin repetirlos.`
        );
      }
      if (intento < pausasReintentoMs.length) {
        const esperaMs = pausasReintentoMs[intento];
        console.warn(
          `    Reintento ${intento + 1}/${pausasReintentoMs.length} tras error (${mensaje}); esperando ${esperaMs / 1000}s...`
        );
        await esperar(esperaMs);
      }
    }
  }

  throw ultimoError;
}

async function main() {
  const dryRun = tieneBandera("--dry-run");
  const forzar = tieneBandera("--forzar");
  const usarLite = tieneBandera("--lite");
  const filtro = leerArgumento("--solo");
  const bitrate = leerArgumento("--bitrate") || "64k";
  const concurrencia = Math.max(1, Number(leerArgumento("--concurrencia") || 2));

  const modelo = usarLite ? "gemini-3.8-flash-lite-tts" : "gemini-3.8-flash-tts";
  const voz = await resolverVoz();

  const idsSeleccionados = filtro
    ? new Set(filtro.split(",").map((s) => s.trim()).filter(Boolean))
    : null;

  const piezasObjetivo = idsSeleccionados
    ? PIEZAS.filter((p) => idsSeleccionados.has(p.id))
    : PIEZAS;

  if (!piezasObjetivo.length) {
    console.error(`Ninguna pieza coincide con --solo ${filtro}. Disponibles: ${PIEZAS.map((p) => p.id).join(", ")}`);
    process.exit(1);
  }

  let client = null;
  if (!dryRun) {
    if (!process.env.GEMINI_API_KEY) {
      console.error("Falta GEMINI_API_KEY. Copia tools/tts/.env.example a tools/tts/.env y agrega tu clave.");
      process.exit(1);
    }
    const { GoogleGenAI } = await import("@google/genai");
    client = new GoogleGenAI({ apiVersion: "v1beta" });
    await fs.mkdir(CARPETA_AUDIO, { recursive: true });
  }

  console.log(`Modelo: ${modelo} | Voz: ${voz}${dryRun ? " | MODO SIMULACIÓN (--dry-run)" : ` | Concurrencia: ${concurrencia}`}\n`);

  for (const pieza of piezasObjetivo) {
    const rutaHtml = path.join(RAIZ_PROYECTO, pieza.archivoHtml);
    const rutaSalida = path.join(CARPETA_AUDIO, pieza.salida);

    const html = await fs.readFile(rutaHtml, "utf8");
    const bloques = extraerBloquesDeContenedor(html, pieza.contenedor);

    if (pieza.encabezadoHablado) {
      bloques.unshift({ tipo: "parrafo", texto: `${pieza.encabezadoHablado} <short pause>` });
    }

    const segmentos = segmentarBloques(bloques, 1600);
    const totalPalabras = segmentos
      .map((s) => s.texto)
      .join(" ")
      .split(/\s+/)
      .filter(Boolean).length;
    const estimadoMin = Math.max(0.5, totalPalabras / 150);

    console.log(
      `• [${pieza.id}] ${pieza.titulo} (${pieza.archivoHtml} → assets/audio/${pieza.salida})`
    );
    console.log(
      `  ${totalPalabras} palabras | ${segmentos.length} segmento(s) | ~${estimadoMin.toFixed(1)} min estimados`
    );

    if (dryRun) {
      continue;
    }

    if (!forzar && (await existeArchivo(rutaSalida))) {
      console.log("  Omitido (ya existe; usa --forzar para regenerar).\n");
      continue;
    }

    const carpetaCachePieza = path.join(CARPETA_CACHE, pieza.id);
    await fs.mkdir(carpetaCachePieza, { recursive: true });

    const partesWav = new Array(segmentos.length);
    let siguienteIndice = 0;

    const trabajador = async () => {
      while (true) {
        const idx = siguienteIndice++;
        if (idx >= segmentos.length) break;

        const seg = segmentos[idx];
        const clave = hashSegmento({ modelo, voz, estilo: pieza.estilo, texto: seg.texto });
        const rutaCache = path.join(
          carpetaCachePieza,
          `seg-${String(idx + 1).padStart(3, "0")}-${clave}.wav`
        );

        let buffer;
        if (await existeArchivo(rutaCache)) {
          buffer = await fs.readFile(rutaCache);
          console.log(`  Segmento ${idx + 1}/${segmentos.length}: caché`);
        } else {
          buffer = await sintetizarSegmento(client, {
            modelo,
            voz,
            estilo: pieza.estilo,
            texto: seg.texto,
          });
          await fs.writeFile(rutaCache, buffer);
          console.log(`  Segmento ${idx + 1}/${segmentos.length}: ok`);
        }

        partesWav[idx] = { buffer, pausaPosteriorMs: seg.pausaPosteriorMs };
      }
    };

    const workers = Array.from({ length: Math.min(concurrencia, segmentos.length) }, () => trabajador());
    await Promise.all(workers);

    const { buffer: wavFinal, duracionSegundos } = concatenarWavs(partesWav);

    if (pieza.formato === "mp3") {
      const rutaWavTemporal = path.join(carpetaCachePieza, `${pieza.id}.wav`);
      await fs.writeFile(rutaWavTemporal, wavFinal);
      console.log(`  Comprimiendo a MP3 (${bitrate}, mono 24 kHz)...`);
      await convertirWavAMp3(rutaWavTemporal, rutaSalida, bitrate);
      const statMp3 = await fs.stat(rutaSalida);
      const tamanoMb = (statMp3.size / (1024 * 1024)).toFixed(2);
      console.log(
        `  Guardado: assets/audio/${pieza.salida} (${formatearDuracion(duracionSegundos)}, ${tamanoMb} MB)\n`
      );
    } else {
      await fs.writeFile(rutaSalida, wavFinal);
      const tamanoMb = (wavFinal.length / (1024 * 1024)).toFixed(2);
      console.log(
        `  Guardado: assets/audio/${pieza.salida} (${formatearDuracion(duracionSegundos)}, ${tamanoMb} MB)\n`
      );
    }

    await fs.rm(carpetaCachePieza, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("Error durante la generación:", err?.message || err);
  process.exit(1);
});
