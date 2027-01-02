import { touchFeedback } from "./homeFeedback";
import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import {
  House,
  Bot,
  Library,
  SquareCheckBig,
  GraduationCap,
  MessageCircle,
  Boxes,
  LayoutGrid,
  X,
  Search,
  CalendarDays,
  Inbox,
  CheckCheck,
  ChartNoAxesCombined,
  Wallet,
  Brain,
  Goal,
  Package,
  PenTool,
  ShoppingBag,
  Pill,
  Activity,
  NotebookPen,
  SlidersHorizontal,
  ClipboardList,

  Radio,
  Lightbulb,
  Clapperboard,
  Layers,
  Timer,
  GitBranch,
  BookOpen,
  CalendarCheck,
  ChevronUp,
  type LucideIcon,
} from "lucide-react";
type Item = [string, LucideIcon, number | string, string?];
const sections: { name: string; items: Item[] }[] = [
  {
    name: "Portal",
    items: [
      ["Start", House, 0],
      ["Chat", MessageCircle, 5, "YO"],
      ["Agenten", Bot, 1, "Paperclip OpenCode Hermes"],
      ["Tasks", SquareCheckBig, 3, "Aufgaben"],
      ["Wissen", Library, 2, "Reels Notizen"],
      ["Lernen", GraduationCap, 4, "DJ"],
    ],
  },
  {
    name: "LifeOS · Arbeiten",
    items: [
      ["Werkstatt", Boxes, "werkstatt=", "3D Druck CoolPod Markt"],
      ["Studios", Layers, "/studios"],
      ["Kreativ", PenTool, "/studios/kreativ", "Design Creative Studio"],
      ["Eingang", Inbox, "/inbox"],
      ["Wissensnetz", BookOpen, "/knowledge"],
      ["Transkripte", Clapperboard, "/knowledge?tab=transcript", "Reels"],
      ["Lernstudio", Brain, "/studios/lernen"],
      ["KI-Studio", Bot, "/studios/agenten", "Agenten"],
      ["Integrationen", SlidersHorizontal, "/integrations", "Avenkin Brille"],
    ],
  },
  {
    name: "LifeOS · Alltag und Lab",
    items: [
      ["Heute", CalendarCheck, "/heute", "Morning Gate Abend Routine"],
      ["Plan", CalendarDays, "/lab/plan"],
      ["Rückblick", Activity, "/lab"],
      ["Lab", LayoutGrid, "/lab/daten/overview"],
      ["Aufgaben", CheckCheck, "/lab/daten/todos"],
      ["Listen", ClipboardList, "/lab/daten/lists"],
      ["Bestände", Package, "/lab/daten/stock"],
      ["Medis", Pill, "/lab/daten/medications"],
      ["Einkauf", ShoppingBag, "/lab/daten/shopping"],
      ["Finanzen", Wallet, "/lab/daten/finance"],
      ["Statistik", ChartNoAxesCombined, "/lab/daten/stats"],
      ["Ziele", Goal, "/lab/daten/goals"],
    ],
  },
  {
    name: "LifeOS · Überblick",
    items: [
      ["Reviews", NotebookPen, "/reviews"],
      ["Entscheidungen", GitBranch, "/decisions"],
      ["Signale", Radio, "/signals"],
      ["Insights", Lightbulb, "/insights"],
      ["Generational Run", Timer, "/run"],
    ],
  },
];
export function AreaDock({
  go,
}: {
  go: (n: number | string) => void;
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
                    <h3>
                      {g.name}

                    </h3>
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
                            <button type="button" aria-current={to === 0 ? "page" : undefined}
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
