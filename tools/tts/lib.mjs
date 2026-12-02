/**
 * Utilidades para extraer texto limpio de las páginas HTML v4
 * y concatenar buffers WAV (RIFF PCM) sin depender de ffmpeg.
 */

export function decodificarEntidadesHtml(texto) {
  return texto
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&hellip;/gi, "…")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(parseInt(num, 10)));
}

export function limpiarTextoHtml(fragmentoHtml) {
  const sinEtiquetas = fragmentoHtml
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "");
  return decodificarEntidadesHtml(sinEtiquetas).replace(/\s+/g, " ").trim();
}

/**
 * Extrae bloques secuenciales ({ tipo: "parrafo" | "pausa", texto?: string })
 * dentro de un contenedor HTML dado.
 */
export function extraerBloquesDeContenedor(html, regexContenedor, opciones = {}) {
  const coincidencia = html.match(regexContenedor);
  if (!coincidencia) {
    throw new Error(`No se encontró el contenedor esperado (${regexContenedor}).`);
  }

  const interior = coincidencia[1];
  const bloques = [];
  const tokenRegex = /<p\b([^>]*)>([\s\S]*?)<\/p>|<hr\s*\/?>/gi;
  let match;

  while ((match = tokenRegex.exec(interior)) !== null) {
    if (match[0].toLowerCase().startsWith("<hr")) {
      bloques.push({ tipo: "pausa", ms: 900 });
      continue;
    }

    const attrs = match[1] || "";
    if (opciones.ignorarClases?.some((cls) => new RegExp(`\\b${cls}\\b`).test(attrs))) {
      continue;
    }

    const texto = limpiarTextoHtml(match[2]);
    if (texto) {
      bloques.push({ tipo: "parrafo", texto });
    }
  }

  return bloques;
}

/**
 * Agrupa párrafos en segmentos de tamaño seguro para Gemini 3.8 TTS,
 * preservando las pausas de escena (<hr>).
 */
export function segmentarBloques(bloques, maxCaracteres = 1600) {
  const segmentos = [];
  let actual = [];
  let longitud = 0;

  const cerrarSegmento = (pausaPosteriorMs = 420) => {
    if (!actual.length) return;
    segmentos.push({
      texto: actual.join("\n\n"),
      pausaPosteriorMs,
    });
    actual = [];
    longitud = 0;
  };

  for (const bloque of bloques) {
    if (bloque.tipo === "pausa") {
      cerrarSegmento(bloque.ms ?? 900);
      continue;
    }

    const texto = bloque.texto;
    if (actual.length && longitud + texto.length + 2 > maxCaracteres) {
      cerrarSegmento(420);
    }

    actual.push(texto);
    longitud += texto.length + 2;
  }

  cerrarSegmento(0);
  return segmentos;
}

/**
 * Parsea un buffer RIFF WAVE (como el devuelto por gemini-3.8-flash-tts en unary)
 * y extrae sus parámetros PCM y el payload de audio.
 */
export function parsearWav(buffer) {
  if (buffer.length < 44) {
    throw new Error("El buffer WAV es demasiado corto.");
  }
  const riff = buffer.toString("ascii", 0, 4);
  const wave = buffer.toString("ascii", 8, 12);
  if (riff !== "RIFF" || wave !== "WAVE") {
    throw new Error(`Formato no soportado: se esperaba RIFF/WAVE y se recibió ${riff}/${wave}.`);
  }

  let formato = null;
  let datosPcm = null;
  let offset = 12;

  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const inicioDatos = offset + 8;
    const finDatos = Math.min(buffer.length, inicioDatos + size);

    if (id === "fmt " && size >= 16) {
      formato = {
        audioFormat: buffer.readUInt16LE(inicioDatos),
        numChannels: buffer.readUInt16LE(inicioDatos + 2),
        sampleRate: buffer.readUInt32LE(inicioDatos + 4),
        bitsPerSample: buffer.readUInt16LE(inicioDatos + 14),
      };
    } else if (id === "data") {
      datosPcm = buffer.subarray(inicioDatos, finDatos);
    }

    offset = inicioDatos + size + (size % 2);
  }

  if (!formato || !datosPcm) {
    throw new Error("El archivo WAV no contiene subchunks 'fmt ' y 'data' válidos.");
  }

  return { formato, datosPcm };
}

/**
 * Une varios fragmentos WAV en un único archivo WAV estándar,
 * insertando silencios limpios entre segmentos.
 */
export function concatenarWavs(partes) {
  if (!partes.length) {
    throw new Error("No hay fragmentos WAV para concatenar.");
  }

  const primero = parsearWav(partes[0].buffer);
  const { audioFormat, numChannels, sampleRate, bitsPerSample } = primero.formato;
  const bytesPorMuestra = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPorMuestra;
  const byteRate = sampleRate * blockAlign;

  const trozosPcm = [];

  for (let i = 0; i < partes.length; i++) {
    const { formato, datosPcm } = i === 0 ? primero : parsearWav(partes[i].buffer);
    if (
      formato.sampleRate !== sampleRate ||
      formato.numChannels !== numChannels ||
      formato.bitsPerSample !== bitsPerSample
    ) {
      throw new Error(
        `Incompatibilidad de formato WAV en el segmento ${i + 1}: ` +
          `esperado ${sampleRate}Hz/${numChannels}ch/${bitsPerSample}bit, ` +
          `recibido ${formato.sampleRate}Hz/${formato.numChannels}ch/${formato.bitsPerSample}bit.`
      );
    }

    trozosPcm.push(datosPcm);

    const pausaMs = partes[i].pausaPosteriorMs ?? 0;
    if (pausaMs > 0 && i < partes.length - 1) {
      const muestrasSilencio = Math.round((sampleRate * pausaMs) / 1000);
      trozosPcm.push(Buffer.alloc(muestrasSilencio * blockAlign));
    }
  }

  const pcmFinal = Buffer.concat(trozosPcm);
  const cabecera = Buffer.alloc(44);

  cabecera.write("RIFF", 0, "ascii");
  cabecera.writeUInt32LE(36 + pcmFinal.length, 4);
  cabecera.write("WAVE", 8, "ascii");
  cabecera.write("fmt ", 12, "ascii");
  cabecera.writeUInt32LE(16, 16);
  cabecera.writeUInt16LE(audioFormat, 20);
  cabecera.writeUInt16LE(numChannels, 22);
  cabecera.writeUInt32LE(sampleRate, 24);
  cabecera.writeUInt32LE(byteRate, 28);
  cabecera.writeUInt16LE(blockAlign, 32);
  cabecera.writeUInt16LE(bitsPerSample, 34);
  cabecera.write("data", 36, "ascii");
  cabecera.writeUInt32LE(pcmFinal.length, 40);

  return {
    buffer: Buffer.concat([cabecera, pcmFinal]),
    duracionSegundos: pcmFinal.length / byteRate,
    formato: primero.formato,
  };
}

/**
 * Extrae el audio base64 de una respuesta de client.interactions.create().
 */
export function extraerAudioDeInteraccion(interaction) {
  if (interaction?.output_audio?.data) {
    return {
      data: interaction.output_audio.data,
      mimeType: interaction.output_audio.mime_type || "audio/wav",
    };
  }

  const pasos = interaction?.steps || [];
  for (let i = pasos.length - 1; i >= 0; i--) {
    const paso = pasos[i];
    const contenidos = paso?.content || [];
    for (let j = contenidos.length - 1; j >= 0; j--) {
      const item = contenidos[j];
      if (item?.data && (item.type === "audio" || item.mime_type?.startsWith("audio/"))) {
        return {
          data: item.data,
          mimeType: item.mime_type || "audio/wav",
        };
      }
    }
  }

  throw new Error("La respuesta de Gemini no incluyó datos de audio.");
}
