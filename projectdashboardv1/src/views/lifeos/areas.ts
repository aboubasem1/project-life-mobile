import {
  House,
  Bot,
  Library,
  SquareCheckBig,
  GraduationCap,
  MessageCircle,
  Boxes,
  LayoutGrid,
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
  type LucideIcon,
} from "lucide-react";

type Item = [string, LucideIcon, number | string, string?];
export const sections: { name: string; items: Item[] }[] = [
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
    name: "Arbeiten",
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
    name: "Alltag und Lab",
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
    name: "Überblick",
    items: [
      ["Reviews", NotebookPen, "/reviews"],
      ["Entscheidungen", GitBranch, "/decisions"],
      ["Signale", Radio, "/signals"],
      ["Insights", Lightbulb, "/insights"],
      ["Generational Run", Timer, "/run"],
    ],
  },
];

/** The entry for an address. A more specific address wins. */
export function areaFromHash(hash: string): number | string | undefined {
  const [path, query = ""] = hash.replace(/^#/, "").split("?");
  if (path === "/studios/agenten") return 1;
  if (path === "/studios/lernen") return 4;
  if (path === "/knowledge")
    return new URLSearchParams(query).get("tab") === "transcript" ? "/knowledge?tab=transcript" : 2;
  return sections
    .flatMap((group) => group.items.map(([, , to]) => to))
    .filter((to): to is string => typeof to === "string" && (path === to || path.startsWith(to + "/")))
    .sort((a, b) => b.length - a.length)[0];
}
