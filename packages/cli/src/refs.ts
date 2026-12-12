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
}

const ASSET_EXT =
  'png|jpe?g|webp|gif|svg|avif|ico|bmp|mp3|ogg|oga|wav|m4a|aac|opus|flac|webm|mp4|json|wasm|glb|gltf|bin|ktx2|basis|' +
  'ttf|otf|woff2?|atlas|fnt|xml|pck|data|unityweb|txt|csv|tmx|tsx|tsj|ldtk|frag|vert|glsl';

const HTML_TAG = /<(script|link|img|audio|video|source|track|iframe|embed|object|input|image|use)\b([^>]*)>/gi;
const HTML_ATTR = /\b(src|href|data|poster|xlink:href)\s*=\s*(["'])(.*?)\2/gi;
const INLINE_SCRIPT = /<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
const CSS_URL = /url\(\s*(["']?)([^"')]+?)\1\s*\)/g;
const CSS_IMPORT = /@import\s+(["'])([^"']+)\1/g;
const JS_ASSET = new RegExp(`(["'\`])([^"'\`\\s\\\\$<>{}()|*]{1,256}\\.(?:${ASSET_EXT}))(?:[?#][^"'\`\\s]*)?\\1`, 'gi');
const JS_NET_CALL = /\b(?:fetch|WebSocket|EventSource|importScripts|import)\s*\(\s*(["'`])((?:https?|wss?):\/\/[^"'`\s]+)\1/g;
const JS_WS = /(["'`])(wss?:\/\/[^"'`\s]+)\1/g;
const IGNORED_LINK_REL = /\brel\s*=\s*["']?(?:canonical|alternate|author|license|help|search)\b/i;

const lineAt = (text: string, index: number) => {
  let line = 1;
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
};

const excerpt = (text: string, index: number, length: number) =>
  text.slice(index, index + Math.min(length, 160)).replace(/\s+/g, ' ').trim();

export function extractRefs(file: string, text: string, kind: RefKind): Ref[] {
  const refs: Ref[] = [];
  const push = (raw: string, index: number, length: number, k: RefKind, network?: boolean) => {
    const ref: Ref = { file, line: lineAt(text, index), kind: k, raw, evidence: excerpt(text, index, length) };
    if (network) ref.network = true;
    refs.push(ref);
  };

  const scanCss = (offset: number, css: string) => {
    for (const re of [CSS_URL, CSS_IMPORT]) {
      for (const m of css.matchAll(re)) push(m[2]!, offset + m.index, m[0].length, 'css');
    }
  };
  const scanJs = (offset: number, js: string) => {
    for (const m of js.matchAll(JS_ASSET)) push(m[2]!, offset + m.index, m[0].length, 'js');
    for (const m of js.matchAll(JS_NET_CALL)) push(m[2]!, offset + m.index, m[0].length, 'js', true);
    for (const m of js.matchAll(JS_WS)) push(m[2]!, offset + m.index, m[0].length, 'js', true);
  };

  if (kind === 'html') {
    for (const tag of text.matchAll(HTML_TAG)) {
      const [whole, name, attrs] = tag as unknown as [string, string, string];
      if (name.toLowerCase() === 'link' && IGNORED_LINK_REL.test(attrs)) continue;
      for (const a of attrs.matchAll(HTML_ATTR)) push(a[3]!, tag.index, whole.length, 'html');
    }
    scanCss(0, text);
    for (const s of text.matchAll(INLINE_SCRIPT)) scanJs(s.index + s[0].indexOf(s[1]!), s[1]!);
  } else if (kind === 'css') {
    scanCss(0, text);
  } else {
    scanJs(0, text);
  }
  return refs;
}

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
