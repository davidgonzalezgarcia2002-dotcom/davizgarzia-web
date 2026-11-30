// Automation: reads shows from Notion → updates shows.html
// Runs automatically daily via GitHub Actions
// Notion database: Control de Ingresos David (306a485045d780c3ad62f6ac5a907da7)
// Detalles e histórico: Anunciado Y Publicable. Reservas futuras: solo fecha, sin detalles.

const fs = require('fs');
const path = require('path');
// Metadatos públicos confirmados por David; nunca importes ni clientes.
const metadata = require('./show-metadata.json');
function showMetadata(show) { return metadata[validUrl(show.url)] || {}; }
function showType(show) {
  if (showMetadata(show).type) return showMetadata(show).type;
  const name = publicName(show).toLowerCase();
  if (/festival|sun|gamoneo|rave|fiestas/.test(name)) return 'festival';
  if (/sala|kaya|roxel|club|concept|chap|samoa|castafiore/.test(name)) return 'club';
  return 'evento';
}

const NOTION_TOKEN = process.env.NOTION_TOKEN;
const DB_ID = '306a485045d780c3ad62f6ac5a907da7';

const MONTHS_SHORT = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
const MONTHS_FULL  = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
async function queryNotion(filter, sorts) {
  const results=[];let cursor;
  do{
    const resp = await fetch(`https://api.notion.com/v1/databases/${DB_ID}/query`, {
      method:'POST',headers:{'Authorization':`Bearer ${NOTION_TOKEN}`,'Content-Type':'application/json','Notion-Version':'2022-06-28'},
      body:JSON.stringify({filter,sorts,page_size:100,...(cursor?{start_cursor:cursor}:{})})
    });
    if(!resp.ok)throw new Error(`Notion API error: ${resp.status}`);
    const data=await resp.json();results.push(...(data.results||[]));
    cursor=data.has_more?data.next_cursor:null;
  }while(cursor);
  return results;
}

function parseShow(page) {
  const props = page.properties;
  return {
    name:   props['Nombre del Evento/Proyecto']?.title?.[0]?.plain_text || 'Show',
    date:   props['Fecha']?.date?.start || '',
    venue:  props['Cliente']?.rich_text?.[0]?.plain_text || '',
    city:   props['Ciudad']?.rich_text?.[0]?.plain_text || '',
    url:    props['URL Entradas']?.url || '',
    categories: (props['Categoría']?.multi_select||[]).map(x=>x.name),
    estado: props['Estado de Pago']?.select?.name || ''
  };
}

// ── SANEADO PARA LA WEB PÚBLICA ──────────────────────────────────────────────
// Regla de oro: nunca notas internas, nombres de clientes ni eventos cancelados.

const PRIVATE_KEYWORDS = /graduaci|cumple|boda|comuni[oó]n|privad|particular|jard[ií]n|despedida|aniversario/i;
const CANCELLED_RE = /cancelad/i;

// Nombres reales de venues que coinciden con PRIVATE_KEYWORDS por casualidad
// (ej. "El Jardin" es un local real, no una fiesta casera en un jardín).
// "Solo Se Cumple Una Vez" contiene "cumple" y disparaba el filtro de privacidad
// (pensado para bolos privados tipo cumpleaños), pero es justo lo contrario: el
// evento propio de David, público y promocionado. Añadido 20 ago 2026.
const PUBLIC_NAME_ALLOWLIST = [/^el jard[ií]n$/i, /^solo se cumple una vez$/i];

function isAllowlisted(show) {
  return PUBLIC_NAME_ALLOWLIST.some(re => re.test((show.name || '').trim()) || re.test((show.venue || '').trim()));
}

// Fuera cualquier nota entre paréntesis o tras guiones dobles: "(Cancelado me debe otra)" etc.
function cleanTitle(str) {
  return (str || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isCancelled(show) {
  return CANCELLED_RE.test(show.estado) || CANCELLED_RE.test(show.name);
}

// Nombre apto para publicar: eventos privados → "Evento privado"; resto limpio y capitalizado
function publicName(show) {
  // El chequeo de privacidad va SIEMPRE sobre el nombre ya limpio (sin las
  // notas entre paréntesis), nunca sobre el crudo. Si no, una nota interna
  // tipo "Sala Kaya (30 Aniversario, con DJ Nano)" dispara "Evento privado"
  // por la palabra "Aniversario" dentro del paréntesis, aunque el nombre real
  // del venue (Sala Kaya) sea completamente público. Detectado 20 ago 2026.
  const cleaned = cleanTitle(show.name);
  const cleanedVenue = cleanTitle(show.venue);
  if (!cleaned) return 'Evento privado';
  if (!isAllowlisted(show) && (PRIVATE_KEYWORDS.test(cleaned) || PRIVATE_KEYWORDS.test(cleanedVenue))) return 'Evento privado';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

// Ciudad limpia y con primera letra en mayúscula por palabra
function publicCity(str) {
  const cleaned = cleanTitle(str);
  if (!cleaned) return '';
  return cleaned.split(' ').map(w => w.length > 2 ? w.charAt(0).toUpperCase() + w.slice(1) : w).join(' ');
}

// Solo URLs http(s) reales; cualquier otro texto en el campo se descarta
function validUrl(url) {
  return /^https?:\/\//i.test(url || '') ? url : '';
}

function parseDate(dateStr) {
  if (!dateStr) return null;
  const day = dateStr.slice(0,10);
  const d = new Date(day + 'T12:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(d.getTime())) return null;
  return { d, day: d.getUTCDate(), mon: MONTHS_SHORT[d.getUTCMonth()], monFull: MONTHS_FULL[d.getUTCMonth()], yr: d.getUTCFullYear(), yr2: String(d.getUTCFullYear()).slice(2) };
}

function esc(str) { return str.replace(/'/g, "\\'").replace(/"/g, '&quot;'); }

// ── UPCOMING SHOWS — formato lista compacta (.slist-row) ─────────────────────

function htmlSlistRow(show, delay) {
  const dt = parseDate(show.date);
  if (!dt) return '';
  // Solo ciudad en la ubicación pública — nunca el nombre del cliente
  const loc = publicCity(show.city);
  const kind = showType(show);
  const venue = showMetadata(show).venue || '';
  const url = validUrl(show.url);
  const ticket = url
    ? `<a href="${url}" target="_blank" rel="noopener noreferrer" class="slist-ticket">Entradas →</a>`
    : `<span class="slist-ticket is-soon">Próximamente</span>`;
  return `
    <div class="slist-row" data-tipo="${kind}" data-anim data-delay="${delay}" data-date="${show.date.slice(0,10)}">
      <div class="slist-date">${dt.day} ${dt.monFull} ${dt.yr}<span class="slist-countdown"></span></div>
      <div class="slist-info">
        <div class="slist-name">${publicName(show)}</div>
        <div class="slist-loc">${kind === 'festival' ? 'Festival · ' : ''}${venue ? venue + ' · ' : ''}${loc ? '📍 ' + loc : ''}</div>
      </div>
      ${ticket}
    </div>`;
}

function buildShowsHTML(shows) {
  if (!shows.length) {
    return `
    <div style="text-align:center;padding:60px 0;color:var(--muted2);">
      <p style="font-size:16px;margin-bottom:18px;">Próximas fechas en camino...</p>
      <a href="contacto.html" class="btn-orange">¿Quieres contratarme? →</a>
    </div>`;
  }
  return shows.map((s, i) => htmlSlistRow(s, i)).join('');
}

function buildCountdownEvents(shows) {
  if (!shows.length) return '';
  return shows.map(s => {
    const dt = parseDate(s.date);
    if (!dt) return null;
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(s.date);
    if (!dateOnly && !/(Z|[+-]\d{2}:\d{2})$/.test(s.date)) throw new Error('Fecha con hora sin zona explícita');
    const isoDate = new Date(dateOnly ? s.date + 'T12:00:00Z' : s.date).toISOString();
    const loc = publicCity(s.city);
    // Solo campos públicos; JSON escapado para insertar datos en un script HTML.
    const js = value => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    return `    {date:new Date('${isoDate}'),dateOnly:${dateOnly ? js(s.date) : 'null'},name:${js(publicName(s))},venue:${js('📍 ' + loc)},url:${js(validUrl(s.url))},type:${js(showType(s))},location:${js(showMetadata(s).venue || loc)}}`;
  }).filter(Boolean).join(',\n');
}

// ── STRUCTURED DATA (JSON-LD) — solo shows con nombre público real ──────────
// Los eventos anonimizados como "Evento privado" no aportan nada a un buscador
// y no deben salir aquí (misma regla que en la web visible).

function buildEventsJsonLd(shows) {
  const events = shows
    .map(s => ({ show: s, name: publicName(s) }))
    .filter(x => x.name !== 'Evento privado')
    .map(({ show: s, name }) => {
      const city = publicCity(s.city);
      const url = validUrl(s.url);
      const ev = {
        '@type': 'MusicEvent',
        name: `Daviz Garzia en ${name}`,
        startDate: s.date,
        location: {
          '@type': 'Place',
          name: showMetadata(s).venue || name,
          address: { '@type': 'PostalAddress', addressLocality: city, addressCountry: 'ES' }
        },
        performer: { '@type': 'MusicGroup', name: 'Daviz Garzia' }
      };
      if (url) ev.url = url;
      return ev;
    });
  const graph = { '@context': 'https://schema.org', '@graph': events };
  return `<script type="application/ld+json">\n${JSON.stringify(graph, null, 2).replace(/</g,'\\u003c')}\n  </script>`;
}

function buildOccupiedDates(shows,today){
  return [...new Set(shows.filter(s=>(s.categories||[]).includes('🎧 DJ')&&s.date&&s.date.slice(0,10)>=today&&!isCancelled(s)&&!/No e pinchado/i.test(s.estado||''))
    .map(s=>s.date.slice(0,10)))].sort();
}

function buildPastCalendar(shows,today){
  return shows.filter(s=>s.date&&s.date.slice(0,10)<today&&!isCancelled(s)&&!/No e pinchado|Sin Finalizar/i.test(s.estado||'')&&publicName(s)!=='Evento privado')
    .map(s=>({date:s.date.slice(0,10),city:publicCity(s.city)}));
}


function buildLiveShowsHTML(shows) {
  const html = value => String(value||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  return shows.filter(s=>!isCancelled(s)&&parseDate(s.date)).map(s=>{
    const dt=parseDate(s.date),url=validUrl(s.url),privateEvent=publicName(s)==='Evento privado';
    const location=privateEvent?'':(showMetadata(s).venue||publicCity(s.city));
    return `<article class="show-row" data-date="${html(s.date.slice(0,10))}"><time datetime="${html(s.date.slice(0,10))}">${html(dt.mon.toUpperCase())} ${dt.day}</time><div><h3>${html(publicName(s))}</h3><p>${html(location)}</p></div>${url&&!privateEvent?`<a class="underlined" href="${html(url)}" target="_blank" rel="noopener noreferrer">ENTRADAS</a>`:'<span class="muted">Próximamente</span>'}</article>`;
  }).join('') || '<p>Próximas fechas por anunciar.</p>';
}

// ── MAIN ─────────────────────────────────────────────────────────────────────

async function main() {
  if (!NOTION_TOKEN) throw new Error('NOTION_TOKEN is not set');

  const today = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());

  // --- Upcoming shows ---
  console.log('Querying upcoming shows...');
  const upcomingPages = await queryNotion(
    { and: [
      { property: 'Anunciado', checkbox: { equals: true } },
      { property: 'Publicable', checkbox: { equals: true } },
      { property: 'Fecha', date: { on_or_after: today } }
    ]},
    [{ property: 'Fecha', direction: 'ascending' }]
  );
  const upcomingShows = upcomingPages.map(parseShow).filter(s => s.date && !isCancelled(s));
  console.log(`Found ${upcomingShows.length} upcoming show(s):`);
  upcomingShows.forEach(s => console.log(`  • ${s.date}  ${s.name}  |  ${s.venue}  |  ${s.city}`));

  const liveHome=path.join(__dirname,'..','index.html');
  if(fs.readFileSync(liveHome,'utf8').includes('AUTO-LIVE-SHOWS:START')){
    const outputs=['index.html','shows.html'].map(name=>{
      const file=path.join(__dirname,'..',name);let html=fs.readFileSync(file,'utf8');
      if(!html.includes('AUTO-LIVE-SHOWS:START')||!html.includes('AUTO-LIVE-EVENTS:START'))throw new Error('Faltan marcadores públicos');
      html=html.replace(/<!-- AUTO-LIVE-SHOWS:START -->[\s\S]*?<!-- AUTO-LIVE-SHOWS:END -->/,()=>`<!-- AUTO-LIVE-SHOWS:START -->${buildLiveShowsHTML(upcomingShows)}<!-- AUTO-LIVE-SHOWS:END -->`);
      html=html.replace(/<!-- AUTO-LIVE-EVENTS:START -->[\s\S]*?<!-- AUTO-LIVE-EVENTS:END -->/,()=>`<!-- AUTO-LIVE-EVENTS:START -->${buildEventsJsonLd(upcomingShows)}<!-- AUTO-LIVE-EVENTS:END -->`);
      return {file,html};
    });
    outputs.forEach(({file,html})=>fs.writeFileSync(file,html,'utf8'));return;
  }

  const bookedPages=await queryNotion({and:[
    {property:'Categoría',multi_select:{contains:'🎧 DJ'}},
    {property:'Fecha',date:{on_or_after:today}}
  ]},[{property:'Fecha',direction:'ascending'}]);
  // No exportar nombres, ciudad, sala, URL, IDs ni propiedades de los bolos sin anunciar.
  const occupiedDates=buildOccupiedDates(bookedPages.map(parseShow),today);
  const pastPages=await queryNotion({and:[
    {property:'Anunciado',checkbox:{equals:true}},
    {property:'Publicable',checkbox:{equals:true}},
    {property:'Fecha',date:{before:today}},
    {property:'Fecha',date:{on_or_after:String(Number(today.slice(0,4))-1)+'-01-01'}}
  ]},[{property:'Fecha',direction:'ascending'}]);
  const pastCalendar=buildPastCalendar(pastPages.map(parseShow),today);
  const showsBlock = buildShowsHTML(upcomingShows);
  const cdwnBlock = buildCountdownEvents(upcomingShows);
  const eventsBlock = buildEventsJsonLd(upcomingShows);

  // --- shows.html: lista completa (AUTO-SHOWS + AUTO-COUNTDOWN + AUTO-EVENTS) ---
  const showsPath = path.join(__dirname, '..', 'shows.html');
  let showsHtml = fs.readFileSync(showsPath, 'utf8');

  const newShows1 = showsHtml.replace(
    /<!-- AUTO-SHOWS:START -->[\s\S]*?<!-- AUTO-SHOWS:END -->/,
    `<!-- AUTO-SHOWS:START -->${showsBlock}\n    <!-- AUTO-SHOWS:END -->`
  );
  if (newShows1 === showsHtml) {
    console.warn('WARNING: AUTO-SHOWS markers not found in shows.html');
  } else {
    showsHtml = newShows1;
    console.log('shows.html: shows section updated.');
  }

  {
    const newShows2 = showsHtml.replace(
      /\/\* AUTO-COUNTDOWN:START \*\/[\s\S]*?\/\* AUTO-COUNTDOWN:END \*\//,
      `/* AUTO-COUNTDOWN:START */\n${cdwnBlock}\n/* AUTO-COUNTDOWN:END */`
    );
    if (newShows2 === showsHtml) {
      console.warn('WARNING: AUTO-COUNTDOWN markers not found in shows.html');
    } else {
      showsHtml = newShows2;
      console.log('shows.html: countdown section updated.');
    }
  }

  const newShows3 = showsHtml.replace(
    /<!-- AUTO-EVENTS:START -->[\s\S]*?<!-- AUTO-EVENTS:END -->/,
    `<!-- AUTO-EVENTS:START -->\n  ${eventsBlock}\n  <!-- AUTO-EVENTS:END -->`
  );
  if (newShows3 === showsHtml) {
    console.warn('WARNING: AUTO-EVENTS markers not found in shows.html');
  } else {
    showsHtml = newShows3;
    console.log('shows.html: events JSON-LD updated.');
  }

  const occupiedBlock='<script type="application/json" id="occupied-dates">'+JSON.stringify(occupiedDates)+'</script>';
  showsHtml=showsHtml.replace(/<!-- AUTO-OCCUPIED-DATES:START -->[\s\S]*?<!-- AUTO-OCCUPIED-DATES:END -->/,'<!-- AUTO-OCCUPIED-DATES:START -->\n'+occupiedBlock+'\n<!-- AUTO-OCCUPIED-DATES:END -->');
  const pastBlock='<script type="application/json" id="past-public-shows">'+JSON.stringify(pastCalendar).replace(/</g,'\\u003c')+'</script>';
  showsHtml=showsHtml.replace(/<!-- AUTO-PAST-SHOWS:START -->[\s\S]*?<!-- AUTO-PAST-SHOWS:END -->/,'<!-- AUTO-PAST-SHOWS:START -->\n'+pastBlock+'\n<!-- AUTO-PAST-SHOWS:END -->');
  fs.writeFileSync(showsPath, showsHtml, 'utf8');
  console.log('shows.html saved successfully.');

  // --- index.html: solo el countdown de la portada (AUTO-COUNTDOWN) ---
  // Antes index.html tenía su propio bloque AUTO-COUNTDOWN que nunca se
  // tocaba desde aquí -- se quedaba con fechas de semanas atrás (ej. un
  // "Evento especial · Próximamente" del 22 ago que ya no existía).
  // Detectado y arreglado 20 ago 2026.
  const indexPath = path.join(__dirname, '..', 'index.html');
  if (fs.existsSync(indexPath)) {
    let indexHtml = fs.readFileSync(indexPath, 'utf8');
    const newIndex = indexHtml.replace(
      /\/\* AUTO-COUNTDOWN:START \*\/[\s\S]*?\/\* AUTO-COUNTDOWN:END \*\//,
      `/* AUTO-COUNTDOWN:START */\n${cdwnBlock}\n/* AUTO-COUNTDOWN:END */`
    );
    if (newIndex === indexHtml) {
      console.warn('WARNING: AUTO-COUNTDOWN markers not found in index.html');
    } else {
      indexHtml = newIndex;
      console.log('index.html: countdown section updated.');
    }

    // --- Fila "Próximo" del bloque "Ahora" (hero, bajo el botón Contratar) ---
    // Era texto escrito a mano ("Bahía Sun Festival · 19 Jul") que nunca se
    // tocaba -- se quedó fechado semanas después de que ese show pasara.
    // Detectado por David 20 ago 2026. Las filas "Nuevo" y "Sello" de este
    // mismo bloque las actualiza update_metrics.py, esta solo toca "Próximo".
    if (upcomingShows.length && indexHtml.includes('hero-now-row')) {
      const first = upcomingShows[0];
      const dt = parseDate(first.date);
      if (dt) {
        const htmlEsc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const label = htmlEsc(`${publicName(first)} · ${dt.day} ${dt.mon}`);
        const heroRe = /(<a class="hero-now-row" href="shows\.html#proximas"><span class="hn-tag">Próximo<\/span><span class="hn-title">)[^<]*(<\/span>)/;
        const newHero = indexHtml.replace(heroRe, (m, pre, post) => pre + label + post);
        if (newHero === indexHtml) {
          console.warn('WARNING: fila "Próximo" del bloque hero-now no encontrada en index.html');
        } else {
          indexHtml = newHero;
          console.log(`index.html: fila "Próximo" actualizada -> ${label}`);
        }
      }
    }

    fs.writeFileSync(indexPath, indexHtml, 'utf8');
  }
}

if (require.main === module) main().catch(err => { console.error('ERROR:', err.message); process.exit(1); });
module.exports = { main, buildLiveShowsHTML, buildCountdownEvents, buildEventsJsonLd, parseDate, buildPastCalendar, buildOccupiedDates, buildShowsHTML, showType };
