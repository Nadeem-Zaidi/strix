// The code a new React app starts with: a small working form.
export const REACT_STARTER = {
  html: "",
  css: `body { margin: 0; font: 16px/1.5 system-ui, sans-serif; color: #1f2933; background: #f5f7fa; }
main { max-width: 720px; margin: 0 auto; padding: 32px 20px; }
form { display: grid; gap: 16px; padding: 20px; background: #fff; border: 1px solid #dde3ea; border-radius: 12px; }
label { display: grid; gap: 6px; font-weight: 600; }
input, textarea, select { padding: 10px; font: inherit; font-weight: 400; border: 1px solid #b8c2cc; border-radius: 8px; }
button { justify-self: start; padding: 10px 20px; font: inherit; font-weight: 600; color: #fff; background: #1f6fa8; border: 0; border-radius: 8px; cursor: pointer; }
button:disabled { opacity: .6; cursor: default; }
.error { color: #b3261e; }
.output { padding: 4px 20px; background: #fff; border: 1px solid #dde3ea; border-radius: 12px; overflow-x: auto; }
`,
  js: `import { useState } from "react";
import Markdown from "react-markdown";

export default function App() {
  const [topic, setTopic] = useState("");
  const [details, setDetails] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [answer, setAnswer] = useState("");

  async function run(event) {
    event.preventDefault();
    setError("");
    setAnswer("");
    try {
      // Send the agent anything you like: text or an object.
      const result = await owl.run({ topic, details }, {
        onStatus: (s) => setStatus(s === "waiting" ? "Waiting for approval…" : "Working…"),
      });
      setAnswer(result.text);
    } catch (e) {
      setError(e.message);
    } finally {
      setStatus("");
    }
  }

  return (
    <main>
      <h1>My React app</h1>
      <form onSubmit={run}>
        <label>
          Topic
          <input value={topic} onChange={(e) => setTopic(e.target.value)} required placeholder="What is this about?" />
        </label>
        <label>
          Details
          <textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={5} placeholder="Anything the agent should know" />
        </label>
        <button disabled={status !== ""}>Run</button>
      </form>
      <p role="status">{status}</p>
      {error && <p className="error">{error}</p>}
      {answer && <section className="output"><Markdown>{answer}</Markdown></section>}
    </main>
  );
}
`,
};
