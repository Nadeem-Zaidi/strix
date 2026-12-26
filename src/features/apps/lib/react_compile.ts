import { transform } from "sucrase";

// Compiles a React app (JSX or TypeScript) into a script for its sandboxed
// page. Loaded on demand by app_html.ts: only React apps need the compiler.
//
// React and other npm packages come from esm.sh. Packages are told to use the
// app's own copy of React ("external"), because hooks break with two copies.
const CDN = "https://esm.sh";
const REACT = "19.2.4";   // a new version can break saved apps: test before changing
const SHARED = "?external=react,react-dom";
const REACT_URLS: Record<string, string> = {
  "react": `${CDN}/react@${REACT}`,
  "react/jsx-runtime": `${CDN}/react@${REACT}/jsx-runtime`,
  "react-dom": `${CDN}/react-dom@${REACT}?external=react`,
  "react-dom/client": `${CDN}/react-dom@${REACT}/client${SHARED}`,
};

export class CompileError extends Error {
  line: number | null;
  constructor(message: string, line: number | null = null) {
    super(message);
    this.line = line;
  }
}

function packageUrl(name: string): string {
  if (REACT_URLS[name]) return REACT_URLS[name];
  if (/^[./]/.test(name)) throw new CompileError(`Can't import "${name}": an app is one file, so it can only import npm packages`);
  if (/\.css$/i.test(name)) throw new CompileError(`Can't import "${name}": put styles in the CSS tab`);
  if (/^https:\/\//.test(name)) return name;
  // "recharts", "@scope/name", optionally with @version and /path.
  if (!/^(@[\w.-]+\/)?[\w.-]+(@[\w.^~-]+)?(\/[\w./-]+)?$/.test(name)) throw new CompileError(`"${name}" isn't a package name`);
  return `${CDN}/${name}${SHARED}`;
}

// JSON that is safe inside a <script> tag.
const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");

// `head` goes before the app's code and `tail` after it. Line numbers of the
// code don't change, so errors point at the line the user wrote.
export function compileReact(source: string): { head: string; code: string; tail: string } {
  let code: string;
  try {
    code = transform(source, { transforms: ["typescript", "jsx", "imports"], jsxRuntime: "automatic", production: true }).code;
  } catch (e) {
    const line = (e as { loc?: { line?: number } }).loc?.line ?? null;
    throw new CompileError((e instanceof Error ? e.message : String(e)).replace(/\s*\(\d+:\d+\)$/, ""), line);
  }
  const names = [...new Set([...code.matchAll(/\brequire\(\s*(["'])([^"'\n]+)\1\s*\)/g)].map((m) => m[2]))];
  const imports = Object.fromEntries([...new Set([...Object.keys(REACT_URLS), ...names])].map((n) => [n, packageUrl(n)]));

  const head = `<div id="root"></div><script type="importmap">${json({ imports })}</script><script type="module">`
    + `import { createRoot } from "react-dom/client"; import { createElement } from "react"; `
    + names.map((n, i) => `import * as m${i} from ${json(n)}; `).join("")
    + `const modules = { ${names.map((n, i) => `${json(n)}: { __esModule: true, ...m${i} }`).join(", ")} }; `
    + `const app = { exports: {} }; (function (require, module, exports) {\n`;
  const tail = `\n})((n) => modules[n], app, app.exports);\n`
    + `if (typeof app.exports.default !== "function") throw new Error("Add \\"export default\\" to your main component, like: export default function App() { … }");\n`
    + `createRoot(document.getElementById("root")).render(createElement(app.exports.default));\n</script>`;
  return { head, code, tail };
}
