declare module 'pdfmake/build/vfs_fonts' {
  const vfs: Record<string, string>;
  export default vfs;
}
declare module 'pdfmake/build/pdfmake' {
  import type { TDocumentDefinitions } from 'pdfmake/interfaces';

  const pdfMake: {
    addVirtualFileSystem(vfs: Record<string, string>): void;
    createPdf(def: TDocumentDefinitions): { download(nombre: string): Promise<void> | void };
  };
  export default pdfMake;
}
