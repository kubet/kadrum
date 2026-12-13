export type RefKind = 'html' | 'css' | 'js';

export interface Ref {
  /** File the reference appears in, relative to the export root. */
  file: string;
  line: number;
  kind: RefKind;
  /** The reference as written. */
  raw: string;
  /** Short excerpt for diagnostics. */
  evidence: string;
  /** True for references that open a network connection from script (fetch, WebSocket, ws:// literals). */
  network?: boolean;
  /** True for ES module specifiers and worker scripts: resolved against the importing file, never by basename. */
  module?: boolean;
}

const ASSET_EXT =
  'png|jpe?g|webp|gif|svg|avif|ico|bmp|mp3|ogg|oga|wav|m4a|aac|opus|flac|webm|mp4|json|wasm|glb|gltf|bin|ktx2|basis|' +
  'ttf|otf|woff2?|atlas|fnt|xml|pck|data|unityweb|txt|csv|tmx|tsx|tsj|ldtk|frag|vert|glsl';

const HTML_TAG = /<(script|link|img|audio|video|source|track|iframe|embed|object|input|image|use)\b([^>]*)>/gi;
const HTML_ATTR = /\b(src|href|data|poster|xlink:href)\s*=\s*(?:(["'])(.*?)\2|([^\s"'=<>`]+))/gi;
export const INLINE_SCRIPT = /<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
const CSS_URL = /url\(\s*(["']?)([^"')]+?)\1\s*\)/g;
const CSS_IMPORT = /@import\s+(["'])([^"']+)\1/g;
const JS_ASSET = new RegExp(`(["'\`])([^"'\`\\s\\\\$<>{}()|*]{1,256}\\.(?:${ASSET_EXT}))(?:[?#][^"'\`\\s]*)?\\1`, 'gi');
const JS_NET_CALL = /\b(?:fetch|WebSocket|EventSource|importScripts|import)\s*\(\s*(["'`])((?:https?|wss?):\/\/[^"'`\s]+)\1/g;
const JS_WS = /(["'`])(wss?:\/\/[^"'`\s]+)\1/g;
// import x from '…' · export … from '…' · import '…' · import('…') · new Worker('…') · new URL('…', import.meta.url)
const JS_MODULE =
  /(?<![\w$.'"`])(?:(?:import|export)\b[\w\s{},*$]*?\bfrom\s*|import\s*\(?\s*|new\s+(?:Shared)?Worker\s*\(\s*|new\s+URL\s*\(\s*(?=["'`][^"'`]+["'`]\s*,\s*import\.meta\.url))(["'`])([^"'`\s(){}[\];,=<>?#]+(?:[?#][^"'`\s]*)?)\1(?!\s*\+)/g;
const IMPORT_MAP = /<script\b[^>]*\btype\s*=\s*["']?importmap/i;
const IGNORED_LINK_REL = /\brel\s*=\s*["']?(?:canonical|alternate|author|license|help|search)\b/i;

const blank = (s: string) => s.replace(/[^\n]+/g, (line) => ' '.repeat(line.length));

/**
 * Replaces JS comments with spaces (newlines kept, so offsets and line numbers stay valid).
 * Strings, template literals and regex literals are skipped intact.
 */
export function blankJsComments(js: string): string {
  if (!js.includes('//') && !js.includes('/*')) return js;
  // Skip ordinary code in bulk. Only a slash needs the preceding token to
  // distinguish a regexp from division; don't scan backwards into a comment.
  const special = /["'`/]/g;
  const n = js.length;
  let out = '', last = 0, prev = '';
  while (special.test(js)) {
    let i = special.lastIndex - 1;
    const c = js[i]!;
    if (c === '/') {
      let before = i - 1;
      while (before >= last && /\s/.test(js[before]!)) before--;
      if (before >= last) prev = js[before]!;
    }
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < n && js[i] !== c; i++) if (js[i] === '\\') i++;
      i++;
      prev = c;
    } else if (c === '/' && js[i + 1] === '/') {
      const end = js.indexOf('\n', i);
      const stop = end === -1 ? n : end;
      out += js.slice(last, i) + blank(js.slice(i, stop));
      i = last = stop;
    } else if (c === '/' && js[i + 1] === '*') {
      const end = js.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      out += js.slice(last, i) + blank(js.slice(i, stop));
      i = last = stop;
    } else if (c === '/' && (prev === '' || '(,=:[!&|?{};+-*%<>~^'.includes(prev) || /\b(?:return|typeof|case|in|of)\s*$/.test(js.slice(Math.max(0, i - 8), i)))) {
      let inClass = false;
      for (i++; i < n && js[i] !== '\n'; i++) {
        if (js[i] === '\\') i++;
        else if (js[i] === '[') inClass = true;
        else if (js[i] === ']') inClass = false;
        else if (js[i] === '/' && !inClass) break;
      }
      i++;
      prev = '/';
    } else i++;
    special.lastIndex = i;
  }
  return out + js.slice(last);
}

export const blankHtmlComments = (html: string) => html.replace(/<!--[\s\S]*?-->/g, blank);

const excerpt = (text: string, index: number, length: number) =>
  text.slice(index, index + Math.min(length, 160)).replace(/\s+/g, ' ').trim();

export function extractRefs(file: string, text: string, kind: RefKind): Ref[] {
  const refs: Ref[] = [];
  // Each scanner visits matches in order. Walk between matches instead of
  // counting from byte zero for every asset in a bundle.
  let cursor = 0, line = 1;
  const push = (raw: string, index: number, length: number, k: RefKind, flag?: 'network' | 'module') => {
    while (cursor < index) if (text.charCodeAt(cursor++) === 10) line++;
    while (cursor > index) if (text.charCodeAt(--cursor) === 10) line--;
    const ref: Ref = { file, line, kind: k, raw, evidence: excerpt(text, index, length) };
    if (flag) ref[flag] = true;
    refs.push(ref);
  };

  const scanCss = (offset: number, css: string) => {
    for (const re of [CSS_URL, CSS_IMPORT]) {
      for (const m of css.matchAll(re)) push(m[2]!, offset + m.index, m[0].length, 'css');
    }
  };
  const scanJs = (offset: number, source: string) => {
    const js = blankJsComments(source);
    for (const m of js.matchAll(JS_NET_CALL)) push(m[2]!, offset + m.index, m[0].length, 'js', 'network');
    for (const m of js.matchAll(JS_WS)) push(m[2]!, offset + m.index, m[0].length, 'js', 'network');
    for (const m of js.matchAll(JS_MODULE)) {
      // Remote import() calls were already collected as network calls.
      if (/^import\s*\(/.test(m[0]) && /^(?:https?|wss?):\/\//.test(m[2]!)) continue;
      push(m[2]!, offset + m.index, m[0].length, 'js', 'module');
    }
    // A fetch or import is stronger evidence than a path-shaped string at the same location.
    for (const m of js.matchAll(JS_ASSET)) push(m[2]!, offset + m.index, m[0].length, 'js');
  };

  if (kind === 'html') {
    const html = blankHtmlComments(text);
    for (const tag of html.matchAll(HTML_TAG)) {
      const [whole, name, attrs] = tag as unknown as [string, string, string];
      if (name.toLowerCase() === 'link' && IGNORED_LINK_REL.test(attrs)) continue;
      for (const a of attrs.matchAll(HTML_ATTR)) push((a[3] ?? a[4])!, tag.index, whole.length, 'html');
    }
    scanCss(0, html);
    for (const s of html.matchAll(INLINE_SCRIPT)) scanJs(s.index + s[0].indexOf(s[1]!), s[1]!);
  } else if (kind === 'css') {
    scanCss(0, text);
  } else {
    scanJs(0, text);
  }
  return refs;
}

export const hasImportMap = (html: string) => IMPORT_MAP.test(html) && IMPORT_MAP.test(blankHtmlComments(html));

/** A module specifier that is not a URL or path: only resolvable through an import map. */
export const isBareSpecifier = (s: string) => !/^(?:\.{0,2}\/|[a-z][a-z0-9+.-]*:)/i.test(s);

/** npm-style package specifier: `three`, `@scope/pkg`, `pkg/sub/path.js`. */
export const isPackageName = (s: string) => /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(?:\/[\w.@-]+)*$/i.test(s);

export type Target =
  | { type: 'ignore' }
  | { type: 'external'; url: string }
  | { type: 'root'; path: string }
  | { type: 'relative'; path: string };

/** Classifies a reference without touching the file system. Query strings and fragments are dropped. */
export function classify(raw: string): Target {
  const value = raw.trim();
  if (!value || value.startsWith('#') || /^(?:data|blob|javascript|mailto|tel|about):/i.test(value)) return { type: 'ignore' };
  if (value.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(value)) return { type: 'external', url: value };
  let path = value.replace(/[?#].*$/, '');
  try {
    path = decodeURIComponent(path);
  } catch {
    // keep as written
  }
  if (!path) return { type: 'ignore' };
  return path.startsWith('/') ? { type: 'root', path: path.slice(1) } : { type: 'relative', path };
}
