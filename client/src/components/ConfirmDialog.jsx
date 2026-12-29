import { useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";

function DialogWindow({ title, description, label, danger, onCancel, onConfirm }) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const present = useIsPresent();
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const previousFocus = document.activeElement;
    const dialog = dialogRef.current;
    dialog.showModal();
    cancelRef.current?.focus();
    return () => {
      dialog.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  return (
    <motion.dialog
      animate={{ opacity: 1 }} aria-describedby={descriptionId} aria-labelledby={titleId}
      className="confirm-layer" exit={{ opacity: 0 }} initial={{ opacity: 0 }}
      onCancel={(event) => { event.preventDefault(); if (present) onCancel(); }}
      onClick={(event) => { if (present && event.target === event.currentTarget) onCancel(); }}
      ref={dialogRef} transition={{ duration: reduced ? 0 : .19 }}
    >
      <motion.div animate={{ scale: 1, y: 0 }} className="confirm-panel" exit={{ scale: .985, y: 6 }} initial={{ scale: .97, y: 12 }} transition={{ duration: reduced ? 0 : .24, ease: [.2, .75, .25, 1] }}>
        <h2 className="text-lg font-bold tracking-tight" id={titleId}>{title}</h2>
        <p className="mt-2 text-sm leading-6 break-words text-slate-600" id={descriptionId}>{description}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-secondary" disabled={!present} onClick={onCancel} ref={cancelRef} type="button">Cancel</button>
          <button className={danger ? "btn-primary bg-red-700 hover:bg-red-800" : "btn-primary"} disabled={!present} onClick={onConfirm} type="button">{label}</button>
        </div>
      </motion.div>
    </motion.dialog>
  );
}

export default function ConfirmDialog({ open, ...props }) {
  return createPortal(
    <AnimatePresence>{open && <DialogWindow key="confirmation" {...props} />}</AnimatePresence>,
    document.body,
  );
}
