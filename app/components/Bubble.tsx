import ReactMarkdown from "react-markdown";
import type { ChatMessage } from "@/lib/types";

export default function Bubble({ message }: { message: ChatMessage }) {
  if (message.role === "user") {
    return <div className="bubble user">{message.content}</div>;
  }
  return (
    <div className="bubble assistant">
      <ReactMarkdown>{message.content}</ReactMarkdown>
    </div>
  );
}