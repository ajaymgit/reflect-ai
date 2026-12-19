import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle } from "lucide-react";
import useDialogA11y from "../hooks/useDialogA11y";
import usePrefersReducedMotion from "../hooks/usePrefersReducedMotion";

/**
 * Reusable, themed confirmation modal replacing native window.confirm() calls.
 * Renders via portal into document.body with full alertdialog ARIA semantics,
 * Escape/backdrop dismissal (blocked while busy), and focus management.
 */
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  const reducedMotion = usePrefersReducedMotion();
  const titleId = useId();
  const descId = useId();
  const cancelRef = useRef(null);
  const confirmRef = useRef(null);

  const handleClose = () => {
    if (!busy) onCancel?.();
  };

  const dialogRef = useDialogA11y(handleClose, { active: open });

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      // Focus the safer Cancel action by default for destructive prompts.
      if (danger) {
        cancelRef.current?.focus();
      } else {
        confirmRef.current?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [open, danger]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={reducedMotion ? undefined : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={handleClose}
          className="fixed inset-0 z-[220] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            ref={dialogRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={message ? descId : undefined}
            tabIndex={-1}
            initial={reducedMotion ? undefined : { opacity: 0, scale: 0.96, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="ui-card w-full max-w-md rounded-2xl p-6 shadow-2xl border border-ink/15 outline-none"
          >
            <div className="flex items-start gap-3.5">
              {danger && (
                <div
                  className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                  style={{
                    backgroundColor: "rgb(var(--danger) / 0.14)",
                    color: "rgb(var(--danger))",
                  }}
                >
                  <AlertTriangle size={18} />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="text-base font-semibold text-ink">
                  {title}
                </h2>
                {message && (
                  <p id={descId} className="text-sm text-ink/70 mt-1.5 leading-relaxed">
                    {message}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                ref={cancelRef}
                type="button"
                disabled={busy}
                onClick={handleClose}
                className="ui-button-ghost text-sm px-4 py-2 disabled:opacity-50"
              >
                {cancelLabel}
              </button>
              <button
                ref={confirmRef}
                type="button"
                disabled={busy}
                onClick={onConfirm}
                className={`${danger ? "ui-button-danger" : "ui-button-primary"} text-sm px-4 py-2 disabled:opacity-50`}
              >
                {busy ? "Working…" : confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
