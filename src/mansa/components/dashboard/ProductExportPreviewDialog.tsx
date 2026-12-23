import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  downloadProductExportExcel,
  type ExportSheet,
  type ProductExportTables,
} from "../../utils/productExport";

interface ProductExportPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tables: ProductExportTables;
}

const getSheets = (tables: ProductExportTables): ExportSheet[] => [
  tables.products,
  tables.files,
  tables.chapters,
  tables.anomalies,
];

export function ProductExportPreviewDialog({
  open,
  onOpenChange,
  tables,
}: ProductExportPreviewDialogProps) {
  const [activeSheetName, setActiveSheetName] = useState<ExportSheet["name"]>("Produits");
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const sheets = getSheets(tables);
  const activeSheet = sheets.find((sheet) => sheet.name === activeSheetName) ?? sheets[0];

  useEffect(() => {
    if (open) {
      setActiveSheetName("Produits");
      setDownloadError(null);
    }
  }, [open]);

  const handleDownload = async () => {
    setIsDownloading(true);
    setDownloadError(null);
    try {
      await downloadProductExportExcel(tables);
      onOpenChange(false);
    } catch {
      setDownloadError("Le téléchargement a échoué. Réessayez.");
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] w-[calc(100%-1rem)] max-w-6xl flex-col overflow-hidden border-white/10 bg-[#101114] text-white sm:w-[calc(100%-2rem)]">
        <DialogHeader>
          <DialogTitle className="text-white">Aperçu du tableau</DialogTitle>
        </DialogHeader>

        <div className="mansa-tab-list flex shrink-0 gap-2 overflow-x-auto pb-2" role="tablist" aria-label="Feuilles de l’export">
          {sheets.map((sheet) => (
            <button
              key={sheet.name}
              type="button"
              role="tab"
              aria-selected={activeSheet.name === sheet.name}
              onClick={() => setActiveSheetName(sheet.name)}
              className={`mansa-tab-trigger shrink-0 px-3 py-2 text-xs font-semibold transition-colors ${
                activeSheet.name === sheet.name
                  ? ""
                  : "text-zinc-400 hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              {sheet.name}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-white/10">
          <table className="w-full min-w-[760px] table-auto border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#1a1c21]">
              <tr>
                {activeSheet.headers.map((header) => (
                  <th
                    key={header}
                    scope="col"
                    className="min-w-28 border-b border-white/10 px-3 py-3 font-bold text-zinc-200"
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {activeSheet.rows.length === 0 ? (
                <tr>
                  <td colSpan={activeSheet.headers.length} className="px-3 py-8 text-center text-zinc-500">
                    Aucune ligne
                  </td>
                </tr>
              ) : (
                activeSheet.rows.map((row, rowIndex) => (
                  <tr key={`${activeSheet.name}-${rowIndex}`} className="align-top">
                    {row.map((value, columnIndex) => (
                      <td
                        key={`${activeSheet.name}-${rowIndex}-${columnIndex}`}
                        className="max-w-[360px] whitespace-pre-wrap break-words px-3 py-2.5 text-zinc-300 [overflow-wrap:anywhere]"
                      >
                        {value}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {downloadError && (
          <p role="alert" className="text-xs text-red-400">
            {downloadError}
          </p>
        )}

        <DialogFooter className="flex-row gap-2 pt-1">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-lg border border-white/10 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/[0.06]"
          >
            Fermer
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={isDownloading}
            className="rounded-lg bg-[#00C805] px-4 py-2 text-xs font-bold text-black transition-colors hover:bg-[#00C805] disabled:cursor-wait disabled:opacity-60"
          >
            {isDownloading ? "Télécharger" : "Télécharger"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
