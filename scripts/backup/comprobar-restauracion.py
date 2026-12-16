#!/usr/bin/env python3
"""Comprueba la prueba de restauración de la copia nocturna.

Uso: comprobar-restauracion.py data.sql tareas_cron.sql antes.txt despues.txt restaurado.txt

1. Lo que de verdad importa: cada tabla restaurada tiene EXACTAMENTE las filas
   que hay dentro de la copia (data.sql y tareas_cron.sql). Si no, la copia no
   se puede restaurar bien -> error.
2. Comprobación de sentido común contra la base en vivo (recuentos antes y
   después de copiar). Hay tablas que cambian solas cada pocos segundos (por
   ejemplo la cola de AimHarder, que se llena y se vacía cada 30 s), así que un
   desfase pequeño es normal y solo se avisa. Es error solo si la copia trae
   la tabla vacía cuando en vivo tenía filas antes y después.
Solo escribe nombres de tabla en el registro, nunca datos.
"""
import re
import sys

COPY = re.compile(r'^COPY "([^"]+)"\."([^"]+)" .* FROM stdin;$')


def filas_en_copia(data_sql, cron_sql):
    filas, tabla = {}, None
    with open(data_sql, encoding='utf-8', errors='replace') as f:
        for linea in f:
            linea = linea.rstrip('\n')
            if tabla is None:
                m = COPY.match(linea)
                if m:
                    tabla = f'{m.group(1)}.{m.group(2)}'
                    filas.setdefault(tabla, 0)
            elif linea == '\\.':
                tabla = None
            else:
                filas[tabla] += 1  # formato COPY: una fila por línea
    with open(cron_sql, encoding='utf-8') as f:
        # Una instrucción por tarea; el texto de una tarea puede ocupar varias líneas.
        filas['cron.job'] = sum(1 for l in f if l.startswith('select cron.schedule('))
    return filas


def recuentos(ruta):
    with open(ruta, encoding='utf-8') as f:
        return {k: int(v) for k, v in (l.rstrip('\n').rsplit('|', 1) for l in f if '|' in l)}


def main(data_sql, cron_sql, antes_txt, despues_txt, restaurado_txt):
    copia = filas_en_copia(data_sql, cron_sql)
    antes, despues, restaurado = recuentos(antes_txt), recuentos(despues_txt), recuentos(restaurado_txt)
    tablas = sorted(set(antes) | set(despues))

    errores, avisos = [], []
    for t in tablas:
        esperado = copia.get(t, 0)
        if restaurado.get(t) != esperado:
            errores.append(t)  # la copia no se restaura completa
            continue
        vivo = [x for x in (antes.get(t), despues.get(t)) if x is not None]
        lo, hi = min(vivo), max(vivo)
        if esperado == 0 and lo > 0:
            errores.append(t)  # la copia trae vacía una tabla que en vivo tiene filas
        elif not lo <= esperado <= hi:
            avisos.append(t)  # cambió mientras se copiaba: normal en tablas que se mueven solas

    print(f'Prueba de restauración: {len(tablas)} tablas, {sum(copia.get(t, 0) for t in tablas)} filas en la copia.')
    if avisos:
        print(f'::notice::{len(avisos)} tabla(s) cambiaron mientras se hacía la copia (normal): {", ".join(avisos[:10])}')
    if errores:
        print(f'::error::La copia restaurada no cuadra en {len(errores)} tabla(s).')
        for t in errores[:20]:
            print(f'  {t}')
        return 1
    print('Todas las tablas cuadran.')
    return 0


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:6]))
