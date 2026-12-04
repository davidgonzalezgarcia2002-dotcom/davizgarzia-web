"""Copia únicamente los archivos públicos versionados al artefacto de Pages."""
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def exportar(destino):
    destino.mkdir(parents=True, exist_ok=False)
    archivos = subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT).split(b'\0')
    for entrada in filter(None, archivos):
        archivo = Path(entrada.decode('utf-8'))
        if archivo.parts[0] == 'scripts' or any(p.startswith('.') for p in archivo.parts):
            continue
        origen = ROOT / archivo
        if not origen.is_file() or origen.is_symlink():
            raise ValueError(f'Archivo de la web inválido: {archivo}')
        salida = destino / archivo
        salida.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(origen, salida)
    for nombre in ('index.html', 'shows.html', 'agenda-oficial.js', 'CNAME', 'content.json'):
        if not (destino / nombre).is_file():
            raise ValueError(f'Falta el recurso público {nombre}')


if __name__ == '__main__':
    exportar(Path(sys.argv[1]))
