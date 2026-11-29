/** Where a test tune's part, PDF and click track are kept. */
export const partFile = (id: string, extension: string): URL =>
  new URL(`../parts/${id}${extension}`, import.meta.url);
