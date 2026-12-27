import { Camera, ImageUp, Loader2, RefreshCw, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { prepareImageForUpload, type PreparedImage } from '../lib/imageUtils';

interface ImageUploaderProps {
  title: string;
  description: string;
  tips: string[];
  previewUrl: string | null;
  isLoading: boolean;
  loadingLabel: string;
  onImageReady: (image: PreparedImage) => void;
  onClear?: () => void;
  onError: (message: string) => void;
  idPrefix: string;
}

export function ImageUploader({
  title,
  description,
  tips,
  previewUrl,
  isLoading,
  loadingLabel,
  onImageReady,
  onClear,
  onError,
  idPrefix,
}: ImageUploaderProps) {
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  async function processFile(file: File | undefined) {
    if (!file) return;
    try {
      const prepared = await prepareImageForUpload(file);
      onImageReady(prepared);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not load that image.');
    }
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    void processFile(file);
    event.target.value = '';
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!isLoading) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    if (isLoading) return;
    const file = event.dataTransfer.files?.[0];
    void processFile(file);
  }

  return (
    <div className="space-y-3">
      <input
        ref={galleryInputRef}
        id={`${idPrefix}-gallery`}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={handleInputChange}
        disabled={isLoading}
      />
      <input
        ref={cameraInputRef}
        id={`${idPrefix}-camera`}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="sr-only"
        onChange={handleInputChange}
        disabled={isLoading}
      />

      {previewUrl ? (
        <div className="relative overflow-hidden rounded-xl border border-line bg-surface-muted">
          <img
            src={previewUrl}
            alt={title}
            className="max-h-[420px] w-full object-contain bg-[#EDF1EF]"
          />
          {isLoading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white/85 backdrop-blur-xs px-6 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-brand" aria-hidden="true" />
              <p className="text-sm font-semibold text-ink">{loadingLabel}</p>
            </div>
          )}
          {!isLoading && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-3 py-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm font-medium text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
                  Replace photo
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm font-medium text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 md:hidden cursor-pointer"
                >
                  <Camera className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
                  Retake
                </button>
              </div>
              {onClear && (
                <button
                  type="button"
                  onClick={onClear}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium text-ink-secondary hover:text-danger hover:bg-danger-soft transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  Remove
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-xl border border-dashed p-6 sm:p-8 text-center transition-colors ${
            isDragging
              ? 'border-brand bg-brand-soft/60'
              : 'border-line-strong bg-surface hover:border-brand/60'
          }`}
        >
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <ImageUp className="h-6 w-6" aria-hidden="true" />
          </div>
          <h3 className="text-base font-semibold text-ink">{title}</h3>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-ink-secondary leading-relaxed">
            {description}
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              disabled={isLoading}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-hover transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              <ImageUp className="h-4 w-4" aria-hidden="true" />
              Choose photo
            </button>
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={isLoading}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-5 py-2.5 text-sm font-medium text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              <Camera className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
              Take photo
            </button>
          </div>

          <p className="mt-4 text-xs text-ink-muted">
            JPEG, PNG, or WebP · Automatically resized before upload
          </p>
        </div>
      )}

      {tips.length > 0 && (
        <ul className="space-y-1.5 pt-1 text-xs text-ink-secondary">
          {tips.map((tip) => (
            <li key={tip} className="flex items-start gap-2">
              <span aria-hidden="true" className="mt-1.5 h-1 w-1 rounded-full bg-ink-muted shrink-0" />
              <span>{tip}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
