import { useEffect, useRef, useState } from "react";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";

/** A row's ⋯ menu: Edit (optional) and a Delete that asks once before it acts, so a
 *  stray tap next to Edit can't remove anything. */
export default function RowMenu({ label, onEdit, onDelete, deleteText = "Delete" }: {
  /** What the row is, for the button's name and the confirm line ("Delete Salary?"). */
  label: string;
  onEdit?: () => void;
  onDelete: () => void;
  deleteText?: string;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) {
        setOpen(false);
        setConfirming(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const item = "flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-[13.5px] font-bold hover:bg-surface2";
  return (
    <div ref={ref} className="relative shrink-0" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <button
        aria-label={`More for ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => { setOpen(!open); setConfirming(false); }}
        className="grid h-8 w-8 place-items-center rounded-full text-dim transition hover:bg-surface2 hover:text-ink"
      >
        <MoreHorizontal size={17} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-20 mt-1 w-52 overflow-hidden rounded-[14px] border border-line bg-surface py-1 shadow-lg">
          {confirming ? (
            <div className="px-3.5 py-2.5">
              <p className="text-[13px] font-semibold">{deleteText} {label}?</p>
              <div className="mt-2 flex gap-2">
                <button role="menuitem" autoFocus onClick={() => { setOpen(false); onDelete(); }}
                  className="rounded-full bg-[var(--neg)] px-3 py-1.5 text-[12.5px] font-bold text-white">{deleteText}</button>
                <button onClick={() => setConfirming(false)} className="rounded-full px-3 py-1.5 text-[12.5px] font-bold text-dim hover:bg-surface2">Cancel</button>
              </div>
            </div>
          ) : (
            <>
              {onEdit && (
                <button role="menuitem" className={item} onClick={() => { setOpen(false); onEdit(); }}>
                  <Pencil size={14} /> Edit
                </button>
              )}
              <button role="menuitem" className={`${item} text-neg`} onClick={() => setConfirming(true)}>
                <Trash2 size={14} /> {deleteText}…
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
