"""Render público de lanzamientos y sesiones para los workflows existentes."""
import hashlib
import json
import re
from html import escape
from pathlib import Path
from urllib.parse import urlparse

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


def video_cards(videos):
    cards = []
    for video in videos:
        title = escape(video['title'], quote=True)
        url, image = escape(video['url'], quote=True), escape(video['image'], quote=True)
        cards.append(f'<article class="release"><a href="{url}" target="_blank" rel="noopener noreferrer"><img src="{image}" alt="{title}" loading="lazy"><h2>{title}</h2></a><p>Daviz Garzia</p><button class="underlined" data-play="{url}">REPRODUCIR</button></article>')
    return ''.join(cards)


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


def refresh_videos(channels, fetch_videos):
    data = load()
    previous = data.get('videos', [])
    by_id = {}
    succeeded = 0
    for marker, (channel, _) in channels.items():
        try:
            entries = fetch_videos(channel, 3)
        except Exception:
            entries = []
        if entries:
            succeeded += 1
            for entry in entries:
                ident = entry['id']
                if not re.fullmatch(r'[A-Za-z0-9_-]{11}', ident):
                    continue
                by_id[ident] = {'title': entry['titulo'], 'url': f'https://www.youtube.com/watch?v={ident}', 'image': f'https://i.ytimg.com/vi/{ident}/hqdefault.jpg', 'channel': channel, 'published': entry['fecha'].isoformat()}
        else:
            for video in previous:
                if video.get('channel') == channel or not video.get('channel'):
                    ident = video['url'].split('v=')[-1]
                    by_id.setdefault(ident, video)
    if not succeeded or not by_id:
        return False
    videos = sorted(by_id.values(), key=lambda x: x.get('published', ''), reverse=True)[:8]
    path = ROOT / 'radio.html'
    text = patch(path.read_text(encoding='utf-8'), 'AUTO-LIVE-VIDEOS', video_cards(videos))
    data['videos'] = videos
    path.write_text(text, encoding='utf-8')
    (ROOT / 'content.json').write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
    return True
