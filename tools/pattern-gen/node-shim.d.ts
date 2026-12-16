// Minimal Node typings for the generator CLI (@types/node is not an allowed dependency).
declare const process: {
  argv: string[];
  exit(code?: number): never;
};
declare module 'node:fs' {
  export function writeFileSync(path: string | URL, data: string): void;
  export function readFileSync(path: string | URL, encoding: 'utf8'): string;
}
declare module 'node:module' {
  export function createRequire(path: string | URL): (id: string) => any;
}
declare module 'node:fs' {
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void;
}
