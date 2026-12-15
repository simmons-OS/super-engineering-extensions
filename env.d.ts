// The extension runtime provides `console`, but sc.d.ts doesn't declare it.
// Type checking only; the app never loads this file.
declare const console: {
  log(...values: unknown[]): void;
};
