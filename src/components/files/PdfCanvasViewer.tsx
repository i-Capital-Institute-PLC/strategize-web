"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, RenderTask } from "pdfjs-dist";
import { Button } from "@/components/ui/button";
import { AlertCircle, Loader2, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";

interface PdfCanvasViewerProps {
  fileBlob: Blob;
  title?: string;
}

const MIN_SCALE = 0.6;
const MAX_SCALE = 2.4;
const SCALE_STEP = 0.2;
const DEFAULT_SCALE = 1.15;

export default function PdfCanvasViewer({
  fileBlob,
  title,
}: PdfCanvasViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [scale, setScale] = useState(DEFAULT_SCALE);
  const [rendering, setRendering] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: PDFDocumentLoadingTask | null = null;
    const activeRenderTasks: RenderTask[] = [];

    const renderPdf = async () => {
      setRendering(true);
      setError(null);

      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const buffer = await fileBlob.arrayBuffer();
        if (cancelled) return;

        const task = pdfjs.getDocument({ data: new Uint8Array(buffer) });
        loadingTask = task;
        const pdf = await task.promise;
        if (cancelled) return;

        setPageCount(pdf.numPages);

        const container = containerRef.current;
        if (!container) return;
        container.innerHTML = "";

        const outputScale = Math.min(window.devicePixelRatio || 1, 2);

        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
          if (cancelled) return;

          const page = await pdf.getPage(pageNumber);
          if (cancelled) return;

          const viewport = page.getViewport({ scale });
          const wrapper = document.createElement("div");
          wrapper.className =
            "mx-auto mb-4 overflow-hidden rounded bg-white shadow-sm last:mb-0";
          wrapper.style.width = `${Math.floor(viewport.width)}px`;

          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(viewport.width * outputScale);
          canvas.height = Math.floor(viewport.height * outputScale);
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;
          canvas.style.display = "block";
          if (title) {
            canvas.setAttribute(
              "aria-label",
              `${title} page ${pageNumber} of ${pdf.numPages}`,
            );
          }

          wrapper.appendChild(canvas);
          container.appendChild(wrapper);

          const renderTask = page.render({
            canvas,
            viewport,
            transform:
              outputScale !== 1
                ? [outputScale, 0, 0, outputScale, 0, 0]
                : undefined,
          });
          activeRenderTasks.push(renderTask);

          try {
            await renderTask.promise;
          } catch (err) {
            const name =
              err && typeof err === "object" && "name" in err
                ? String((err as { name: unknown }).name)
                : "";
            if (name === "RenderingCancelledException") {
              return;
            }
            throw err;
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not render PDF preview.",
          );
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    };

    void renderPdf();

    return () => {
      cancelled = true;
      for (const task of activeRenderTasks) {
        try {
          task.cancel();
        } catch {
          // ignore already finished render task
        }
      }
      if (loadingTask) {
        void loadingTask.destroy().catch(() => {});
      }
    };
  }, [fileBlob, scale, title]);

  return (
    <div className="flex h-[70vh] w-full flex-col overflow-hidden rounded-lg border bg-gray-100 dark:border-gray-800 dark:bg-gray-900">
      <div className="flex items-center justify-between border-b bg-white px-3 py-1.5 text-xs dark:border-gray-800 dark:bg-gray-950">
        <span className="text-muted-foreground">
          {pageCount > 0
            ? `${pageCount} page${pageCount === 1 ? "" : "s"}`
            : "Loading PDF..."}
        </span>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2"
            onClick={() =>
              setScale((prev) =>
                Math.max(MIN_SCALE, Number((prev - SCALE_STEP).toFixed(2))),
              )
            }
            disabled={scale <= MIN_SCALE}
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <span className="min-w-12 text-center font-medium tabular-nums">
            {Math.round(scale * 100)}%
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2"
            onClick={() =>
              setScale((prev) =>
                Math.min(MAX_SCALE, Number((prev + SCALE_STEP).toFixed(2))),
              )
            }
            disabled={scale >= MAX_SCALE}
            title="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2"
            onClick={() => setScale(DEFAULT_SCALE)}
            disabled={scale === DEFAULT_SCALE}
            title="Reset zoom"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="relative flex-1 overflow-auto p-4">
        {rendering && (
          <div className="mb-3 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Rendering pages...</span>
          </div>
        )}

        {error && (
          <div className="mx-auto flex max-w-md flex-col items-center gap-2 rounded-lg border border-red-200 bg-white p-6 text-center dark:border-red-900 dark:bg-gray-950">
            <AlertCircle className="h-8 w-8 text-red-500" />
            <p className="text-sm font-medium">Unable to render PDF inline</p>
            <p className="text-xs text-muted-foreground">{error}</p>
          </div>
        )}

        <div ref={containerRef} className="min-h-full" />
      </div>
    </div>
  );
}
