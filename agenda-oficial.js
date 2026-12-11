(() => {
  const contenedor = document.querySelector("[data-agenda-oficial]");
  if (!contenedor) return;
  const formato = new Intl.DateTimeFormat("es-ES", {
    day: "numeric", month: "short", timeZone: "UTC",
  });
  const nodo = (tag, texto, clase) => {
    const elemento = document.createElement(tag);
    if (texto) elemento.textContent = texto;
    if (clase) elemento.className = clase;
    return elemento;
  };
  function fila(fecha) {
    const row = nodo("article", "", "show-row");
    const dia = nodo("time", formato.format(new Date(fecha.fecha + "T12:00:00Z")));
    dia.dateTime = fecha.fecha;
    const datos = nodo("div");
    datos.append(nodo("h3", fecha.titulo));
    if (fecha.titulo === "Evento privado" && !fecha.lugar && !fecha.urlEntradas) {
      row.append(dia, datos);
      return row;
    }
    if (fecha.lugar) datos.append(nodo("p", fecha.lugar));
    let entradas = nodo("span", "Sin enlace de entradas", "muted");
    if (fecha.urlEntradas) {
      try {
        const url = new URL(fecha.urlEntradas);
        if (url.protocol === "https:" && !url.username && !url.password) {
          entradas = nodo("a", "ENTRADAS", "underlined");
          entradas.href = url.href;
          entradas.target = "_blank";
          entradas.rel = "noopener noreferrer";
        }
      } catch {}
    }
    row.append(dia, datos, entradas);
    return row;
  }
  let consultando = false;
  async function cargar() {
    if (consultando) return;
    consultando = true;
    try {
      const respuesta = await fetch("https://panel.gravityxperience.es/agenda-daviz.json", {
        credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(8000),
      });
      if (!respuesta.ok) throw Error();
      const { fechas } = await respuesta.json();
      const limite = Number(contenedor.dataset.agendaOficial) || fechas.length;
      const filas = fechas.slice(0, limite).map(fila);
      contenedor.replaceChildren(...(filas.length ? filas : [
        nodo("p", "Todavía no hay próximas fechas publicadas.", "muted"),
      ]));
    } catch {
      contenedor.replaceChildren(nodo("p", "La agenda no está disponible en este momento.", "muted"));
    } finally {
      consultando = false;
    }
  }
  cargar();
  window.addEventListener("pageshow", (evento) => { if (evento.persisted) cargar(); });
})();
