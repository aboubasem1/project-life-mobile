import { useState } from 'react'
import { learningFollowUp, parseJoLearning, type JoLearning } from '../../lib/jo-style'
import { JoAnswerText } from './JoAnswerText'

type FollowUp = { onPractice?: (draft: string) => void }

function LearningQuiz({ quiz, onPractice }: { quiz: JoLearning } & FollowUp) {
  const [confident, setConfident] = useState<boolean | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  return (
    <div className="jo-learning">
      <strong>Verständnischeck</strong>
      <p>{quiz.question}</p>
      {confident === null ? (
        <div className="jo-learning__options" role="group" aria-label="Sicherheit einschätzen">
          <p>Überlege dir eine Antwort. Wie sicher bist du?</p>
          <button type="button" onClick={() => setConfident(false)}>Unsicher</button>
          <button type="button" onClick={() => setConfident(true)}>Sicher</button>
        </div>
      ) : (
        <div className="jo-learning__options" role="group" aria-label="Antwort auswählen">
          {quiz.options.map((option, index) => (
            <button type="button" key={index} aria-pressed={selected === index}
              className={selected === index ? 'is-selected' : undefined}
              disabled={selected !== null} onClick={() => setSelected(index)}>{option}</button>
          ))}
        </div>
      )}
      {selected !== null && confident !== null && (
        <div className="jo-learning__feedback" role="status">
          <strong>{selected === quiz.correctIndex ? 'Richtig' : 'Noch nicht ganz'}</strong>
          <p>Richtige Antwort: {quiz.options[quiz.correctIndex]}</p>
          <p>{quiz.explanation}</p>
          {onPractice && (
            <button type="button" className="secondary-button reel-touch"
              onClick={() => onPractice(learningFollowUp(selected === quiz.correctIndex, confident))}>
              {selected === quiz.correctIndex
                ? confident ? 'Praxisaufgabe vorbereiten' : 'Neues Beispiel vorbereiten'
                : confident ? 'Gegenbeispiel vorbereiten' : 'Einfachere Frage vorbereiten'}
            </button>
          )}
          <button type="button" className="jo-chat__link" onClick={() => { setSelected(null); setConfident(null) }}>Nochmal üben</button>
        </div>
      )}
    </div>
  )
}

export function JoLearningAnswer({ answer, onPractice }: { answer: string } & FollowUp) {
  const quiz = parseJoLearning(answer)
  return quiz ? <><JoAnswerText text={quiz.answer} /><LearningQuiz key={answer} quiz={quiz} onPractice={onPractice} /></> : <JoAnswerText text={answer} />
}
