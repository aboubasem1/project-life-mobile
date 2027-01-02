import { touchFeedback } from "./homeFeedback";
import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { LayoutGrid, X, Search, ChevronUp } from "lucide-react";
import { areaFromHash, sections } from "./areas";

export function AreaDock({
  go,
  current,
}: {
  go: (n: number | string) => void;
  /** The open page where the address alone does not tell. */
  current?: number | string;
}) {
  const [open, set] = useState(false),
    [term, filter] = useState("");
  const dialog = useRef<HTMLDialogElement>(null),
    reduced = useReducedMotion();
  const close = () => set(false);
  function start() {
    touchFeedback();
    filter("");
    dialog.current?.showModal();
    set(true);
  }
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k" &&
        dialog.current?.open
      ) {
        e.preventDefault();
        close();
        dialog.current?.close();
        go(5);
      }
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [go]);
  const active = open ? current ?? areaFromHash(window.location.hash) : undefined;
  const groups = sections
    .map((g) => ({
      ...g,
      items: g.items.filter(([label, , , keywords]) =>
        (label + " " + (keywords || ""))
          .toLowerCase()
          .includes(term.trim().toLowerCase()),
      ),
    }))
    .filter((g) => g.items.length);
  return (
    <nav className="yo-areas" aria-label="Mobile Navigation">
      <button type="button"
        className="dockKey"
        title="Alle Bereiche"
        aria-label="Navigation öffnen"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={start}
      >
        <LayoutGrid />
        <ChevronUp />
      </button>
      <dialog
        ref={dialog}
        className="areaDialog"
        onClose={() => set(false)}
        aria-label="Alle Bereiche"
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClick={(e) => {
          if (e.target === dialog.current) close();
        }}
      >
        <AnimatePresence onExitComplete={() => dialog.current?.close()}>
          {open && (
            <motion.div
              key="areas"
              className="areaBody"
              initial={{
                opacity: 0,
                y: reduced ? 0 : 30,
                scale: reduced ? 1 : 0.91,
              }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{
                opacity: 0,
                y: reduced ? 0 : 26,
                scale: reduced ? 1 : 0.94,
              }}
              transition={{
                duration: reduced ? 0 : 0.24,
                ease: [0.22, 1, 0.36, 1],
              }}
            >
              <div className="areaHeader">
                <div className="bar">
                  <h2>Alle Bereiche</h2>
                  <button
                    className="icon"
                    autoFocus
                    aria-label="Schließen"
                    onClick={close}
                  >
                    <X />
                  </button>
                </div>
                <label className="search">
                  <Search />
                  <input
                    aria-label="Bereich suchen"
                    placeholder="Bereich suchen"
                    type="search"
                    value={term}
                    onChange={(e) => filter(e.target.value)}
                  />
                </label>
              </div>
              <div className="areaScroll" key={term}>
                {groups.map((g) => (
                  <section key={g.name}>
                    <h3>{g.name}</h3>
                    <div className="areaGrid">
                      {g.items.map(([label, Icon, to], i) => {
                        const contents = (
                          <>
                            <span>
                              <Icon />
                            </span>
                            {label}
                          </>
                        );
                        return (
                          <motion.div
                            key={label}
                            initial={
                              term || reduced ? false : { opacity: 0, y: 7 }
                            }
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              delay:
                                term || reduced ? 0 : Math.min(i, 5) * 0.021,
                              duration: reduced ? 0 : 0.16,
                            }}
                          >
                            <button type="button" aria-current={to === active ? "page" : undefined}
                              onClick={() => {
                                touchFeedback();
                                close();
                                dialog.current?.close();
                                go(to);
                              }}>
                              {contents}
                            </button>
                          </motion.div>
                        );
                      })}
                    </div>
                  </section>
                ))}
                {!groups.length && <p>Kein passender Bereich gefunden.</p>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </dialog>
    </nav>
  );
}
