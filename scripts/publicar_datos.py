"""Reutiliza datos públicos de ejecuciones exitosas de la rama principal."""
import argparse
import io
import json
import re
import subprocess
import zipfile
from pathlib import Path
from urllib.parse import urlparse

from live_content import ROOT, load, write_releases, write_videos

DATASETS = {
    'tracks': ('update-metrics.yml', 7),
    'videos': ('update-youtube.yml', 8),
}
EVENTS = {'schedule', 'workflow_dispatch'}
MAX_BYTES = 64_000
MEMBER = 'datos.json'


def api(endpoint):
    return subprocess.run(['gh', 'api', endpoint], check=True, stdout=subprocess.PIPE).stdout


def validar_enlace(valor, hosts):
    if not isinstance(valor, str) or len(valor) > 1024:
        raise ValueError('Enlace público inválido')
    url = urlparse(valor)
    if url.scheme != 'https' or url.netloc not in hosts:
        raise ValueError('Origen de enlace público no autorizado')
    return valor


def validar_datos(clave, datos):
    _, maximo = DATASETS[clave]
    if not isinstance(datos, list) or not 1 <= len(datos) <= maximo:
        raise ValueError('Cantidad de elementos inválida')

    resultado = []
    for entrada in datos:
        if not isinstance(entrada, dict):
            raise ValueError('Formato de elemento inválido')
        titulo = entrada.get('title')
        if not isinstance(titulo, str) or not 1 <= len(titulo) <= 500:
            raise ValueError('Título de elemento inválido')
        if clave == 'tracks':
            url = validar_enlace(entrada.get('url'), {'open.spotify.com'})
            image = validar_enlace(entrada.get('image'), {'i.scdn.co', 'image-cdn-ak.spotifycdn.com', 'mosaic.scdn.co'})
            year = entrada.get('year', '')
            if not isinstance(year, str) or not re.fullmatch(r'(?:[0-9]{4})?', year):
                raise ValueError('Año de publicación inválido')
            pieza = dict(title=titulo, url=url, image=image, year=year)
            if 'apple' in entrada:
                pieza['apple'] = validar_enlace(entrada['apple'], {'music.apple.com'})
        else:
            url = validar_enlace(entrada.get('url'), {'www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com'})
            image = validar_enlace(entrada.get('image'), {'i.ytimg.com', 'img.youtube.com'})
            pieza = dict(title=titulo, url=url, image=image)
            for campo in ('channel', 'published'):
                if campo in entrada:
                    valor = entrada[campo]
                    if not isinstance(valor, str) or len(valor) > 100:
                        raise ValueError('Metadato de sesión inválido')
                    pieza[campo] = valor
        resultado.append(pieza)
    return resultado


def leer_zip(clave, blob):
    if len(blob) > MAX_BYTES:
        raise ValueError('Artefacto público demasiado grande')
    with zipfile.ZipFile(io.BytesIO(blob)) as archive:
        files = archive.infolist()
        if len(files) != 1 or files[0].filename != MEMBER or files[0].file_size > MAX_BYTES:
            raise ValueError('El artefacto debe contener únicamente datos.json')
        return validar_datos(clave, json.loads(archive.read(files[0])))


def ultimos_datos(repo, rama, clave, consultar=api):
    workflow, _ = DATASETS[clave]
    endpoint = f'repos/{repo}/actions'
    runs = json.loads(consultar(f'{endpoint}/workflows/{workflow}/runs?branch={rama}&status=success&per_page=5'))
    for run in runs['workflow_runs']:
        if (run['head_branch'] != rama or run['event'] not in EVENTS
                or (run.get('head_repository') or {}).get('full_name', '').lower() != repo.lower()):
            continue
        artifacts = json.loads(consultar(f"{endpoint}/runs/{run['id']}/artifacts?name={clave}-publicos"))
        for artifact in artifacts['artifacts']:
            if artifact['name'] == f'{clave}-publicos' and not artifact['expired']:
                datos = leer_zip(clave, consultar(f"{endpoint}/artifacts/{artifact['id']}/zip"))
                print(f"{clave}: datos de la ejecución {run['id']}", flush=True)
                return datos
    print(f'{clave}: se conservan los datos incluidos en el código', flush=True)
    return None


def incorporar(data, clave, elementos):
    if elementos is None:
        return
    if clave == 'tracks':
        apple = {t['url']: t['apple'] for t in data['tracks'] if t.get('apple')}
        for track in elementos:
            if track['url'] in apple:
                track['apple'] = apple[track['url']]
    data[clave] = elementos


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('operacion', choices=['guardar', 'preparar', 'renderizar'])
    parser.add_argument('--repo')
    parser.add_argument('--rama', default='main')
    parser.add_argument('--clave', choices=DATASETS)
    parser.add_argument('--salida', type=Path)
    args = parser.parse_args()
    data = load()
    if args.operacion == 'guardar':
        if not args.clave or args.salida is None:
            parser.error('guardar requiere --clave y --salida')
        elementos = validar_datos(args.clave, data[args.clave])
        args.salida.write_text(json.dumps(elementos, ensure_ascii=False), encoding='utf-8')
        return
    if not args.repo or (args.operacion == 'preparar' and not args.clave):
        parser.error('preparar requiere --repo y --clave, y renderizar requiere --repo')
    activos = set()
    for clave in ([args.clave] if args.operacion == 'preparar' else DATASETS):
        elementos = ultimos_datos(args.repo, args.rama, clave)
        if elementos is not None:
            incorporar(data, clave, elementos)
            activos.add(clave)
    if args.operacion == 'preparar':
        (ROOT / 'content.json').write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
    else:
        if 'tracks' in activos:
            write_releases(data)
        if 'videos' in activos:
            write_videos(data)


if __name__ == '__main__':
    main()
