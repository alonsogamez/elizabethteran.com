// Versión Jacaranda: comportamiento compartido por la portada y las páginas de cada libro.
// Cada bloque comprueba que su elemento exista, así el mismo archivo sirve en todas las páginas.
// El contenido siempre está escrito en el HTML; este script solo lo mejora.
document.addEventListener("DOMContentLoaded", function () {
  const seguro = (fn) => {
    try {
      fn();
    } catch (e) {
      if (window.console) console.warn(e);
    }
  };
  const esMovil = () => window.matchMedia("(max-width: 820px)").matches;

  // ---------- Menú móvil ----------
  const menu = document.getElementById("menu");
  const menuToggle = document.getElementById("menu-toggle");

  function toggleMenu() {
    const abierto = menu.classList.toggle("open");
    menuToggle.setAttribute("aria-expanded", String(abierto));
    menuToggle.setAttribute("aria-label", abierto ? "Cerrar menú" : "Abrir menú");
  }

  // Al elegir un enlace del menú solo se cierra (en escritorio no hace nada visible)
  function cerrarMenu() {
    if (!menu) return;
    menu.classList.remove("open");
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute("aria-label", "Abrir menú");
  }

  seguro(() => {
    if (!menu || !menuToggle) return;
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.addEventListener("click", toggleMenu);
  });

  // ---------- Sección actual en el menú ----------
  // Portada: se marca la sección donde se detiene la página. Páginas de libro: "Libros".
  // "Contacto" es un botón y no lleva subrayado: al estar en esa sección no se marca ningún enlace.
  seguro(() => {
    if (!menu) return;
    const todos = [...menu.querySelectorAll('a[href*="#"]')];
    const enlaces = todos.filter((a) => !a.classList.contains("nav-cta"));
    const marcar = (id) => enlaces.forEach((a) => a.classList.toggle("activo", a.hash === "#" + id));
    if (document.body.classList.contains("pagina-libro")) return marcar("libros");
    if (document.body.classList.contains("pagina-escritora")) return marcar("escritora");
    const secciones = todos.map((a) => document.getElementById(a.hash.slice(1))).filter(Boolean);
    const ultima = secciones[secciones.length - 1];
    const ubicar = () => {
      if (window.scrollY < 200) return marcar("home"); // arriba del todo: Inicio
      // La última sección no llega al centro: se reconoce por llegar al fondo
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) return marcar(ultima && ultima.id);
      const centro = window.innerHeight * 0.47;
      const actual = secciones.find((s) => {
        const r = s.getBoundingClientRect();
        return r.top <= centro && r.bottom > centro;
      });
      marcar(actual ? actual.id : null);
    };
    // Se espera a que la página se detenga: así no se marcan las secciones por las que solo se pasa
    let reloj;
    const alDetenerse = () => {
      clearTimeout(reloj);
      reloj = setTimeout(ubicar, 150);
    };
    window.addEventListener("scroll", alDetenerse, { passive: true });
    window.addEventListener("resize", alDetenerse, { passive: true });
    ubicar();
    // Al elegir un enlace interno (menú, pie o botones), se marca enseguida su destino
    document.querySelectorAll('a[href^="#"]').forEach((a) => a.addEventListener("click", () => marcar(a.hash.slice(1))));
  });

  // ---------- Estante: la página toma el color del libro ----------
  // Escritorio: al pasar el ratón o enfocar un libro. Móvil: el libro que cruza el centro de la pantalla.
  seguro(() => {
    const libros = document.querySelectorAll(".estante li[data-fondo]");
    if (!libros.length) return;
    const raiz = document.documentElement;
    const pintar = (li) => (li ? raiz.style.setProperty("--fondo", li.dataset.fondo) : raiz.style.removeProperty("--fondo"));

    libros.forEach((li) => {
      li.addEventListener("mouseenter", () => !esMovil() && pintar(li));
      li.addEventListener("mouseleave", () => !esMovil() && pintar(null));
      li.addEventListener("focusin", () => pintar(li));
      li.addEventListener("focusout", () => pintar(null));
    });

    if (!("IntersectionObserver" in window)) return;
    const visibles = new Set();
    const observador = new IntersectionObserver(
      (entradas) => {
        entradas.forEach((e) => (e.isIntersecting ? visibles.add(e.target) : visibles.delete(e.target)));
        if (esMovil()) pintar([...libros].find((l) => visibles.has(l)) || null);
      },
      { rootMargin: "-45% 0px -45% 0px", threshold: 0 }
    );
    libros.forEach((l) => observador.observe(l));
  });

  // ---------- Tienda de Amazon según dónde está el visitante ----------
  // México: amazon.com.mx (lo que ya trae el HTML). Resto del mundo: amazon.com.
  seguro(() => {
    const zonasMexico = ["America/Mexico_City", "America/Monterrey", "America/Matamoros", "America/Merida",
      "America/Cancun", "America/Chihuahua", "America/Ciudad_Juarez", "America/Ojinaga", "America/Mazatlan",
      "America/Bahia_Banderas", "America/Hermosillo", "America/Tijuana", "Mexico/General", "Mexico/BajaNorte", "Mexico/BajaSur"];
    let zona = "";
    try {
      zona = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    } catch (e) {}
    const enMexico = zona ? zonasMexico.includes(zona) : /-MX$/i.test(navigator.language || "");
    if (enMexico) return;
    document.querySelectorAll("a.boton[data-asin]").forEach((a) => {
      a.href = "https://www.amazon.com/dp/" + a.dataset.asin;
    });
    document.querySelectorAll("a[data-otra-tienda]").forEach((a) => {
      a.href = "https://www.amazon.com.mx/dp/" + a.dataset.asin;
      a.textContent = "Amazon México";
    });
  });

  // ---------- Primer capítulo en ventana de lectura ----------
  // Se cierra con la X, con Esc o tocando fuera de la hoja. Tiempo estimado y barra de progreso.
  document.querySelectorAll("[data-fragmento]").forEach((boton) =>
    seguro(() => {
      const dialogo = document.getElementById(boton.dataset.fragmento);
      if (!dialogo || typeof dialogo.showModal !== "function") return;

      let actualizar = () => {};
      const texto = dialogo.querySelector(".fragmento-texto");
      const palabras = texto ? texto.textContent.trim().split(/\s+/).filter(Boolean).length : 0;
      if (palabras > 50) {
        const minutos = Math.max(1, Math.round(palabras / 230));
        const tiempo = document.createElement("p");
        tiempo.className = "tiempo-lectura";
        tiempo.textContent = "Unos " + minutos + " minutos de lectura";
        dialogo.querySelector(".fragmento-capitulo").after(tiempo);
        const barra = document.createElement("div");
        barra.className = "progreso-lectura";
        barra.setAttribute("aria-hidden", "true");
        barra.appendChild(document.createElement("span"));
        dialogo.prepend(barra);
        actualizar = () => {
          const recorrido = dialogo.scrollHeight - dialogo.clientHeight;
          barra.style.setProperty("--progreso", recorrido > 0 ? Math.min(1, dialogo.scrollTop / recorrido) : 0);
        };
        dialogo.addEventListener("scroll", actualizar, { passive: true });
      }

      boton.addEventListener("click", () => {
        dialogo.showModal();
        dialogo.scrollTop = 0;
        actualizar();
        if (typeof gtag === "function") gtag("event", "leer_fragmento", { libro: boton.dataset.fragmento });
      });
      dialogo.querySelector(".cerrar-fragmento").addEventListener("click", () => dialogo.close());
      dialogo.addEventListener("click", (e) => {
        if (e.target === dialogo) dialogo.close();
      });
    })
  );

  // ---------- Formulario de contacto (Web3Forms) ----------
  // Sin JavaScript, el formulario se envía igual de forma normal.
  seguro(() => {
    const form = document.getElementById("form-contacto");
    if (!form || !window.fetch) return;
    const estado = document.getElementById("form-estado");
    const boton = form.querySelector("[type=submit]");
    const campos = [...form.querySelectorAll(".campo input, .campo textarea")];
    form.noValidate = true;

    const revisar = (campo) => {
      const vacio = campo.type !== "checkbox" && !campo.value.trim();
      const mal = vacio || !campo.checkValidity();
      campo.setAttribute("aria-invalid", String(mal));
      document.getElementById(campo.getAttribute("aria-describedby")).hidden = !mal;
      return !mal;
    };
    const avisar = (texto, clase) => {
      estado.className = "form-estado " + clase;
      estado.textContent = texto;
    };
    campos.forEach((c) => c.addEventListener("input", () => c.hasAttribute("aria-invalid") && revisar(c)));

    let enviando = false;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (enviando) return;
      const malos = campos.filter((c) => !revisar(c));
      if (malos.length) return malos[0].focus();
      if (form.elements.botcheck.checked) return;

      const datos = new FormData(form);
      datos.set("subject", datos.get("motivo") + ": mensaje de " + datos.get("name").trim());
      enviando = boton.disabled = true;
      boton.textContent = "Enviando…";
      avisar("", "");
      const corte = new AbortController();
      const reloj = setTimeout(() => corte.abort(), 20000);
      try {
        const r = await fetch(form.action, { method: "POST", headers: { Accept: "application/json" }, body: datos, signal: corte.signal });
        const res = await r.json();
        if (!r.ok || !res.success) throw new Error(res.message || "Error " + r.status);
        form.reset();
        form.hidden = true;
        avisar("Gracias, tu mensaje ya va camino de Elizabeth.", "exito");
        estado.focus();
      } catch (err) {
        if (window.console) console.warn(err);
        avisar("No pudimos confirmar el envío. Lo que escribiste sigue aquí: revisa tu conexión y pulsa de nuevo, o escribe al correo de abajo.", "error");
      } finally {
        clearTimeout(reloj);
        enviando = boton.disabled = false;
        boton.textContent = "Enviar mensaje";
      }
    });
  });

  // ---------- Reproductor editorial de narraciones (audio estático) ----------
  // Solo aparece cuando existe el archivo (.mp3 o .wav) en assets/audio/.
  seguro(() => {
    const reproductores = [...document.querySelectorAll("[data-audio-base]")];
    if (!reproductores.length) return;

    const activos = [];
    const velocidades = [1, 1.25, 1.5];
    const iconoPlay = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>';
    const iconoPausa = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zm6.5 0H17v14h-3.5z" /></svg>';
    const formatoTiempo = (seg) => {
      if (!Number.isFinite(seg) || seg < 0) return "0:00";
      const total = Math.floor(seg);
      return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
    };

    reproductores.forEach((contenedor) =>
      seguro(() => {
        const base = contenedor.dataset.audioBase;
        const titulo = contenedor.dataset.audioTitulo || "Escuchar narración";
        const pieza = contenedor.dataset.audioPieza || base;

        const audio = document.createElement("audio");
        audio.preload = "metadata";
        const srcMp3 = document.createElement("source");
        srcMp3.src = base + ".mp3";
        srcMp3.type = "audio/mpeg";
        const srcWav = document.createElement("source");
        srcWav.src = base + ".wav";
        srcWav.type = "audio/wav";
        audio.append(srcMp3, srcWav);

        const boton = document.createElement("button");
        boton.type = "button";
        boton.className = "audio-boton";
        boton.setAttribute("aria-label", "Reproducir: " + titulo);
        boton.setAttribute("aria-pressed", "false");
        boton.innerHTML = iconoPlay;

        const etiqueta = document.createElement("span");
        etiqueta.className = "audio-etiqueta";
        etiqueta.textContent = titulo;

        const tiempo = document.createElement("span");
        tiempo.className = "audio-tiempo";
        tiempo.textContent = "0:00 / 0:00";

        const encabezado = document.createElement("div");
        encabezado.className = "audio-encabezado";
        encabezado.append(etiqueta, tiempo);

        const barra = document.createElement("input");
        barra.type = "range";
        barra.className = "audio-barra";
        barra.min = "0";
        barra.max = "100";
        barra.step = "0.1";
        barra.value = "0";
        barra.setAttribute("aria-label", "Progreso de " + titulo);

        const cuerpo = document.createElement("div");
        cuerpo.className = "audio-cuerpo";
        cuerpo.append(encabezado, barra);

        let idxVel = 0;
        const velocidad = document.createElement("button");
        velocidad.type = "button";
        velocidad.className = "audio-velocidad";
        velocidad.textContent = "1×";
        velocidad.setAttribute("aria-label", "Velocidad de reproducción: 1×");

        contenedor.append(boton, cuerpo, velocidad, audio);
        activos.push(audio);

        let registrado = false;
        const actualizarEstado = () => {
          const pausado = audio.paused;
          boton.innerHTML = pausado ? iconoPlay : iconoPausa;
          boton.setAttribute("aria-pressed", String(!pausado));
          boton.setAttribute("aria-label", (pausado ? "Reproducir: " : "Pausar: ") + titulo);
        };
        const actualizarTiempo = () => {
          const duracion = Number.isFinite(audio.duration) ? audio.duration : 0;
          tiempo.textContent = formatoTiempo(audio.currentTime) + " / " + formatoTiempo(duracion);
          if (duracion > 0) {
            barra.value = String((audio.currentTime / duracion) * 100);
          }
        };

        audio.addEventListener("loadedmetadata", () => {
          contenedor.hidden = false;
          actualizarTiempo();
        });
        audio.addEventListener("timeupdate", actualizarTiempo);
        audio.addEventListener("play", () => {
          activos.forEach((otro) => {
            if (otro !== audio && !otro.paused) otro.pause();
          });
          actualizarEstado();
          if (!registrado && typeof gtag === "function") {
            registrado = true;
            gtag("event", "escuchar_narracion", { pieza });
          }
        });
        audio.addEventListener("pause", actualizarEstado);
        audio.addEventListener("ended", () => {
          audio.currentTime = 0;
          actualizarEstado();
          actualizarTiempo();
        });

        boton.addEventListener("click", () => {
          if (audio.paused) {
            audio.play().catch(() => {});
          } else {
            audio.pause();
          }
        });

        barra.addEventListener("input", () => {
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            audio.currentTime = (Number(barra.value) / 100) * audio.duration;
          }
        });

        velocidad.addEventListener("click", () => {
          idxVel = (idxVel + 1) % velocidades.length;
          const v = velocidades[idxVel];
          audio.playbackRate = v;
          velocidad.textContent = v + "×";
          velocidad.setAttribute("aria-label", "Velocidad de reproducción: " + v + "×");
        });

        const dialogoPadre = contenedor.closest("dialog");
        if (dialogoPadre) {
          dialogoPadre.addEventListener("close", () => {
            if (!audio.paused) audio.pause();
          });
        }
      })
    );
  });

  // ---------- Copiar correo ----------
  seguro(() => {
    const boton = document.getElementById("copiar-correo");
    if (!boton || !navigator.clipboard) return;
    boton.hidden = false;
    boton.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(boton.dataset.correo);
        boton.textContent = "Correo copiado";
      } catch (e) {
        boton.textContent = "No se pudo copiar";
      }
      setTimeout(() => (boton.textContent = "Copiar correo"), 2500);
    });
  });

  // Funciones usadas desde atributos onclick del HTML
  window.toggleMenu = toggleMenu;
  window.cerrarMenu = cerrarMenu;
});
