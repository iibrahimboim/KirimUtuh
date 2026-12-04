'use client';

import React, { useEffect, useId, useRef } from 'react';

interface NativeModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

/**
 * Native <dialog> modal built per Modern Web Guidance (dialog.md):
 * - Opened via showModal() for native top-layer, focus containment, inert page & Esc close.
 * - No redundant role="dialog" or aria-modal attributes.
 * - Includes bounding-rect pointer light-dismiss fallback where closedBy is absent.
 */
export function NativeModalDialog({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-lg',
  children,
}: NativeModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  const isOutsideRect = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      onPointerDown={(e) => {
        pressedOutsideRef.current = isOutsideRect(e);
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isOutsideRect(e)) {
          dialogRef.current?.close();
        }
        pressedOutsideRef.current = false;
      }}
      className={`ku-liquid-card m-auto w-[calc(100%-2rem)] ${maxWidthClass} bg-transparent p-0 text-[var(--ku-text-primary)] open:block`}
    >
      <div className="max-h-[86svh] overflow-y-auto p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--ku-border)] pb-4">
          <div>
            <h1 id={titleId} className="text-lg font-bold text-[var(--ku-text-primary)]">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-1 text-xs text-[var(--ku-text-secondary)]">{subtitle}</p>
            )}
          </div>

          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Tutup jendela dialog"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] text-[var(--ku-text-primary)] hover:border-[var(--ku-border-strong)]"
          >
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="mt-4">{children}</div>
      </div>
    </dialog>
  );
}
