import { criteria } from './ideaReview.js'

const ideaCheck = ' Ideencheck mit 0 bis 5 Punkten je Kriterium. ' +
  criteria.map(([, label, weight]) => label + ' ' + weight + ' %').join(', ') +
  '. Unbekanntes offen lassen. Nur bei vollständigen Werten Summe aus Punkten mal Gewicht geteilt durch 5 als Score von 100 nennen. Prüfe, ob zehnmal bessere KI den Wert steigert, was bei einem Scheitern gelernt wird und ob Kundenfeedback in 14 Tagen möglich ist. Nur bei vollständigen Antworten und Score Priorität empfehlen. P1 ab 80 mit zweimal Ja, sonst P2 ab 60, darunter P3.'

export const skills = [
  { name: 'Challenger', task: 'Prüfe die Idee vor jeder Umsetzung. Benenne Zielgruppe, Problem und messbares Ziel. Prüfe drei entscheidende Annahmen mit je einem Gegenargument und dem fehlenden oder vorhandenen Beleg. Nenne den stärksten Grund zu scheitern, aktuelle Alternativen, Kosten und eine einfachere Lösung. Entwirf den billigsten aussagekräftigen Test mit Zeitrahmen, Messwert, vorgeschlagener Erfolgs- und Abbruchschwelle. Schließe mit Testen, Überarbeiten oder Verwerfen, Begründung und nächstem Schritt. Bei zu wenig Angaben frage gezielt nach. Keine erfundenen Markt- oder Patentbefunde.' + ideaCheck },
  { name: 'Review', task: 'Bewerte das vorgelegte Ergebnis unabhängig vom Vorschlag. Suche Gegenbeispiele und Regressionen. Trenne reproduzierbare Fehler, Vermutungen und fehlende Tests. Nenne Schweregrad und konkrete Abnahmetests. Keine Freigabe ohne Belege.' },
  { name: 'Fehleranalyse', task: 'Rekonstruiere Soll, Ist, Reproduktion, Ursache und Gegenprobe. Schlage einen Regressionstest und bei Wiederholung eine kurze Regel vor.' },
  { name: 'Videoanalyse', task: 'Nutze nur vorliegende Transkripte oder Notizen. Bei bloßem Link fordere den Inhalt an. Trenne Werbung, Aussagen, Quellen, offene Fragen und einen messbaren Praxistest. Erstelle eine speicherbare Wissensnotiz.' },
  { name: 'Skillvorschlag', task: 'Extrahiere aus belegten Wiederholungen eine wiederverwendbare Regel mit Auslöser, Arbeitsschritten, Gegenbeispiel, Abnahmekriterium und Verfallsbedingung. Nur Entwurf.' },
  { name: 'Kostencheck', task: 'Vergleiche belegte Kosten je abgeschlossener Aufgabe, Fehler und Wiederholungen. Benenne fehlende Daten und einen begrenzten Vergleichstest.' },
  { name: 'Mobile UI', task: 'Prüfe Navigation, Erreichbarkeit, Kontrast, Touchziele, reduzierte Bewegung und Überlauf bei 320 und 390 px anhand der Belege.' },
  { name: 'Livecheck', task: 'Vergleiche erwartete Revision mit Deployment, Health, Smoke-Test und Rollback-Nachweis. Kennzeichne fehlende Nachweise als ungeprüft.' },
  { name: 'Sprachtest', task: 'Prüfe Wiederholen, Abbruch, Doppelerkennung, Verbindungsabbruch und korrekte Fortsetzung anhand des Dialogs.' },
  { name: 'Marktvergleich', task: 'Vergleiche vorliegende Alternativen, Preise, Datum, Quellen und offene Differenzierungsmerkmale. Schlage einen Nachfragetest vor.' },
  { name: 'Druckprüfung', task: 'Prüfe Geometrie, Ausrichtung, Inseln, Hohlräume und Material. Schätze Dauer und Kosten nur mit expliziten Annahmen.' },
  { name: 'Sicherheitscheck', task: 'Bewerte Berechtigungen, Datenflüsse, Protokollierung und Freigaben. Nenne die kleinste notwendige Berechtigung und defensive Tests.' },
] as const

export function detectSkill(input: string) {
  const text = input.trim().replace(/^(?:hey\s+)?yo[,:! ]+\s*/i, '')
  const explicit = skills.find(s => text.toLowerCase().startsWith(s.name.toLowerCase() + ':'))
  if (explicit) return explicit
  if (/^(?:challenger\b|(?:neue |meine |meine neue )?(?:geschäfts|produkt|projekt|business)?idee\b|(?:ich|wir) (?:habe?|haben|hätte|hätten) (?:da )?(?:eine |ne )?(?:neue )?(?:geschäfts|produkt|projekt|business)?idee\b|was (?:wäre|ist),? wenn wir\b|wie wäre es[, ]+wenn wir\b|prüfe (?:meine|diese) idee\b)/i.test(text)) return skills[0]
}

export function skillInstruction(question: string) {
  const skill = detectSkill(question)
  return skill ? ' Rolle ' + skill.name + ' v1. Nur Analyse, keine Aktionen. Trenne Fakten von Annahmen. Behaupte keine durchgeführten Tests. ' + skill.task : ''
}

type Turn = {question:string; status:string; route:string; costEur:number}
export function activity(turns: Turn[]) {
  const selected = turns.filter(t => detectSkill(t.question))
  const done = selected.filter(t => t.status === 'done')
  return {
    requests: selected.length,
    replies: done.filter(t => t.route !== 'sources').length,
    fallback: done.filter(t => t.route === 'sources').length,
    cost: done.reduce((sum,t) => sum + t.costEur, 0),
  }
}

export function blindReview(turn: { route: string; private: boolean; question: string }) {
  return turn.route === 'free' && !turn.private && detectSkill(turn.question)?.name === 'Challenger'
}

export function modelActivity(turns: (Turn & {model:string | null})[]) {
  const groups = new Map<string, Turn[]>()
  for (const turn of turns) {
    if (!detectSkill(turn.question)) continue
    const name = turn.model || (turn.status === 'pending' ? 'Ausstehend' : 'Ohne Modell')
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(turn)
  }
  return Array.from(groups, ([name, rows]) => ({ name, ...activity(rows) }))
}
