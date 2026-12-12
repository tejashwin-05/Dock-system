import { AssistantPanel } from "../features/assistant/AssistantPanel";

export function AssistantPage() {
  return (
    <main className="page page-narrow">
      <div className="page-head">
        <div>
          <h1>Planning Assistant</h1>
          <p className="subtitle">Preview proposed changes, then confirm — nothing runs without your approval. All times UTC.</p>
        </div>
      </div>
      <AssistantPanel />
    </main>
  );
}
