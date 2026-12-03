/**
 * PDF del informe para familias con el diseño aprobado por Jose (24/11 – 02/12/2026):
 * cabecera oscura con brillo verde, logo en recuadro blanco, línea rosa, KPIs,
 * asistencia por jornada, objetivos técnicos, valoración, próximo reto, firma
 * «Equipo Mítico Club» y recuadro «Por si os interesa» con WhatsApp de Raquel.
 *
 * Se escribe el PDF a mano (como simplePdf), sin librerías: una página A4 vectorial.
 * Los degradados son «sombreados» PDF opacos: se ven igual en cualquier visor
 * (los degradados con transparencia desaparecían al descargar, 24/11).
 * Tipografía Helvetica (la estándar de los PDF); los símbolos ✓ y ✕ se dibujan.
 */
import { anchoTexto, codificarWinAnsi, partirEnLineas } from '../billing/simplePdf';
import type { InformeFamilia } from '../../core/evaluations/familyReport';

export type LogoJpeg = { bytes: Uint8Array; ancho: number; alto: number };

const MM = 72 / 25.4;
const W = 595.28;
const H = 841.89;
const X0 = 16 * MM;
const CW = W - 2 * X0;

type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const C = {
  oscuro: hex('#0F1216'),
  ink: hex('#111418'),
  muted: hex('#6B7280'),
  line: hex('#E8EAED'),
  soft: hex('#F5F6F8'),
  verde: hex('#7CC142'),
  verdeD: hex('#3E7D1E'),
  verdeClaro: hex('#D6EBC6'),
  rosa: hex('#E56FAC'),
  blanco: hex('#FFFFFF'),
};

export const WHATSAPP_RAQUEL = '34680826481';

function n(v: number) {
  return (Math.round(v * 100) / 100).toString();
}
function col([r, g, b]: RGB) {
  return `${n(r / 255)} ${n(g / 255)} ${n(b / 255)}`;
}
function literal(texto: string) {
  let s = '';
  for (const byte of codificarWinAnsi(texto)) {
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) s += `\\${String.fromCharCode(byte)}`;
    else if (byte < 32 || byte > 126) s += `\\${byte.toString(8).padStart(3, '0')}`;
    else s += String.fromCharCode(byte);
  }
  return `(${s})`;
}
function mezcla(a: RGB, b: RGB, t: number): RGB {
  return [a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t, a[2] * (1 - t) + b[2] * t];
}

/** Lienzo con coordenadas desde arriba (y crece hacia abajo), en puntos. */
class Lienzo {
  ops: string[] = [];
  enlaces: { x: number; y: number; w: number; h: number; url: string }[] = [];
  /** Borde superior del recuadro de Ocio (para colocar su brillo rosa). */
  ocioY = 0;
  Y(y: number) {
    return H - y;
  }
  rect(x: number, y: number, w: number, h: number, relleno: RGB) {
    this.ops.push(`${col(relleno)} rg ${n(x)} ${n(this.Y(y + h))} ${n(w)} ${n(h)} re f`);
  }
  private rutaRedonda(x: number, y: number, w: number, h: number, r: number) {
    const k = 0.5523 * r;
    const t = this.Y(y);
    const b = this.Y(y + h);
    const R = x + w;
    return [
      `${n(x + r)} ${n(t)} m`,
      `${n(R - r)} ${n(t)} l`,
      `${n(R - r + k)} ${n(t)} ${n(R)} ${n(t - r + k)} ${n(R)} ${n(t - r)} c`,
      `${n(R)} ${n(b + r)} l`,
      `${n(R)} ${n(b + r - k)} ${n(R - r + k)} ${n(b)} ${n(R - r)} ${n(b)} c`,
      `${n(x + r)} ${n(b)} l`,
      `${n(x + r - k)} ${n(b)} ${n(x)} ${n(b + r - k)} ${n(x)} ${n(b + r)} c`,
      `${n(x)} ${n(t - r)} l`,
      `${n(x)} ${n(t - r + k)} ${n(x + r - k)} ${n(t)} ${n(x + r)} ${n(t)} c h`,
    ].join(' ');
  }
  redondo(x: number, y: number, w: number, h: number, r: number, relleno: RGB | null, borde?: RGB, grosor = 0.75) {
    r = Math.min(r, w / 2, h / 2);
    const ruta = this.rutaRedonda(x, y, w, h, r);
    if (relleno && borde) this.ops.push(`${col(relleno)} rg ${col(borde)} RG ${n(grosor)} w ${ruta} B`);
    else if (relleno) this.ops.push(`${col(relleno)} rg ${ruta} f`);
    else if (borde) this.ops.push(`${col(borde)} RG ${n(grosor)} w ${ruta} S`);
  }
  /** Rellena con un sombreado (degradado) recortado a un rectángulo redondeado. */
  sombreado(x: number, y: number, w: number, h: number, r: number, nombre: string) {
    const ruta = r > 0 ? this.rutaRedonda(x, y, w, h, Math.min(r, w / 2, h / 2)) : `${n(x)} ${n(this.Y(y + h))} ${n(w)} ${n(h)} re`;
    this.ops.push(`q ${ruta} W n /${nombre} sh Q`);
  }
  circulo(cx: number, cy: number, r: number, relleno: RGB | null, borde?: RGB, grosor = 1, discontinuo = false) {
    const k = 0.5523 * r;
    const Y = this.Y(cy);
    const ruta = [
      `${n(cx + r)} ${n(Y)} m`,
      `${n(cx + r)} ${n(Y + k)} ${n(cx + k)} ${n(Y + r)} ${n(cx)} ${n(Y + r)} c`,
      `${n(cx - k)} ${n(Y + r)} ${n(cx - r)} ${n(Y + k)} ${n(cx - r)} ${n(Y)} c`,
      `${n(cx - r)} ${n(Y - k)} ${n(cx - k)} ${n(Y - r)} ${n(cx)} ${n(Y - r)} c`,
      `${n(cx + k)} ${n(Y - r)} ${n(cx + r)} ${n(Y - k)} ${n(cx + r)} ${n(Y)} c h`,
    ].join(' ');
    const dash = discontinuo ? '[1.6 1.4] 0 d ' : '';
    if (relleno && borde) this.ops.push(`q ${dash}${col(relleno)} rg ${col(borde)} RG ${n(grosor)} w ${ruta} B Q`);
    else if (relleno) this.ops.push(`${col(relleno)} rg ${ruta} f`);
    else if (borde) this.ops.push(`q ${dash}${col(borde)} RG ${n(grosor)} w ${ruta} S Q`);
  }
  linea(x1: number, y1: number, x2: number, y2: number, color: RGB, grosor = 0.75) {
    this.ops.push(`${col(color)} RG ${n(grosor)} w 1 J ${n(x1)} ${n(this.Y(y1))} m ${n(x2)} ${n(this.Y(y2))} l S 0 J`);
  }
  /** Polilínea (para dibujar ✓ y ✕). */
  trazo(puntos: [number, number][], color: RGB, grosor: number) {
    const [p0, ...resto] = puntos;
    this.ops.push(
      `q ${col(color)} RG ${n(grosor)} w 1 J 1 j ${n(p0[0])} ${n(this.Y(p0[1]))} m ${resto.map(([x, y]) => `${n(x)} ${n(this.Y(y))} l`).join(' ')} S Q`
    );
  }
  texto(x: number, base: number, t: string, tam: number, color: RGB, negrita = false, espaciado = 0) {
    if (!t) return;
    const tc = espaciado ? `${n(espaciado)} Tc ` : '';
    this.ops.push(`BT /${negrita ? 'F2' : 'F1'} ${n(tam)} Tf ${tc}${col(color)} rg ${n(x)} ${n(this.Y(base))} Td ${literal(t)} Tj ${espaciado ? '0 Tc ' : ''}ET`);
  }
  imagen(nombre: string, x: number, y: number, w: number, h: number, recorteRadio = 0) {
    const clip = recorteRadio ? `${this.rutaRedonda(x, y, w, h, recorteRadio)} W n ` : '';
    this.ops.push(`q ${clip}${n(w)} 0 0 ${n(h)} ${n(x)} ${n(this.Y(y + h))} cm /${nombre} Do Q`);
  }
}

function ancho(t: string, tam: number, negrita = false, espaciado = 0) {
  return anchoTexto(t, tam, negrita) + espaciado * [...t].length;
}

/** Reduce la letra hasta que el texto quepa en el ancho dado. */
function tamQueCabe(t: string, tam: number, max: number, negrita: boolean, minimo: number) {
  let s = tam;
  while (s > minimo && ancho(t, s, negrita) > max) s -= 0.5;
  return s;
}

function lineasDe(texto: string, tam: number, max: number, negrita = false) {
  const lineas: string[] = [];
  for (const parrafo of String(texto || '').split(/\n+/)) {
    const p = parrafo.trim();
    if (!p) continue;
    // 03/12: una línea en blanco entre párrafos (los informes de Ocio llevan dos).
    if (lineas.length) lineas.push('');
    for (const l of partirEnLineas([{ text: p, bold: negrita }], tam, max)) lineas.push(l.map((s) => s.text).join(''));
  }
  return lineas;
}

function cabeceraSeccion(c: Lienzo, y: number, titulo: string) {
  c.redondo(X0, y + 1.2, 2.5 * MM, 2.5 * MM, 1 * MM, C.verde);
  c.texto(X0 + 5 * MM, y + 7.4, titulo.toUpperCase(), 8, C.muted, true, 1.28);
  return y + 12 + 3 * MM;
}

function urlWhatsappRaquel(nombrePila: string) {
  const texto = `Hola Raquel, me gustaría información sobre los intensivos y Mítico Ocio para ${nombrePila || 'mi hijo/a'}.`;
  // (el mismo texto vale para Ocio y Baby: Raquel informa de todo)
  return `https://wa.me/${WHATSAPP_RAQUEL}?text=${encodeURIComponent(texto)}`;
}

/** Pinta el cuerpo (todo menos cabecera y pie). Devuelve hasta dónde llega. `e` = escala de los textos largos. */
function cuerpo(c: Lienzo, inf: InformeFamilia, e: number) {
  let y = 50 * MM + 7 * MM;

  // KPIs
  const gap = 3 * MM;
  const kw = (CW - 3 * gap) / 4;
  const kh = 19.5 * MM;
  inf.kpis.slice(0, 4).forEach((k, i) => {
    const x = X0 + i * (kw + gap);
    c.redondo(x, y, kw, kh, 4 * MM, C.soft);
    const largo = !k.sufijo && k.valor.length > 7;
    const tam = largo ? tamQueCabe(k.valor, 13, kw - 8 * MM, true, 8) : 19;
    const base = y + 4 * MM + (largo ? 15 : 17);
    c.texto(x + 4 * MM, base, k.valor, tam, C.ink, true);
    if (k.sufijo) c.texto(x + 4 * MM + ancho(k.valor, tam, true) + 1, base, k.sufijo, 11, C.muted, true);
    c.texto(x + 4 * MM, y + kh - 4.6 * MM, k.etiqueta.toUpperCase(), 7.5, C.muted, true, 0.6);
  });
  y += kh + 5 * MM;

  // Asistencia por jornada
  if (inf.dias.length) {
    y = cabeceraSeccion(c, y, 'Asistencia por jornada');
    const nd = inf.dias.length;
    const cwCol = CW / nd;
    const r = 3.2 * MM;
    const cy = y + r;
    const chico = cwCol < 62 ? 0.85 : 1;
    if (nd > 1) c.linea(X0 + cwCol / 2, cy, X0 + CW - cwCol / 2, cy, C.verdeClaro, 1.4);
    inf.dias.forEach((d, i) => {
      const cx = X0 + cwCol * (i + 0.5);
      if (d.asistio === true) {
        c.circulo(cx, cy, r, C.verde, C.verde, 1.4);
        c.trazo([[cx - 3.6, cy + 0.2], [cx - 1, cy + 2.7], [cx + 3.8, cy - 2.6]], C.blanco, 1.6);
      } else if (d.asistio === false) {
        c.circulo(cx, cy, r, C.blanco, hex('#E8A0A0'), 1.4);
        c.trazo([[cx - 2.6, cy - 2.6], [cx + 2.6, cy + 2.6]], hex('#C0504D'), 1.5);
        c.trazo([[cx - 2.6, cy + 2.6], [cx + 2.6, cy - 2.6]], hex('#C0504D'), 1.5);
      } else {
        c.circulo(cx, cy, r, C.blanco, hex('#D1D5DB'), 1.2, true);
      }
      const centrado = (t: string, base: number, tam: number, color: RGB, negrita: boolean, esp = 0) =>
        c.texto(cx - ancho(t, tam, negrita, esp) / 2, base, t, tam, color, negrita, esp);
      const yt = y + 2 * r + 1.6 * MM;
      const gris = hex('#9CA3AF');
      centrado(`JORNADA ${d.jornada}`, yt + 7, 7 * chico, C.muted, true, 0.7 * chico);
      centrado(d.etiqueta, yt + 19.5, 9.5 * chico, d.asistio === null ? gris : C.ink, true);
      const estado = d.asistio === true ? 'Asistió' : d.asistio === false ? 'No asistió' : 'Pendiente';
      centrado(estado, yt + 31, 8 * chico, d.asistio === true ? C.verdeD : d.asistio === false ? C.muted : gris, d.asistio === true);
    });
    y += 2 * r + 1.6 * MM + 36 + 4 * MM;
  }

  // Objetivos técnicos
  if (inf.objetivos.length || inf.faseTecnica) {
    y = cabeceraSeccion(c, y, 'Objetivos técnicos');
    if (inf.faseTecnica) {
      const pre = 'Fase técnica trabajada: ';
      c.texto(X0, y + 6, pre, 9, C.muted);
      c.texto(X0 + ancho(pre, 9), y + 6, inf.faseTecnica, 9, C.ink, true);
      y += 13.5 + 0.5 * MM;
    }
    const tam = 10 * e;
    inf.objetivos.forEach((o, i) => {
      const lineas = lineasDe(o.texto, tam, CW - 36 * MM);
      const alto = 2 * 1.7 * MM + lineas.length * tam * 1.45;
      lineas.forEach((l, j) => c.texto(X0, y + 1.7 * MM + tam * 1.05 + j * tam * 1.45, l, tam, C.ink));
      const etiqueta = o.estado === 'conseguido' ? 'Conseguido' : 'En progreso';
      const pw = ancho(etiqueta, 7.5, true) + 6 * MM;
      const ph = 15;
      const px = X0 + CW - pw;
      const py = y + (alto - ph) / 2;
      c.redondo(px, py, pw, ph, ph / 2, o.estado === 'conseguido' ? hex('#E3F3D6') : hex('#FFF1CC'));
      c.texto(px + 3 * MM, py + 10.2, etiqueta, 7.5, o.estado === 'conseguido' ? hex('#2F6B12') : hex('#8A5A00'), true);
      y += alto;
      if (i < inf.objetivos.length - 1) c.linea(X0, y, X0 + CW, y, C.line, 0.75);
    });
    y += 4 * MM;
  }

  // Valoración + reto + cierre
  y = cabeceraSeccion(c, y, 'Valoración del equipo técnico');
  const tv = 10 * e;
  const lv = lineasDe(inf.valoracion || '—', tv, CW - 12 * MM);
  const hv = 8 * MM + lv.length * tv * 1.5;
  c.redondo(X0, y, CW, hv, 4 * MM, C.soft);
  c.redondo(X0, y + 4 * MM, 1 * MM, hv - 8 * MM, 0.5 * MM, C.verde);
  lv.forEach((l, j) => c.texto(X0 + 6 * MM, y + 4 * MM + tv * 1.08 + j * tv * 1.5, l, tv, C.ink));
  y += hv;

  if (inf.reto && (inf.reto.titulo || inf.reto.texto)) {
    y += 3 * MM;
    const tr = 9.5 * e;
    const titulo = `Su próximo reto${inf.reto.titulo ? ` · ${inf.reto.titulo}` : ''}`;
    const lt = lineasDe(titulo, tr, CW - 12 * MM, true);
    const lr = lineasDe(inf.reto.texto, tr, CW - 12 * MM);
    const hr = 7 * MM + (lt.length + lr.length) * tr * 1.5 + 0.8 * MM;
    c.redondo(X0, y, CW, hr, 4 * MM, hex('#F7FBF3'), C.verdeClaro, 0.75);
    let yy = y + 3.5 * MM + tr * 1.08;
    lt.forEach((l) => {
      c.texto(X0 + 6 * MM, yy, l, tr, C.verdeD, true);
      yy += tr * 1.5;
    });
    yy += 0.8 * MM;
    lr.forEach((l) => {
      c.texto(X0 + 6 * MM, yy, l, tr, hex('#374151'));
      yy += tr * 1.5;
    });
    y += hr;
  }

  y += 3 * MM;
  const cierre = 'Gracias por confiar en nosotros. Cualquier cosa que necesitéis, aquí estamos. Un saludo,';
  const lc = lineasDe(cierre, 10, CW);
  lc.forEach((l, j) => c.texto(X0, y + 10.5 + j * 15, l, 10, C.ink));
  y += lc.length * 15 + 2 * MM;
  c.texto(X0, y + 11, 'Equipo Mítico Club', 11, C.ink, true);
  y += 15;

  // Por si os interesa (Ocio + Raquel)
  y += 4 * MM;
  const bw = 58 * MM;
  const bh = 17.5 * MM;
  const pad = 3.5 * MM;
  const txtW = CW - 5 * MM - 4 * MM - bw - 5 * MM;
  const tamO = 8.8;
  // 03/12: en Ocio no se le ofrece Ocio (ya está); en Baby, Ocio e intensivos.
  const runs =
    inf.promo === 'ocio'
      ? [
          { text: 'Durante la temporada también tenemos ', bold: false },
          { text: 'intensivos', bold: true },
          { text: ' de cuatro jornadas para dar un empujón a su técnica.', bold: false },
        ]
      : inf.promo === 'baby'
        ? [
            { text: 'Cuando quiera dar el siguiente paso, tenemos ', bold: false },
            { text: 'Mítico Ocio', bold: true },
            { text: ', nuestro curso con un día fijo a la semana (jueves, sábado o domingo), y ', bold: false },
            { text: 'intensivos', bold: true },
            { text: ' durante la temporada.', bold: false },
          ]
        : [
            { text: 'Durante la temporada tenemos ', bold: false },
            { text: 'más intensivos', bold: true },
            { text: ' y también ', bold: false },
            { text: 'Mítico Ocio', bold: true },
            { text: ', nuestro curso con un día fijo a la semana (jueves, sábado o domingo).', bold: false },
          ];
  const lo = partirEnLineas(runs, tamO, txtW);
  const altoTxt = 10 + lo.length * tamO * 1.45;
  const ho = Math.max(bh, altoTxt) + 2 * pad;
  c.ocioY = y;
  c.sombreado(X0, y, CW, ho, 4 * MM, 'SHOCIO');
  const ty = y + (ho - altoTxt) / 2;
  c.texto(X0 + 5 * MM, ty + 6, 'POR SI OS INTERESA', 7, C.verde, true, 0.98);
  lo.forEach((linea, j) => {
    let x = X0 + 5 * MM;
    for (const s of linea) {
      c.texto(x, ty + 10 + tamO * 1.1 + j * tamO * 1.45, s.text, tamO, s.bold ? C.blanco : hex('#D1D5DB'), s.bold);
      x += anchoTexto(s.text, tamO, s.bold);
    }
  });
  const bx = X0 + CW - 4 * MM - bw;
  const by = y + (ho - bh) / 2;
  c.redondo(bx, by, bw, bh, bh / 2, hex('#25D366'));
  const icx = bx + 4 * MM + 3 * MM;
  const icy = by + bh / 2;
  c.circulo(icx, icy, 3 * MM, C.blanco);
  // auricular sencillo dentro del círculo
  c.trazo([[icx - 2.4, icy - 2.2], [icx - 1.2, icy + 1.4], [icx + 2.4, icy + 2.6]], hex('#25D366'), 1.6);
  const tx = icx + 3 * MM + 2.5 * MM;
  c.texto(tx, by + 6 + 8, 'Más información', 9, hex('#062A13'), true);
  c.texto(tx, by + 6 + 8 + 11.5, 'Raquel Rodríguez', 7.3, hex('#0B3D1C'));
  c.texto(tx, by + 6 + 8 + 22, 'WhatsApp · +34 680 82 64 81', 7.3, hex('#0B3D1C'));
  c.enlaces.push({ x: bx, y: by, w: bw, h: bh, url: urlWhatsappRaquel(inf.nombrePila) });
  y += ho;
  return y;
}

function cabecera(c: Lienzo, inf: InformeFamilia, conLogo: boolean) {
  const hh = 50 * MM;
  c.rect(0, 0, W, hh, C.oscuro);
  c.sombreado(0, 0, W, hh - 1.2 * MM, 0, 'SHCAB');
  c.sombreado(0, hh - 1.2 * MM, W, 1.2 * MM, 0, 'SHLINEA');
  const ly = 13 * MM;
  const lado = 25 * MM;
  c.redondo(X0, ly, lado, lado, 6 * MM, C.blanco);
  if (conLogo) c.imagen('LOGO', X0, ly, lado, lado, 6 * MM);
  const tx = X0 + lado + 7 * MM;
  const maxW = W - tx - 12 * MM;
  const eyebrow = `MÍTICO CLUB · ${inf.modalidad}`.toUpperCase();
  const tamE = tamQueCabe(eyebrow, 7.5, maxW - 1.35 * eyebrow.length, true, 6);
  c.texto(tx, ly + 13, eyebrow, tamE, C.verde, true, 1.35);
  const tamN = tamQueCabe(inf.nombre, 25, maxW, true, 15);
  c.texto(tx, ly + 13 + 6 + tamN * 0.95, inf.nombre, tamN, C.blanco, true);
  c.texto(tx, ly + 13 + 6 + tamN * 0.95 + 18, inf.periodo, 9, hex('#C9CED6'));
}

function pie(c: Lienzo, inf: InformeFamilia) {
  const y = H - 7 * MM - 15;
  c.linea(X0, y, X0 + CW, y, C.line, 0.75);
  const gris = hex('#9CA3AF');
  c.texto(X0, y + 3 * MM + 7, 'Mítico Club · Informe de seguimiento', 7.5, gris);
  c.texto(X0 + CW - ancho(inf.modalidad, 7.5), y + 3 * MM + 7, inf.modalidad, 7.5, gris);
  return y;
}

/** Sombreado radial opaco: color `centro` en (cx,cy) que se funde a `fondo` a la distancia r (coordenadas desde arriba). */
function radial(cx: number, cy: number, r: number, centro: RGB, fondo: RGB) {
  return `<< /ShadingType 3 /ColorSpace /DeviceRGB /Coords [${n(cx)} ${n(H - cy)} 0 ${n(cx)} ${n(H - cy)} ${n(r)}] /Function << /FunctionType 2 /Domain [0 1] /C0 [${col(centro)}] /C1 [${col(fondo)}] /N 1 >> /Extend [true true] >>`;
}

/**
 * Genera el PDF (A4, una página). Si el texto es largo, reduce un poco la letra de
 * los textos largos para que todo quepa en una sola hoja.
 */
export function generarPdfInformeFamilia(inf: InformeFamilia, logo?: LogoJpeg | null): Uint8Array {
  let c = new Lienzo();
  for (const escala of [1, 0.95, 0.9, 0.85, 0.8]) {
    c = new Lienzo();
    cabecera(c, inf, Boolean(logo));
    const limite = pie(c, inf) - 3 * MM;
    const fin = cuerpo(c, inf, escala);
    if (fin <= limite) break;
  }

  // Sombreados (mismas proporciones que los fondos aprobados del 24/11).
  const hh = 50 * MM;
  const brilloCab = mezcla(C.oscuro, C.verde, 0.45);
  const shCab = radial((1850 / 2100) * W, (50 / 460) * hh, 0.65 * (650 / 2100) * W, brilloCab, C.oscuro);
  const yl = H - hh + 0.6 * MM;
  const shLinea = `<< /ShadingType 2 /ColorSpace /DeviceRGB /Coords [0 ${n(yl)} ${n(0.75 * W)} ${n(yl)}] /Function << /FunctionType 2 /Domain [0 1] /C0 [${col(C.rosa)}] /C1 [${col(hex('#161A18'))}] /N 1 >> /Extend [true true] >>`;
  // Recuadro de Ocio: brillo rosa en su esquina superior derecha (fondo_ocio del 24/11).
  const shOcio = radial(X0 + CW * (1760 / 1780), c.ocioY + 12, 0.65 * 520 * (CW / 1780), mezcla(C.oscuro, C.rosa, 0.42), C.oscuro);

  const contenido = c.ops.join('\n');
  const contenidoBytes = new Uint8Array(codificarWinAnsi(contenido));

  const objetos: (string | { dict: string; datos: Uint8Array })[] = [];
  const add = (o: string | { dict: string; datos: Uint8Array }) => {
    objetos.push(o);
    return objetos.length;
  };
  const catalogo = add('');
  const paginas = add('');
  const pagina = add('');
  const fuente = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fuenteN = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const sh1 = add(shCab);
  const sh2 = add(shLinea);
  const sh3 = add(shOcio);
  const imagen = logo
    ? add({
        dict: `<< /Type /XObject /Subtype /Image /Width ${logo.ancho} /Height ${logo.alto} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.bytes.length} >>`,
        datos: logo.bytes,
      })
    : 0;
  const anots = c.enlaces.map((a) =>
    add(
      `<< /Type /Annot /Subtype /Link /Rect [${n(a.x)} ${n(H - a.y - a.h)} ${n(a.x + a.w)} ${n(H - a.y)}] /Border [0 0 0] /A << /S /URI /URI ${literal(a.url)} >> >>`
    )
  );
  const flujo = add({ dict: `<< /Length ${contenidoBytes.length} >>`, datos: contenidoBytes });
  objetos[catalogo - 1] = `<< /Type /Catalog /Pages ${paginas} 0 R >>`;
  objetos[paginas - 1] = `<< /Type /Pages /Kids [${pagina} 0 R] /Count 1 >>`;
  objetos[pagina - 1] =
    `<< /Type /Page /Parent ${paginas} 0 R /MediaBox [0 0 ${n(W)} ${n(H)}] /Contents ${flujo} 0 R ` +
    `/Resources << /Font << /F1 ${fuente} 0 R /F2 ${fuenteN} 0 R >> /Shading << /SHCAB ${sh1} 0 R /SHLINEA ${sh2} 0 R /SHOCIO ${sh3} 0 R >>` +
    `${imagen ? ` /XObject << /LOGO ${imagen} 0 R >>` : ''} >>` +
    `${anots.length ? ` /Annots [${anots.map((a) => `${a} 0 R`).join(' ')}]` : ''} >>`;

  const partes: Uint8Array[] = [];
  let largo = 0;
  const ascii = (s: string) => {
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
    partes.push(b);
    largo += b.length;
  };
  const binario = (b: Uint8Array) => {
    partes.push(b);
    largo += b.length;
  };
  ascii('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const offsets: number[] = [];
  objetos.forEach((o, i) => {
    offsets.push(largo);
    if (typeof o === 'string') ascii(`${i + 1} 0 obj\n${o}\nendobj\n`);
    else {
      ascii(`${i + 1} 0 obj\n${o.dict}\nstream\n`);
      binario(o.datos);
      ascii('\nendstream\nendobj\n');
    }
  });
  const xref = largo;
  ascii(`xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  ascii(`trailer\n<< /Size ${objetos.length + 1} /Root ${catalogo} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const salida = new Uint8Array(largo);
  let p = 0;
  for (const b of partes) {
    salida.set(b, p);
    p += b.length;
  }
  return salida;
}
