// Tipos mínimos de Node que usan algunas pruebas (process, Buffer, node:fs).
// El proyecto no instala @types/node; sin esto la compilación de test:core
// falla y no llega a ejecutar ninguna prueba.
declare module 'node:fs' {
  export function writeFileSync(path: string, data: string | Uint8Array): void;
}
declare const process: {
  env: Record<string, string | undefined>;
  exit(code?: number): never;
};
declare const Buffer: {
  from(data: string | ArrayBuffer | Uint8Array): { toString(encoding?: string): string };
};
