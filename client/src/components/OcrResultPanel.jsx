import React, { useState } from 'react';
import AuthenticatedImage from './AuthenticatedImage';

export default function OcrResultPanel({
  results = [],
  images = [],
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [zoom, setZoom] = useState(1);

  if (results.length === 0 && images.length === 0) {
    return null;
  }

  const activeIndex = Math.min(
    selectedIdx,
    Math.max(results.length, images.length) - 1
  );

  const currentResult = results[activeIndex] || null;

  const currentImage =
    (currentResult &&
      images.find(
        (img) => img.filename === currentResult.filename
      )) ||
    images[activeIndex] ||
    null;

  const filename =
    currentResult?.filename ||
    currentImage?.filename;

  const imageUrl =
    currentImage?.url ||
    (filename
      ? `/api/uploads/${encodeURIComponent(filename)}`
      : null);

  const selectSlip = (index) => {
    setSelectedIdx(index);
    setZoom(1);
  };

  const zoomIn = () => {
    setZoom((z) =>
      Math.min(4, Number((z + 0.25).toFixed(2)))
    );
  };

  const zoomOut = () => {
    setZoom((z) =>
      Math.max(1, Number((z - 0.25).toFixed(2)))
    );
  };

  const resetZoom = () => setZoom(1);

  const totalSlips = Math.max(
    results.length,
    images.length
  );

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">

      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3">

        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          Original Order Slips
        </h2>

        {totalSlips > 1 && (
          <div className="flex flex-wrap items-center gap-2">

            {Array.from({ length: totalSlips }).map(
              (_, index) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => selectSlip(index)}
                  className={`rounded px-3 py-1.5 text-xs font-medium transition ${index === activeIndex
                      ? 'bg-slate-900 text-white dark:bg-indigo-600'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                >
                  Slip #{index + 1}
                </button>
              )
            )}

          </div>
        )}

      </div>

      {/* IMAGE PREVIEW */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">

        {/* IMAGE TOOLBAR */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-3 py-2 dark:border-slate-800">

          <span className="min-w-0 truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
            {currentImage?.originalName ||
              filename ||
              `Slip #${activeIndex + 1}`}
          </span>

          {imageUrl && (
            <div className="flex items-center gap-2">

              <button
                type="button"
                onClick={zoomOut}
                disabled={zoom <= 1}
                className="rounded border border-slate-300 bg-white px-3 py-1 text-sm text-slate-800 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                −
              </button>

              <span className="min-w-12 text-center text-xs text-slate-600 dark:text-slate-300">
                {Math.round(zoom * 100)}%
              </span>

              <button
                type="button"
                onClick={zoomIn}
                disabled={zoom >= 4}
                className="rounded border border-slate-300 bg-white px-3 py-1 text-sm text-slate-800 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                +
              </button>

              {zoom > 1 && (
                <button
                  type="button"
                  onClick={resetZoom}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  Reset
                </button>
              )}

            </div>
          )}

        </div>

        {/* IMAGE — 30vw base width with automatic height */}
        {imageUrl ? (
          <div className="max-h-[75vh] min-h-40 overflow-auto bg-white p-2 dark:bg-slate-950">

            <AuthenticatedImage
              src={imageUrl}
              alt={currentImage?.originalName || 'Uploaded order slip'}
              style={{
                width: `calc(30vw * ${zoom})`,
                height: 'auto',
                maxWidth: 'none',
              }}
              className="object-contain"
            />

          </div>
        ) : (
          <div className="flex h-48 items-center justify-center text-xs text-slate-400">
            No image available
          </div>
        )}

      </div>

      {/* ERROR */}
      {currentResult?.error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300">
          {currentResult.error}
        </div>
      )}

    </div>
  );
}