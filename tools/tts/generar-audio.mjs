/**
 * Genera audionarraciones estáticas (.wav) desde las páginas HTML v4 de preview
 * usando Gemini 3.8 Flash TTS (Interactions API, v1beta).
 *
 * Los textos se leen directamente de los HTML v4 para mantener una sola fuente de verdad.
 *
 * Ejemplos de uso:
 *   npm run simular                    # Revisa textos y segmentos sin llamar a la API
 *   npm run generar:carta              # Genera solo la carta a los lectores
 *   npm run generar:sinopsis           # Genera las sinopsis de las 3 novelas
 *   npm run generar:alcazar            # Genera el primer capítulo de El Alcázar
 *   npm run generar:origenes           # Genera el primer capítulo de Los Orígenes
 *   npm run generar:victoria           # Genera el primer capítulo de La Victoria
 *   npm run generar                    # Genera todas las piezas pendientes
 *   npm run generar -- --forzar        # Regenera incluso si el archivo ya existe
 *   npm run generar -- --lite          # Usa gemini-3.8-flash-lite-tts (más rápido/económico)
 *   npm run generar -- --voz Kore      # Usa una voz específica (prebuilt o voice_...)
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  concatenarWavs,
  extraerAudioDeInteraccion,
  extraerBloquesDeContenedor,
  segmentarBloques,
} from "./lib.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PROYECTO = path.resolve(__dirname, "..", "..");
const CARPETA_AUDIO = path.join(RAIZ_PROYECTO, "assets", "audio");
const ARCHIVO_VOZ = path.join(__dirname, "voz.json");

const PIEZAS = [
  {
    id: "carta",
    titulo: "Carta a mis lectores",
    archivoHtml: "carta.html",
    salida: "carta-a-mis-lectores.wav",
    contenedor: /<article\s+class="carta"[^>]*>([\s\S]*?)<\/article>/i,
    estilo:
      "Cálida, íntima, serena y cercana, en español de México; ritmo pausado y emotivo como una autora leyendo una carta personal a sus lectores.",
    encabezadoHablado: "A mis lectores.",
  },
  {
    id: "alcazar-sinopsis",
    titulo: "Sinopsis de El Alcázar de mi vida",
    archivoHtml: "el-alcazar-de-mi-vida.html",
    salida: "el-alcazar-sinopsis.wav",
    contenedor: /<section\s+class="sinopsis-libro"[^>]*>([\s\S]*?)<\/section>/i,
    estilo:
      "Narración literaria expresiva, pausada y envolvente en español de México, con calidez y nostalgia esperanzadora.",
    encabezadoHablado: "El Alcázar de mi vida. Una historia de amor y resiliencia.",
  },
  {
    id: "origenes-sinopsis",
    titulo: "Sinopsis de Los Orígenes de mi vida",
    archivoHtml: "los-origenes-de-mi-vida.html",
    salida: "los-origenes-sinopsis.wav",
    contenedor: /<section\s+class="sinopsis-libro"[^>]*>([\s\S]*?)<\/section>/i,
    estilo:
      "Narración literaria expresiva y reflexiva en español de México, con un ligero aire de intriga emocional y esperanza.",
    encabezadoHablado: "Los Orígenes de mi vida. Una historia de amor y búsqueda.",
  },
  {
    id: "victoria-sinopsis",
    titulo: "Sinopsis de La Victoria de mi vida",
    archivoHtml: "la-victoria-de-mi-vida.html",
    salida: "la-victoria-sinopsis.wav",
    contenedor: /<section\s+class="sinopsis-libro"[^>]*>([\s\S]*?)<\/section>/i,
    estilo:
      "Narración literaria firme, luminosa e inspiradora en español de México, con entonación poética y serena determinación.",
    encabezadoHablado: "La Victoria de mi vida. Una historia de amor y plenitud.",
  },
  {
    id: "alcazar-cap1",
    titulo: "Capítulo 1 de El Alcázar de mi vida",
    archivoHtml: "el-alcazar-de-mi-vida.html",
    salida: "el-alcazar-capitulo-1.wav",
    contenedor: /<div\s+class="fragmento-texto"[^>]*>([\s\S]*?)<\/div>/i,
    estilo:
      "Audiolibro literario en español de México, voz íntima, cálida y matizada; respeta con naturalidad las pausas narrativas y los diálogos.",
    encabezadoHablado: "El Alcázar de mi vida. Capítulo uno: ¡Fuiste tú!",
  },
  {
    id: "origenes-cap1",
    titulo: "Capítulo 1 de Los Orígenes de mi vida",
    archivoHtml: "los-origenes-de-mi-vida.html",
    salida: "los-origenes-capitulo-1.wav",
    contenedor: /<div\s+class="fragmento-texto"[^>]*>([\s\S]*?)<\/div>/i,
    estilo:
      "Audiolibro literario en español de México, voz íntima, cálida y matizada; respeta con naturalidad las pausas narrativas y los diálogos.",
    encabezadoHablado: "Los Orígenes de mi vida. Capítulo uno: El castillo de arena.",
  },
  {
    id: "victoria-cap1",
    titulo: "Capítulo 1 de La Victoria de mi vida",
    archivoHtml: "la-victoria-de-mi-vida.html",
    salida: "la-victoria-capitulo-1.wav",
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

async function sintetizarSegmento(client, { modelo, voz, estilo, texto }) {
  // Gemini 3.8 TTS trata `text` estrictamente como transcripción literal:
  // las instrucciones de tono/ritmo van en `annotations` con `type: "speech_metadata"`.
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
}

async function main() {
  const dryRun = tieneBandera("--dry-run");
  const forzar = tieneBandera("--forzar");
  const usarLite = tieneBandera("--lite");
  const filtro = leerArgumento("--solo");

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

  console.log(`Modelo: ${modelo} | Voz: ${voz}${dryRun ? " | MODO SIMULACIÓN (--dry-run)" : ""}\n`);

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

    const partesWav = [];
    for (let i = 0; i < segmentos.length; i++) {
      const seg = segmentos[i];
      process.stdout.write(`  Generando segmento ${i + 1}/${segmentos.length}... `);
      const buffer = await sintetizarSegmento(client, {
        modelo,
        voz,
        estilo: pieza.estilo,
        texto: seg.texto,
      });
      partesWav.push({ buffer, pausaPosteriorMs: seg.pausaPosteriorMs });
      console.log("ok");
    }

    const { buffer: wavFinal, duracionSegundos } = concatenarWavs(partesWav);
    await fs.writeFile(rutaSalida, wavFinal);
    const tamanoMb = (wavFinal.length / (1024 * 1024)).toFixed(2);
    console.log(
      `  Guardado: assets/audio/${pieza.salida} (${formatearDuracion(duracionSegundos)}, ${tamanoMb} MB)\n`
    );
  }
}

main().catch((err) => {
  console.error("Error durante la generación:", err?.message || err);
  process.exit(1);
});
