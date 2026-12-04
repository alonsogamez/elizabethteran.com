# Generador de audionarraciones (`gemini-3.8-flash-tts`)

Herramienta local para generar archivos estáticos de audio en `assets/audio/` para la versión **`preview` (v4)** de `elizabethteran.com`, sin necesidad de backend en Hostinger.

## 1. Instalación (una sola vez)

```powershell
cd tools\tts
npm install
copy .env.example .env
```

Edita `tools/tts/.env` y pega tu clave `GEMINI_API_KEY` de [Google AI Studio](https://aistudio.google.com/apikey).

## 2. (Opcional) Diseñar la voz literaria

Puedes generar una voz personalizada en español de México con **Voice Design**:

```powershell
npm run crear-voz
```

Esto crea `voz.json` (con el `voice_...` ID) y `muestra-voz.wav` para que puedas escucharla antes de narrar las páginas. Si no ejecutas este paso, el generador usa la voz preconstruida `Aoede` (o la que indiques con `--voz`).

## 3. Generar los audios

Revisa primero cuántos segmentos y palabras se detectan desde los HTML v4 (sin gastar tokens):

```powershell
npm run simular
```

Genera solo la carta o las sinopsis para probar rápido:

```powershell
npm run generar:carta
npm run generar:sinopsis
```

Genera el primer capítulo de cualquiera de las novelas:

```powershell
npm run generar:alcazar
npm run generar:origenes
npm run generar:victoria
```

O genera todo lo pendiente de una vez:

```powershell
npm run generar
```

Opciones útiles:
- `--forzar`: vuelve a generar archivos que ya existen.
- `--lite`: usa `gemini-3.8-flash-lite-tts` para borradores más rápidos y económicos.
- `--voz <nombre_o_id>`: sobrescribe la voz (por ejemplo, `--voz Kore` o `--voz voice_...`).

## 4. Publicación en `preview`

Los audios se guardan en `assets/audio/`:
- `carta-a-mis-lectores.wav`
- `el-alcazar-sinopsis.wav`
- `los-origenes-sinopsis.wav`
- `la-victoria-sinopsis.wav`
- `el-alcazar-capitulo-1.wav`
- `los-origenes-capitulo-1.wav`
- `la-victoria-capitulo-1.wav`

Sube **únicamente** la carpeta `assets/audio/` (junto con los HTML/CSS/JS v4) a tu subdominio `preview`. **No subas la carpeta `tools/`.**

> **Consejo para reducir peso (especialmente el Capítulo 1):** si luego comprimes cualquier `.wav` a `.mp3` con el mismo nombre (por ejemplo `los-origenes-capitulo-1.mp3`), el reproductor del sitio priorizará automáticamente el `.mp3` y dejará el `.wav` como respaldo.
