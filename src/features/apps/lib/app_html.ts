import type { AppCode } from "@/features/apps/api/apps_api";
import { sandboxCsp } from "@/features/artifacts/lib/sandbox";

// Turns an app's code into the one page shown in its
// sandboxed frame (components/app_frame.tsx), with `owl.run()` built in.
//
// The page can't reach the web app, its storage or the sign-in. Its only way
// out is a private message channel, handed to the frame's parent before any
// of the app's own code runs.
const sdk = (jsLine: number) => `
(function () {
  var channel = new MessageChannel(), port = channel.port1, next = 1, waiting = {};
  port.onmessage = function (e) {
    var m = e.data, w = waiting[m.id];
    if (!w) return;
    if (m.type === "status") { if (w.onStatus) w.onStatus(m.status); return; }
    delete waiting[m.id];
    if (m.type === "result") w.resolve(m.result); else w.reject(new Error(m.message));
  };
  function plain(input) {
    if (input instanceof FormData) {
      var o = {};
      input.forEach(function (v, k) {
        if (typeof v !== "string") throw new Error("Files can't be sent to the agent yet (" + k + ")");
        o[k] = k in o ? [].concat(o[k], v) : v;
      });
      return o;
    }
    return input === undefined ? null : JSON.parse(JSON.stringify(input));
  }
  Object.defineProperty(window, "owl", { value: Object.freeze({
    run: function (input, options) {
      return new Promise(function (resolve, reject) {
        var value = plain(input), id = next++;
        waiting[id] = { resolve: resolve, reject: reject, onStatus: options && options.onStatus };
        port.postMessage({ type: "run", id: id, input: value });
      });
    }
  }) });
  function report(message, line) {
    port.postMessage({ type: "error", message: String(message), line: line > ${jsLine} ? line - ${jsLine} : null });
  }
  addEventListener("error", function (e) {
    var t = e.target;
    if (e.message) report(e.message, e.lineno);
    else if (t && t.tagName === "SCRIPT") report(t.src ? "Couldn't load " + t.src : "Couldn't load an imported package. Check the names in your import lines, and your connection.", 0);
  }, true);
  addEventListener("unhandledrejection", function (e) { report(e.reason && e.reason.message || e.reason, 0); });
  parent.postMessage({ type: "owl:hello" }, "*", [channel.port2]);
})();`;

// Keeps "</script>" or "<!--" inside the code from ending the tag early.
const inScript = (js: string) => js.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
const inStyle = (css: string) => css.replace(/<\/(style)/gi, "<\\/$1");

// Throws a CompileError (with the line) when React code can't be compiled.
export async function buildAppHtml({ kind, html, css, js }: AppCode): Promise<string> {
  const react = kind === "react" ? (await import("@/features/apps/lib/react_compile")).compileReact(js) : null;
  const body = react ?? { head: `${html}\n<script>\n`, code: js, tail: "\n</script>" };
  const before = (jsLine: number) =>
    `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${sandboxCsp(react ? "https://esm.sh" : "")}"><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1"><script>${sdk(jsLine)}</script>`
    + `<style>${inStyle(css)}</style></head><body>${body.head}`;
  // Lines above the app's own code, so errors can show its line numbers.
  const jsLine = before(0).split("\n").length - 1;
  return `${before(jsLine)}${inScript(body.code)}${body.tail}</body></html>`;
}
