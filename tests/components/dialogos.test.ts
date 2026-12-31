import { botonDePregunta, partirMensaje } from '../../src/components/dialogos';

function equal(a: unknown, b: unknown, m: string) {
  const x = JSON.stringify(a);
  const y = JSON.stringify(b);
  if (x !== y) throw new Error(`${m}: ${x} !== ${y}`);
}
equal(botonDePregunta('¿Quitar a Ana de este turno?'), { si: 'Quitar', peligro: true }, 'quitar en rojo');
equal(botonDePregunta('¿Seguro que quieres PUBLICAR este grupo? El entrenador podrá verlo.'), { si: 'Publicar', peligro: false }, 'publicar');
equal(botonDePregunta('Ana · C\nGrupo 1\n\n¿Confirmas que quieres añadirlo a este grupo?'), { si: 'Añadir', peligro: false }, 'pronombre fuera');
equal(botonDePregunta('Esto avisará al entrenador. ¿Continuar?'), { si: 'Continuar', peligro: false }, 'continuar');
equal(botonDePregunta('Padres OK\n\n¿Confirmas el cambio de turno?'), { si: 'Confirmar', peligro: false }, 'confirmar');
equal(botonDePregunta('¿Dejar Grupo 1 sin entrenador asignado?'), { si: 'Sí', peligro: false }, 'verbo que solo no dice nada');
equal(botonDePregunta('Confirmación final: se eliminan las respuestas. ¿Continuar?'), { si: 'Continuar', peligro: false }, 'final');
equal(partirMensaje('¿Quitar a Ana?\n\nAtención: se queda vacío.'), { titulo: '¿Quitar a Ana?', resto: 'Atención: se queda vacío.' }, 'párrafos');
equal(partirMensaje('¿Borrar el grupo 1? Se pierden sus reportes.'), { titulo: '¿Borrar el grupo 1?', resto: 'Se pierden sus reportes.' }, 'una línea');
equal(partirMensaje('Enlace copiado.'), { titulo: 'Enlace copiado.', resto: '' }, 'sin resto');
console.log('ok - ventanas de la app');
