import PromptSuggestionButton from "./PromptSuggestionButton";

const PROMPTS = [
  "Who is the team principal of Aston Martin?",
  "Who is the highest paid F1 driver?",
  "How does the F1 points system work?",
  "Who is the reigning Formula One World Champion?",
];

export default function PromptSuggestionsRow({
  onPromptClick,
}: {
  onPromptClick: (prompt: string) => void;
}) {
  return (
    <div className="prompt-suggestion-row">
      {PROMPTS.map((prompt) => (
        <PromptSuggestionButton
          key={prompt}
          text={prompt}
          onClick={() => onPromptClick(prompt)}
        />
      ))}
    </div>
  );
}
