import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { format } from "@/components/production/model";
import { trade } from "@/lib/trade";
import { useReader } from "@/components/loi/Reader";
import { Pager } from "@/components/quotation/Fields";
import { Icon } from "@/components/ui/Icon";
import { fileKinds, type ShippingFile } from "./model";

export function Copy({ value, label }: { value: string; label: string }) {
  const [message, set] = useState("");
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => set(""), 2200);
    return () => clearTimeout(id);
  }, [message]);
  return (
    <button
      className="ts-second"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          set("Copied");
        } catch {
          set("Copy unavailable");
        }
      }}
    >
      <Icon name="copy" />
      <span aria-live="polite">{message || label}</span>
    </button>
  );
}

function TextFile({ text }: { text: string }) {
  const { area, probe, pages, current, page, jump, large, enlarge } = useReader(text);
  return (
    <>
      <div className="sh-text" ref={area} data-large={large}>
        <div className="sh-probe" ref={probe} aria-hidden />
        <div className="loi-copy" aria-live="polite">
          {current && text.slice(current.start, current.end)}
        </div>
      </div>
      <div className="sh-controls">
        <Pager page={page} count={pages.length} set={(i) => jump(pages[i].start)} />
        <button
          aria-label="Larger text"
          className="ts-pill"
          aria-pressed={large}
          onClick={() => enlarge(!large)}
        >
          Aa
        </button>
      </div>
    </>
  );
}

function PdfFile({ pdf, failed }: { pdf: PDFDocumentProxy; failed: () => void }) {
  const [page, turn] = useState(0);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    let render: ReturnType<Awaited<ReturnType<typeof pdf.getPage>>["render"]> | undefined;
    const canvas = ref.current!;
    pdf
      .getPage(page + 1)
      .then(async (sheet) => {
        if (!live) return;
        const { width, height } = sheet.getViewport({ scale: 1 });
        const viewport = sheet.getViewport({ scale: 1800 / Math.max(width, height) });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        render = sheet.render({ canvas, viewport });
        await render.promise;
      })
      .catch(() => {
        if (live) failed();
      });
    return () => {
      live = false;
      render?.cancel();
    };
  }, [page, pdf, failed]);
  return (
    <>
      <canvas
        className="sh-preview"
        aria-label={`PDF page ${page + 1} of ${pdf.numPages}`}
        ref={ref}
        key={page}
      />
      <Pager page={page} count={pdf.numPages} set={turn} />
    </>
  );
}

type Preview = { text: string } | { pdf: PDFDocumentProxy } | { image: string } | "failed" | "unsupported";

export function Reader({
  file,
  code,
  back,
  select,
  index,
  count,
}: {
  file: ShippingFile;
  code: string;
  back: () => void;
  select: (n: number) => void;
  index: number;
  count: number;
}) {
  const [preview, set] = useState<Preview>();
  const [download, save] = useState<{ href: string; name: string }>();
  const [retry, reload] = useState(0);
  const url = trade.shippingDocumentUrl(code, file.id);
  const label = fileKinds[file.kind]?.[0] || "Shipping document";
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let original: string | undefined;
    let release: (() => void) | undefined;
    async function read() {
      const response = await fetch(url, { credentials: "include", cache: "no-store", signal });
      if (!response.ok) throw new Error("File unavailable");
      const blob = await response.blob();
      if (signal.aborted) return;
      // Save the exact bytes already authorised for this review, even if the desk reissues the file.
      const extension: Record<string, string> = {
        "application/pdf": "pdf",
        "image/png": "png",
        "image/jpeg": "jpg",
        "image/webp": "webp",
      };
      original = URL.createObjectURL(blob);
      save({ href: original, name: code + "-" + file.kind + "." + (extension[blob.type] ?? "txt") });
      if (blob.type === "application/pdf") {
        const [lib, data] = await Promise.all([import("pdfjs-dist"), blob.arrayBuffer()]);
        if (signal.aborted) return;
        lib.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs",
          import.meta.url,
        ).toString();
        const task = lib.getDocument({ data, isEvalSupported: false, enableXfa: false });
        release = () => {
          void task.destroy();
        };
        const pdf = await task.promise;
        if (!signal.aborted) set({ pdf });
      } else if (["image/png", "image/jpeg", "image/webp"].includes(blob.type)) {
        set({ image: original });
      } else if (
        ["commercial_invoice", "packing_list"].includes(file.kind) &&
        (blob.type === "application/octet-stream" || blob.type.startsWith("text/plain"))
      ) {
        // Generated seller copies are UTF-8 attachments. Render the issued text verbatim.
        const text = await blob.text();
        if (!signal.aborted) set(text.trim() ? { text } : "failed");
      } else set("unsupported");
    }
    read().catch(() => {
      if (!signal.aborted) set("failed");
    });
    return () => {
      controller.abort();
      if (original) URL.revokeObjectURL(original);
      release?.();
    };
  }, [code, url, file.kind, retry]);

  const change = (delta: number) => select((index + delta + count) % count);
  return (
    <div className="sh-reader">
      <div className="ts-line">
        <button className="ts-pill" onClick={back}>
          <Icon name="arrow-left" /> Back
        </button>
        <small>
          {index + 1} of {count}
        </small>
        <div className="sh-switch">
          <button
            className="ts-circle"
            aria-label="Previous document"
            disabled={count === 1}
            onClick={() => change(-1)}
          >
            <Icon name="chevron-left" />
          </button>
          <button
            className="ts-circle"
            aria-label="Next document"
            disabled={count === 1}
            onClick={() => change(1)}
          >
            <Icon name="chevron-right" />
          </button>
        </div>
      </div>
      <div className="sh-folder">
        <article aria-label={label}>
          <h2>{label}</h2>
          <small title={file.number}>
            {format(file.createdAt, true)} · {file.number}
          </small>
          {!preview ? (
            <p role="status">Opening document…</p>
          ) : typeof preview === "string" ? (
            <div className="empty">
              <p role="alert">
                {preview === "failed"
                  ? "Couldn’t open this file."
                  : "Preview unavailable. Download the original."}
              </p>
              {preview === "failed" && (
                <button
                  className="ts-pill"
                  onClick={() => {
                    set(undefined);
                    reload(retry + 1);
                  }}
                >
                  Try again
                </button>
              )}
            </div>
          ) : "text" in preview ? (
            <TextFile text={preview.text} />
          ) : "pdf" in preview ? (
            <PdfFile pdf={preview.pdf} failed={() => set("unsupported")} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- private in-memory file, never send it to an image optimiser
            <img className="sh-preview" src={preview.image} alt={label} onError={() => set("unsupported")} />
          )}
        </article>
      </div>
      <div className="sh-actions">
        <Copy value={file.number} label="Copy ref" />
        {download ? (
          <a className="ts-main" href={download.href} download={download.name}>
            <Icon name="download" />
            Download
          </a>
        ) : (
          <button disabled className="ts-main">
            <Icon name="download" />
            Download
          </button>
        )}
      </div>
    </div>
  );
}
