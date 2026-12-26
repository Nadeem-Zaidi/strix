// The code a new app starts with: a small working form.
export const STARTER = {
  html: `<!-- marked + DOMPurify turn the agent's Markdown into safe HTML -->
<script src="https://cdn.jsdelivr.net/npm/marked@15.0.12/marked.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/dompurify@3.2.6/dist/purify.min.js"></script>

<main>
  <h1>My app</h1>
  <form id="form">
    <label>Topic
      <input name="topic" required placeholder="What is this about?">
    </label>
    <label>Details
      <textarea name="details" rows="5" placeholder="Anything the agent should know"></textarea>
    </label>
    <button id="go">Run</button>
  </form>
  <p id="status" role="status"></p>
  <section id="output"></section>
</main>
`,
  css: `body { margin: 0; font: 16px/1.5 system-ui, sans-serif; color: #1f2933; background: #f5f7fa; }
main { max-width: 720px; margin: 0 auto; padding: 32px 20px; }
form { display: grid; gap: 16px; padding: 20px; background: #fff; border: 1px solid #dde3ea; border-radius: 12px; }
label { display: grid; gap: 6px; font-weight: 600; }
input, textarea, select { padding: 10px; font: inherit; font-weight: 400; border: 1px solid #b8c2cc; border-radius: 8px; }
button { justify-self: start; padding: 10px 20px; font: inherit; font-weight: 600; color: #fff; background: #1f6fa8; border: 0; border-radius: 8px; cursor: pointer; }
button:disabled { opacity: .6; cursor: default; }
#output:not(:empty) { padding: 4px 20px; background: #fff; border: 1px solid #dde3ea; border-radius: 12px; overflow-x: auto; }
`,
  js: `const form = document.getElementById("form");
const go = document.getElementById("go");
const statusText = document.getElementById("status");
const output = document.getElementById("output");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  go.disabled = true;
  output.innerHTML = "";
  try {
    // Every field with a name="…" is sent to the agent.
    const result = await owl.run(new FormData(form), {
      onStatus: (s) => { statusText.textContent = s === "waiting" ? "Waiting for approval…" : "Working…"; },
    });
    output.innerHTML = DOMPurify.sanitize(marked.parse(result.text));
    statusText.textContent = "";
  } catch (error) {
    statusText.textContent = error.message;
  } finally {
    go.disabled = false;
  }
});
`,
};
