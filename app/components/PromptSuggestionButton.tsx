export default function PromptSuggestionButton({
  text,
  onClick,
}: {
  text: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="prompt-suggestion-button" onClick={onClick}>
      {text}
    </button>
  );
}