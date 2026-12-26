import { useState } from 'react'
import { parseJoLearning, type JoLearning } from '../../lib/jo-style'

function LearningQuiz({ quiz }: { quiz: JoLearning }) {
  const [selected, setSelected] = useState<number | null>(null)
  return (
    <div className="jo-learning">
      <strong>Verständnischeck</strong>
      <p>{quiz.question}</p>
      <div className="jo-learning__options" role="group" aria-label="Antwort auswählen">
        {quiz.options.map((option, index) => (
          <button type="button" key={index} aria-pressed={selected === index}
            className={selected === index ? 'is-selected' : undefined}
            disabled={selected !== null} onClick={() => setSelected(index)}>{option}</button>
        ))}
      </div>
      {selected !== null && (
        <div className="jo-learning__feedback" role="status">
          <strong>{selected === quiz.correctIndex ? 'Richtig' : 'Noch nicht ganz'}</strong>
          <p>Richtige Antwort: {quiz.options[quiz.correctIndex]}</p>
          <p>{quiz.explanation}</p>
          <button type="button" className="jo-chat__link" onClick={() => setSelected(null)}>Nochmal üben</button>
        </div>
      )}
    </div>
  )
}

export function JoLearningAnswer({ answer }: { answer: string }) {
  const quiz = parseJoLearning(answer)
  return quiz ? <><p>{quiz.answer}</p><LearningQuiz key={answer} quiz={quiz} /></> : <p>{answer}</p>
}
