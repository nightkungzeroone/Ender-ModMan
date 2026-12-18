import { useEffect, useRef, useState } from "react";

export interface ConfirmOptions {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  secondaryLabel?: string;
  destructive?: boolean;
  checkboxLabel?: string;
  checkboxDefault?: boolean;
}

interface ConfirmDialogProps {
  options: ConfirmOptions | null;
  onResolve: (choice: "confirm" | "secondary" | "cancel", checked: boolean) => void;
}

export function ConfirmDialog({ options, onResolve }: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (options) {
      setChecked(Boolean(options.checkboxDefault));
      if (!el.open) {
        el.showModal();
      }
    } else if (el.open) {
      el.close();
    }
  }, [options]);

  const handleClose = () => {
    const el = ref.current;
    if (!el) return;
    const val = el.returnValue;
    el.returnValue = "";
    if (!options) return;
    if (val === "confirm" || val === "secondary") {
      onResolve(val, checked);
    } else {
      onResolve("cancel", checked);
    }
  };

  return (
    <dialog
      ref={ref}
      className="we-dialog w-[min(92vw,440px)]"
      aria-labelledby="confirm-dialog-title"
      onClose={handleClose}
    >
      {options && (
        <>
          <div className="space-y-2.5 p-5">
            <h1 id="confirm-dialog-title" className="text-base font-bold text-ink-100">
              {options.title}
            </h1>
            <p className="selectable whitespace-pre-line text-xs leading-relaxed text-ink-300">
              {options.body}
            </p>
            {options.checkboxLabel && (
              <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-lg border border-ink-800 bg-ink-950/70 px-3 py-2 text-xs text-ink-200">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                  className="size-4 accent-ember-500"
                />
                <span>{options.checkboxLabel}</span>
              </label>
            )}
          </div>
          <form
            method="dialog"
            className="flex items-center justify-end gap-2 border-t border-ink-800 bg-ink-925 px-5 py-3"
          >
            {options.secondaryLabel && (
              <button
                value="secondary"
                className="mr-auto rounded-lg border border-ink-700 bg-ink-850 px-3 py-1.5 text-xs font-medium text-ink-200 transition hover:bg-ink-800"
              >
                {options.secondaryLabel}
              </button>
            )}
            <button
              value="cancel"
              autoFocus={Boolean(options.destructive)}
              className="rounded-lg border border-ink-700 bg-ink-850 px-3.5 py-1.5 text-xs font-medium text-ink-200 transition hover:bg-ink-800"
            >
              {options.cancelLabel}
            </button>
            <button
              value="confirm"
              autoFocus={!options.destructive}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                options.destructive
                  ? "bg-blood-500 text-white hover:bg-blood-400"
                  : "ember-btn"
              }`}
            >
              {options.confirmLabel}
            </button>
          </form>
        </>
      )}
    </dialog>
  );
}
