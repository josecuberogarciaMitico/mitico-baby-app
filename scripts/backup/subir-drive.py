#!/usr/bin/env python3
"""Sube la copia nocturna al Google Drive de Jose, ordenada en carpetas.

Lo lanza .github/workflows/copia-seguridad-nocturna.yml después de
copia-nocturna.sh. Solo usa la biblioteca estándar de Python.

Permiso de Google: «drive.file». Con él este programa solo ve y toca las
carpetas y archivos que ha creado él mismo, nunca el resto del Drive.

Estructura en Drive:
  Mítico · Copias de seguridad/
    1 · Diarias/          copia de cada noche (se quedan las 30 últimas)
    2 · Mensuales/        la primera copia buena de cada mes (no se borran)
    3 · PDFs informes/    los PDF de Supabase Storage, con sus carpetas
    4 · Código/           un ZIP del código al mes (no se borran)
    LÉEME.txt

Variables: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN.
Para los PDF además: SUPABASE_URL, SUPABASE_SECRET_KEY y un listado
(bucket|ruta|tamaño por línea) sacado de storage.objects.
"""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo

RAIZ = 'Mítico · Copias de seguridad'
DIARIAS, MENSUALES, PDFS, CODIGO = '1 · Diarias', '2 · Mensuales', '3 · PDFs informes', '4 · Código'
MANTENER_DIARIAS = 30
CARPETA = 'application/vnd.google-apps.folder'
# Se pueden cambiar solo para pruebas locales con un Drive simulado.
API = os.environ.get('DRIVE_API', 'https://www.googleapis.com/drive/v3')
SUBIDA = os.environ.get('DRIVE_SUBIDA', 'https://www.googleapis.com/upload/drive/v3/files')
TOKEN_URL = os.environ.get('GOOGLE_TOKEN_URL', 'https://oauth2.googleapis.com/token')

LEEME = """Copias de seguridad de Mítico Baby App
=====================================

Esta carpeta la mantiene sola la copia nocturna (GitHub Actions). No hace falta tocar nada.

1 · Diarias      Copia completa de la base de datos de cada noche. Se guardan las 30 últimas.
2 · Mensuales    La primera copia de cada mes. No se borran.
3 · PDFs informes  Los PDF de informes guardados en la app, con sus carpetas.
4 · Código       El código de la app, una vez al mes.

Las copias (.7z) están cifradas. Se abren con Keka (Mac) o 7-Zip (Windows) con la
contraseña de las copias (BACKUP_PASSPHRASE). Sin ella no se pueden abrir.

Restaurar sobrescribe datos: hacerlo siempre con ayuda. Instrucciones técnicas en
scripts/backup/LEEME.md del repositorio.
"""


def log(msg):
    print(f'[drive] {msg}', flush=True)


class Drive:
    def __init__(self):
        self._token = None
        self._caduca = 0

    def token(self):
        if self._token and time.time() < self._caduca - 60:
            return self._token
        datos = urllib.parse.urlencode({
            'client_id': os.environ['GOOGLE_CLIENT_ID'],
            'client_secret': os.environ['GOOGLE_CLIENT_SECRET'],
            'refresh_token': os.environ['GOOGLE_REFRESH_TOKEN'],
            'grant_type': 'refresh_token',
        }).encode()
        try:
            with urllib.request.urlopen(TOKEN_URL, datos, timeout=30) as r:
                res = json.load(r)
        except urllib.error.HTTPError as e:
            cuerpo = e.read().decode(errors='replace')
            if 'invalid_grant' in cuerpo:
                raise SystemExit('::error::Google ha retirado el permiso de Drive. Hay que volver a autorizarlo (GOOGLE_REFRESH_TOKEN).')
            raise SystemExit(f'::error::No se pudo entrar en Google Drive ({e.code}).')
        self._token, self._caduca = res['access_token'], time.time() + int(res.get('expires_in', 3600))
        return self._token

    def peticion(self, metodo, url, cuerpo=None, cabeceras=None, intentos=4):
        for intento in range(intentos):
            req = urllib.request.Request(url, data=cuerpo, method=metodo)
            req.add_header('Authorization', f'Bearer {self.token()}')
            for k, v in (cabeceras or {}).items():
                req.add_header(k, v)
            try:
                with urllib.request.urlopen(req, timeout=120) as r:
                    return r.status, dict(r.headers), r.read()
            except urllib.error.HTTPError as e:
                if e.code in (429, 500, 502, 503, 504) and intento < intentos - 1:
                    time.sleep(2 ** intento * 3)
                    continue
                raise RuntimeError(f'Drive {metodo} {url.split("?")[0]} -> {e.code}: {e.read()[:300]!r}')
            except urllib.error.URLError:
                if intento < intentos - 1:
                    time.sleep(2 ** intento * 3)
                    continue
                raise

    def json(self, metodo, ruta, params=None, cuerpo=None):
        url = f'{API}/{ruta}'
        if params:
            url += '?' + urllib.parse.urlencode(params)
        datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
        _, _, res = self.peticion(metodo, url, datos, {'Content-Type': 'application/json'} if datos else None)
        return json.loads(res) if res else {}

    def listar(self, padre, solo_carpetas=False):
        q = f"'{padre}' in parents and trashed = false"
        if solo_carpetas:
            q += f" and mimeType = '{CARPETA}'"
        archivos, pagina = [], None
        while True:
            params = {'q': q, 'pageSize': 1000, 'fields': 'nextPageToken, files(id, name, size, mimeType, createdTime, webViewLink)'}
            if pagina:
                params['pageToken'] = pagina
            res = self.json('GET', 'files', params)
            archivos += res.get('files', [])
            pagina = res.get('nextPageToken')
            if not pagina:
                return archivos

    def carpeta(self, nombre, padre='root'):
        for f in self.listar(padre, solo_carpetas=True):
            if f['name'] == nombre:
                return f
        log(f'Creo la carpeta «{nombre}»')
        return self.json('POST', 'files', {'fields': 'id, name, webViewLink'},
                         {'name': nombre, 'mimeType': CARPETA, 'parents': [padre]})

    def subir(self, nombre, padre, contenido, tipo='application/octet-stream'):
        meta = json.dumps({'name': nombre, 'parents': [padre]}).encode()
        _, cab, _ = self.peticion('POST', f'{SUBIDA}?uploadType=resumable&fields=id,name,size,webViewLink', meta, {
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Type': tipo,
            'X-Upload-Content-Length': str(len(contenido)),
        })
        destino = cab.get('Location') or cab.get('location')
        _, _, res = self.peticion('PUT', destino, contenido, {'Content-Type': tipo})
        return json.loads(res)

    def copiar(self, archivo_id, nombre, padre):
        return self.json('POST', f'files/{archivo_id}/copy', {'fields': 'id, name, webViewLink'},
                         {'name': nombre, 'parents': [padre]})

    def papelera(self, archivo_id):
        # A la papelera (Google la vacía a los 30 días), no borrado definitivo.
        self.json('PATCH', f'files/{archivo_id}', None, {'trashed': True})


def ruta_carpetas(drive, padre, partes, cache):
    actual = padre
    for parte in partes:
        clave = (actual, parte)
        if clave not in cache:
            cache[clave] = drive.carpeta(parte, actual)['id']
        actual = cache[clave]
    return actual


def subir_pdfs(drive, raiz_pdfs, listado):
    url = os.environ['SUPABASE_URL'].rstrip('/')
    clave = os.environ['SUPABASE_SECRET_KEY']
    cabeceras = {'apikey': clave}
    if not clave.startswith('sb_secret_'):
        cabeceras['Authorization'] = f'Bearer {clave}'
    cache, existentes, nuevos = {}, {}, 0
    total = 0
    for linea in open(listado, encoding='utf-8'):
        linea = linea.rstrip('\n')
        if not linea:
            continue
        bucket, resto = linea.split('|', 1)
        ruta, tamano = resto.rsplit('|', 1)
        total += 1
        partes = [bucket] + ruta.split('/')
        padre = ruta_carpetas(drive, raiz_pdfs, partes[:-1], cache)
        if padre not in existentes:
            existentes[padre] = {(f['name'], f.get('size')) for f in drive.listar(padre)}
        if (partes[-1], tamano) in existentes[padre]:
            continue  # ya está en Drive (mismo nombre y tamaño)
        req = urllib.request.Request(f'{url}/storage/v1/object/{urllib.parse.quote(bucket)}/{urllib.parse.quote(ruta)}', headers=cabeceras)
        with urllib.request.urlopen(req, timeout=120) as r:
            contenido = r.read()
        tipo = 'application/pdf' if ruta.lower().endswith('.pdf') else 'application/octet-stream'
        drive.subir(partes[-1], padre, contenido, tipo)
        existentes[padre].add((partes[-1], str(len(contenido))))
        nuevos += 1
    log(f'PDFs: {total} en la app, {nuevos} nuevos subidos a Drive')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--copia', required=True, help='archivo .7z de esta noche')
    ap.add_argument('--pdfs', help='listado bucket|ruta|tamaño de storage.objects')
    ap.add_argument('--codigo', help='ZIP del código (se sube uno al mes)')
    ap.add_argument('--salida', help='archivo donde escribir enlaces (formato GITHUB_OUTPUT)')
    args = ap.parse_args()

    ahora = datetime.now(ZoneInfo('Europe/Madrid'))
    mes = ahora.strftime('%Y-%m')
    drive = Drive()

    raiz = drive.carpeta(RAIZ)
    if not raiz.get('webViewLink'):
        raiz = drive.json('GET', f"files/{raiz['id']}", {'fields': 'id, name, webViewLink'})
    ids = {n: drive.carpeta(n, raiz['id'])['id'] for n in (DIARIAS, MENSUALES, PDFS, CODIGO)}

    if not any(f['name'] == 'LÉEME.txt' for f in drive.listar(raiz['id'])):
        drive.subir('LÉEME.txt', raiz['id'], LEEME.encode('utf-8'), 'text/plain')

    # 1 · Diarias
    nombre = os.path.basename(args.copia)
    with open(args.copia, 'rb') as f:
        subida = drive.subir(nombre, ids[DIARIAS], f.read(), 'application/x-7z-compressed')
    log(f'Copia subida: {nombre}')
    diarias = sorted((f for f in drive.listar(ids[DIARIAS]) if f['name'].startswith('mitico-copia-')),
                     key=lambda f: f['name'], reverse=True)
    for viejo in diarias[MANTENER_DIARIAS:]:
        drive.papelera(viejo['id'])
        log(f'A la papelera (más de {MANTENER_DIARIAS} días): {viejo["name"]}')

    # 2 · Mensuales: la primera copia buena del mes
    if not any(f['name'].startswith(mes) for f in drive.listar(ids[MENSUALES])):
        drive.copiar(subida['id'], f'{mes} · {nombre}', ids[MENSUALES])
        log(f'Copia mensual de {mes} guardada')

    # 3 · PDFs
    if args.pdfs:
        subir_pdfs(drive, ids[PDFS], args.pdfs)

    # 4 · Código: uno al mes
    if args.codigo and not any(f['name'].startswith(f'mitico-baby-app-{mes}') for f in drive.listar(ids[CODIGO])):
        with open(args.codigo, 'rb') as f:
            drive.subir(f'mitico-baby-app-{mes}.zip', ids[CODIGO], f.read(), 'application/zip')
        log(f'Código de {mes} guardado')

    if args.salida:
        with open(args.salida, 'a', encoding='utf-8') as f:
            f.write(f"enlace_drive={subida.get('webViewLink', '')}\n")
            f.write(f"enlace_carpeta={raiz.get('webViewLink', '')}\n")
    return 0


if __name__ == '__main__':
    sys.exit(main())
