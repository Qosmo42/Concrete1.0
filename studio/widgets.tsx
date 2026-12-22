import { useRef, useState, useEffect } from "react";
import { FolderOpen, X } from "lucide-react";
import { output } from "./api";
export function PdfSheet({ id, page }: { id: string; page: number }) {
  const ref = useRef<HTMLDivElement>(null),
    [src, set] = useState(""),
    [err, error] = useState("");
  useEffect(() => {
    let url = "",
      generation = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const seq = ++generation;
          if (!e.isIntersecting) {
            URL.revokeObjectURL(url);
            set("");
            continue;
          }
          output("page", { key: id, page })
            .then((blob) => {
              if (generation === seq) {
                url = URL.createObjectURL(blob);
                set(url);
              }
            })
            .catch((ex) => error(ex.message));
        }
      },
      { rootMargin: "80% 0px" },
    );
    observer.observe(ref.current!);
    return () => {
      generation++;
      observer.disconnect();
      URL.revokeObjectURL(url);
    };
  }, [id, page]);
  return (
    <div className="sheet" ref={ref} id={"section-" + page}>
      {src ? <img alt={String(page)} src={src} /> : err || page}
    </div>
  );
}
export function FilePick({
  title,
  accept,
  file,
  set,
}: {
  title: string;
  accept: string;
  file?: File;
  set: (f?: File) => void;
}) {
  return (
    <div className="picker">
      <label>
        <FolderOpen size={15} />
        <span>{file?.name || title}</span>
        <input
          hidden
          type="file"
          accept={accept}
          onChange={(e) => {
            if (e.target.files?.[0]) set(e.target.files[0]);
            e.target.value = "";
          }}
        />
      </label>
      {file && (
        <button title="Clear" onClick={() => set()}>
          <X />
        </button>
      )}
    </div>
  );
}
