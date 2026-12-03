// Logo del club para el PDF de las familias: el PNG de la app pasado a JPEG
// (el PDF lo inserta tal cual, sin librerías). Se carga una vez por sesión.
import type { LogoJpeg } from './informeFamiliaPdf';

let promesa: Promise<LogoJpeg | null> | null = null;

export function cargarLogoInforme(): Promise<LogoJpeg | null> {
  if (!promesa) {
    promesa = (async () => {
      try {
        const r = await fetch('/logo-cabecera-mitico.png');
        if (!r.ok) return null;
        const bmp = await createImageBitmap(await r.blob());
        const lado = Math.min(512, Math.max(bmp.width, bmp.height));
        const canvas = document.createElement('canvas');
        canvas.width = lado;
        canvas.height = lado;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, lado, lado);
        ctx.drawImage(bmp, 0, 0, lado, lado);
        const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.92));
        if (!blob) return null;
        return { bytes: new Uint8Array(await blob.arrayBuffer()), ancho: lado, alto: lado };
      } catch {
        return null; // sin logo, el PDF sale igual (recuadro blanco)
      }
    })();
  }
  return promesa;
}
