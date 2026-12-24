type Props = {
  title: string;
  questions: string[];
  onPick: (question: string) => void;
};

export function Questions({ title, questions, onPick }: Props) {
  return (
    <section className="questions">
      <h2>{title}</h2>
      <ul>
        {questions.map((question) => (
          <li key={question}>
            <button type="button" onClick={() => onPick(question)}>
              {question}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
