(function () {
  'use strict';
  const PREVIEW_SECONDS = 30;
  let apiPromise, activePlayer = null, serial = 0, poll = null;
  const dialog = document.querySelector('#player');
  if (!dialog) return;

  function clearPoll() {
    if (poll !== null) window.clearInterval(poll);
    poll = null;
  }

  function cleanup() {
    serial++;
    clearPoll();
    if (activePlayer) {
      try { activePlayer.destroy(); } catch (_) { /* El cierre puede haber retirado el iframe. */ }
    }
    activePlayer = null;
    dialog.classList.remove('youtube-preview-dialog');
  }
  dialog.addEventListener('close', cleanup);

  function loadAPI() {
    if (window.YT && window.YT.Player) return Promise.resolve();
    if (apiPromise) return apiPromise;
    apiPromise = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      const timeout = window.setTimeout(() => reject(new Error('YouTube no respondió')), 12000);
      window.onYouTubeIframeAPIReady = function () {
        window.clearTimeout(timeout);
        try { if (typeof previous === 'function') previous(); } finally { resolve(); }
      };
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => { window.clearTimeout(timeout); reject(new Error('No se pudo cargar YouTube')); };
      document.head.appendChild(script);
    }).catch(error => { apiPromise = null; throw error; });
    return apiPromise;
  }

  async function open(options) {
    const ident = String(options.id || '');
    if (!/^[A-Za-z0-9_-]{11}$/.test(ident)) return;
    cleanup();
    const ticket = serial;
    const embed = document.querySelector('#embed');
    const shell = document.createElement('section');
    shell.className = 'youtube-preview';
    shell.innerHTML = '<p class="youtube-preview-label">VISTA PREVIA · 30 SEGUNDOS</p><h2 class="youtube-preview-title"></h2><div class="youtube-preview-frame"><div class="youtube-preview-mount"></div></div><div class="youtube-preview-notice" role="status" hidden><h3>¿Quieres seguir escuchando?</h3><p>La sesión completa te espera en YouTube.</p></div><a class="youtube-preview-link" target="_blank" rel="noopener">Ver sesión completa en YouTube</a>';
    shell.querySelector('h2').textContent = options.title || 'Sesión de Daviz Garzia';
    const notice = shell.querySelector('.youtube-preview-notice');
    const link = shell.querySelector('.youtube-preview-link');
    link.href = 'https://www.youtube.com/watch?v=' + ident;
    link.addEventListener('click', () => {
      if (activePlayer) {
        try { activePlayer.pauseVideo(); } catch (_) {}
      }
    });
    embed.replaceChildren(shell);
    dialog.classList.add('youtube-preview-dialog');
    if (!dialog.open) dialog.showModal();
    let finished = false;

    function finishPreview() {
      if (finished || ticket !== serial) return;
      finished = true;
      clearPoll();
      let point = PREVIEW_SECONDS;
      if (activePlayer) {
        try {
          point = Math.max(0, Math.floor(activePlayer.getCurrentTime())) || PREVIEW_SECONDS;
          activePlayer.pauseVideo();
        } catch (_) {}
      }
      link.href = 'https://www.youtube.com/watch?v=' + ident + '&t=' + point + 's';
      link.textContent = 'Continuar escuchando en YouTube';
      notice.hidden = false;
    }

    try {
      await loadAPI();
      if (ticket !== serial || !dialog.open) return;
      const iframe = document.createElement('iframe');
      iframe.id = 'youtube-preview-' + ticket;
      iframe.title = 'Vista previa: ' + (options.title || 'Sesión de Daviz Garzia');
      iframe.allow = 'encrypted-media; fullscreen; picture-in-picture';
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      iframe.src = 'https://www.youtube-nocookie.com/embed/' + ident + '?enablejsapi=1&playsinline=1&end=' + PREVIEW_SECONDS + '&origin=' + encodeURIComponent(window.location.origin);
      shell.querySelector('.youtube-preview-mount').replaceWith(iframe);
      activePlayer = new window.YT.Player(iframe, {
        events: {
          onReady(event) {
            if (ticket !== serial) return;
            const iframe = event.target.getIframe();
            iframe.title = 'Vista previa: ' + (options.title || 'Sesión de Daviz Garzia');
            iframe.referrerPolicy = 'strict-origin-when-cross-origin';
          },
          onStateChange(event) {
            if (ticket !== serial) return;
            clearPoll();
            if (event.data === 0) finishPreview();
            if (event.data === 1 && !finished) {
              poll = window.setInterval(() => {
                try { if (event.target.getCurrentTime() >= PREVIEW_SECONDS) finishPreview(); } catch (_) {}
              }, 250);
            }
          },
          onError(event) {
            notice.dataset.youtubeError = String(event.data);
            clearPoll();
            notice.querySelector('h3').textContent = 'Escucha la sesión en YouTube';
            notice.querySelector('p').textContent = 'La vista previa no está disponible en este navegador.';
            notice.hidden = false;
          }
        }
      });
    } catch (_) {
      if (ticket !== serial || !dialog.open) return;
      notice.querySelector('h3').textContent = 'Escucha la sesión en YouTube';
      notice.querySelector('p').textContent = 'No se ha podido cargar la vista previa. Puedes abrir el vídeo completo.';
      notice.hidden = false;
    }
  }
  window.DGYouTubePreview = { open };
}());
