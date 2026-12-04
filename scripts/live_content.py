"""Render público de lanzamientos y sesiones para los workflows existentes."""
import hashlib
import json
import re
from html import escape
from pathlib import Path
from urllib.parse import urlparse, parse_qs

ROOT = Path(__file__).resolve().parents[1]


def load():
    return json.loads((ROOT / 'content.json').read_text(encoding='utf-8'))


def safe_url(value):
    return str(value) if urlparse(str(value)).scheme == 'https' else ''


def patch(text, marker, value):
    pattern = rf'<!-- {re.escape(marker)}:START -->[\s\S]*?<!-- {re.escape(marker)}:END -->'
    if not re.search(pattern, text):
        raise ValueError(f'Falta marcador {marker}')
    return re.sub(pattern, lambda _: f'<!-- {marker}:START -->{value}<!-- {marker}:END -->', text)


def release_cards(tracks):
    cards = []
    for i, track in enumerate(tracks):
        title, image = escape(track['title'], quote=True), escape(track['image'], quote=True)
        year = escape(track.get('year', ''), quote=True)
        cards.append(f'<article class="launch-card" data-release-year="{year}"><button data-release="{i}" aria-label="Escuchar {title}"><img src="{image}" alt="{title} · Daviz Garzia" loading="lazy" width="640" height="640"><span class="cover-overlay"><b>{title}</b><span>ESCUCHAR</span></span></button></article>')
    return ''.join(cards)


def release_filters(tracks):
    years = sorted({t.get('year', '') for t in tracks} - {''}, reverse=True)
    return '<button data-year="all" aria-pressed="true">Todos</button>' + ''.join(f'<button data-year="{escape(y)}" aria-pressed="false">{escape(y)}</button>' for y in years)


def video_id(video):
    return parse_qs(urlparse(video.get('url', '')).query).get('v', [''])[0]


def is_session(video):
    title = video.get('title', '')
    if video_id(video) == 'xpeFVN6wjuM':
        return False
    if re.search(r'\b(?:vipremix|remix|bootleg|edit|single)\b', title, re.I):
        return False
    return bool(re.search(r'\b(?:sesi[oó]n|session|set|warmup|mix)\b', title, re.I))


def video_cards(videos):
    curated = {
        'hsoBLgpnz7U': ('BÏBE · Halloween', 'Sesión completa · Reggaeton'),
        'wOBjwHFBaCg': ('Gamoneo · Verano 2026', 'Mix de reggaeton'),
        'aVXYzgiy888': ('La Carpuca · Warmup', 'Reggaeton actual y antiguo'),
    }
    cards = []
    for video in filter(is_session, videos):
        ident = video_id(video)
        if not re.fullmatch(r'[A-Za-z0-9_-]{11}', ident):
            continue
        display, detail = curated.get(ident, (video['title'], 'Sesión DJ · Daviz Garzia'))
        title, detail = escape(display, quote=True), escape(detail, quote=True)
        url, image = escape(video['url'], quote=True), escape(video['image'], quote=True)
        featured = len(cards) == 0
        eyebrow = 'SESIÓN DESTACADA' if featured else 'EN LA CABINA'
        cards.append(f'<article class="session-card{" session-featured" if featured else ""}"><button class="session-thumb" data-play="{url}" aria-label="Reproducir {title}"><img src="{image}" alt="{title} · Daviz Garzia" loading="lazy" width="1280" height="720" data-thumbnail-id="{ident}"><span class="session-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor"/></svg></span><span class="session-watch" aria-hidden="true">REPRODUCIR SESIÓN</span></button><div class="session-info"><p class="eyebrow">{eyebrow}</p><h2>{title}</h2><p>{detail}</p><a class="session-youtube" href="{url}" target="_blank" rel="noopener noreferrer">Ver en YouTube</a></div></article>')
    return ''.join(cards) or '<p>Próximas sesiones por anunciar.</p>'


def write_releases(data):
    version = hashlib.sha256(json.dumps(data['tracks'], ensure_ascii=False).encode()).hexdigest()[:12]
    outputs = {}
    for filename in ['index.html', 'musica.html']:
        text = (ROOT / filename).read_text(encoding='utf-8')
        text = patch(text, 'AUTO-LIVE-RELEASES', release_cards(data['tracks']))
        if filename == 'musica.html':
            text = patch(text, 'AUTO-LIVE-FILTERS', release_filters(data['tracks']))
        text = re.sub(r'(<meta name="content-version" content=")[^"]*(">)', lambda m: m[1]+version+m[2], text)
        outputs[filename] = text
    for filename, text in outputs.items():
        (ROOT / filename).write_text(text, encoding='utf-8')
    (ROOT / 'content.json').write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')


def refresh_releases(albums):
    data = load()
    previous = {t['url']: t for t in data['tracks']}
    tracks = []
    seen = set()
    for album in albums:
        url = safe_url(album.get('external_urls', {}).get('spotify', ''))
        if not url or urlparse(url).hostname != 'open.spotify.com' or url in seen:
            continue
        images = album.get('images', [])
        if not images:
            continue
        image = safe_url(max(images, key=lambda x: x.get('width') or 0)['url'])
        if not image:
            continue
        track = {'title': album['name'], 'url': url, 'image': image, 'year': album.get('release_date', '')[:4]}
        old = previous.get(url, {})
        if safe_url(old.get('apple', '')):
            track['apple'] = old['apple']
        tracks.append(track)
        seen.add(url)
        if len(tracks) == 7:
            break
    if not tracks:
        raise ValueError('Spotify no devolvió lanzamientos válidos; se conserva el catálogo')
    data['tracks'] = tracks
    write_releases(data)


def write_videos(data):
    path = ROOT / 'radio.html'
    text = patch(path.read_text(encoding='utf-8'), 'AUTO-LIVE-VIDEOS', video_cards(data['videos']))
    path.write_text(text, encoding='utf-8')
    (ROOT / 'content.json').write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')


def refresh_videos(channels, fetch_videos):
    data = load()
    previous = data.get('videos', [])
    by_id = {}
    succeeded = 0
    for marker, (channel, _) in channels.items():
        try:
            entries = fetch_videos(channel, 10)
        except Exception:
            entries = []
        entries = [e for e in entries if is_session({'title': e['titulo'], 'url': 'https://www.youtube.com/watch?v='+e['id']})]
        if entries:
            succeeded += 1
            for entry in entries:
                ident = entry['id']
                if not re.fullmatch(r'[A-Za-z0-9_-]{11}', ident):
                    continue
                by_id[ident] = {'title': entry['titulo'], 'url': f'https://www.youtube.com/watch?v={ident}', 'image': f'https://i.ytimg.com/vi/{ident}/maxresdefault.jpg', 'channel': channel, 'published': entry['fecha'].isoformat()}
        else:
            for video in previous:
                if is_session(video) and (video.get('channel') == channel or not video.get('channel')):
                    ident = video['url'].split('v=')[-1]
                    by_id.setdefault(ident, video)
    if not succeeded or not by_id:
        return False
    videos = sorted(by_id.values(), key=lambda x: x.get('published', ''), reverse=True)[:8]
    data['videos'] = videos
    write_videos(data)
    return True
