// 31/12/2026 (Jose): menú de la app. Qué apartados ve cada persona, en un solo sitio.

export type DestinoMenu =
  | 'inicio' | 'resumenDia' | 'agenda' | 'ocioGrupos' | 'intensivos'
  | 'entrenadores' | 'disponibilidad' | 'entrenador' | 'reportes' | 'mensajes' | 'bandejaWhatsapp' | 'saludApp'
  | 'alumnos' | 'administracion'
  | 'cobros' | 'analisis' | 'informes' | 'temporadas' | 'usuarios' | 'whatsappDireccion';

export type ApartadoMenu = { destino: DestinoMenu; texto: string; icono: string };
export type GrupoMenu = { id: 'operativa' | 'equipo' | 'gestion' | 'administracion' | 'direccion'; titulo: string; apartados: ApartadoMenu[] };

export type PermisosMenu = {
  esAdministracion: boolean;
  esJefe: boolean;
  veAltas: boolean;
  veDireccion: boolean;
};

const ap = (destino: DestinoMenu, texto: string, icono: string): ApartadoMenu => ({ destino, texto, icono });

export function gruposDelMenu(p: PermisosMenu): GrupoMenu[] {
  const grupos: GrupoMenu[] = [];
  if (!p.esAdministracion) {
    grupos.push({
      id: 'operativa',
      titulo: 'Operativa',
      apartados: [
        ap('inicio', 'Inicio', 'inicio'),
        ap('resumenDia', 'Trabajo en pista', 'pista'),
        ap('agenda', 'Entrenamientos', 'agenda'),
        ap('ocioGrupos', 'Ocio', 'ocio'),
        ap('intensivos', 'Intensivos', 'intensivos'),
      ],
    });
    grupos.push({
      id: 'equipo',
      titulo: 'Equipo',
      apartados: [
        ap('entrenadores', 'Entrenadores', 'entrenadores'),
        ap('disponibilidad', 'Disponibilidad', 'disponibilidad'),
        ap('entrenador', 'Vista entrenador', 'movil'),
        ap('reportes', 'Cierre semanal', 'cierre'),
        ap('mensajes', 'Mensajes internos', 'mensajes'),
        ...(p.esJefe ? [ap('bandejaWhatsapp', 'Bandeja WhatsApp', 'whatsapp'), ap('saludApp', 'Salud de la app', 'salud')] : []),
      ],
    });
    grupos.push({
      id: 'gestion',
      titulo: 'Gestión',
      apartados: [
        ap('alumnos', 'Fichas', 'fichas'),
        ...(p.veAltas ? [ap('administracion', 'Altas / Test', 'altas')] : []),
      ],
    });
  } else if (p.veAltas) {
    grupos.push({ id: 'administracion', titulo: 'Administración', apartados: [ap('administracion', 'Altas / Test de nivel', 'altas')] });
  }
  if (p.veDireccion) {
    grupos.push({
      id: 'direccion',
      titulo: 'Dirección',
      apartados: [
        ap('cobros', 'Cobros', 'cobros'),
        ap('analisis', 'Análisis', 'analisis'),
        ap('informes', 'Informes y listados', 'informes'),
        ap('temporadas', 'Temporadas', 'temporadas'),
        ap('usuarios', 'Accesos equipo', 'accesos'),
        ap('whatsappDireccion', 'WhatsApp', 'whatsapp'),
      ],
    });
  }
  return grupos;
}

const PANTALLAS_OCIO = ['ocioGrupos', 'ocioCambios', 'ocioSemana', 'ocioEvaluaciones'];

/** Ocio tiene varias pantallas por dentro: todas marcan «Ocio». */
export function apartadoActivo(destino: DestinoMenu, pantalla: string): boolean {
  return destino === 'ocioGrupos' ? PANTALLAS_OCIO.includes(pantalla) : destino === pantalla;
}
