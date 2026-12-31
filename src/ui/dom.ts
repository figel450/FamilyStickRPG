import { createIconSvgElement, type IconId } from '../render/index';

export interface ElOptions {
  className?: string;
  id?: string;
  htmlFor?: string;
  text?: string;
  role?: string;
  title?: string;
  type?: string;
  value?: string;
  placeholder?: string;
  accept?: string;
  min?: string;
  max?: string;
  step?: string;
  maxLength?: number;
  disabled?: boolean;
  checked?: boolean;
  tabIndex?: number;
  ariaLabel?: string;
  ariaModal?: boolean;
  ariaPressed?: boolean;
  ariaSelected?: boolean;
  ariaControls?: string;
  ariaHidden?: boolean;
  testId?: string;
  dataset?: Record<string, string | number | boolean | null | undefined>;
  attrs?: Record<string, string | number | boolean | null | undefined>;
  style?: Partial<CSSStyleDeclaration>;
  on?: Partial<Record<string, EventListener>>;
}

export type ChildNodeInput = Node | string | number | null | undefined | false;

const DISALLOWED_GLYPH_RE = /[\uFFFD\u25A1\uE000-\uF8FF]/g;
const BIDI_CTRL_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const URL_ATTR_NAMES = new Set([
  'href',
  'src',
  'srcset',
  'background',
  'ping',
  'action',
  'formaction',
  'xlink:href',
  'data',
  'poster'
]);
const UNSAFE_URL_SCHEME_RE = /^(?:javascript|vbscript):/i;
const DATA_SCHEME_RE = /^data:/i;
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif)(?:;base64)?,/i;
const UNSAFE_STYLE_PATTERN_RE = /(?:url|image-set|expression)\s*\(|-moz-binding|behavior\s*:/i;

function decodeBasicHtmlEntities(input: string): string {
  let out = input;
  for (let pass = 0; pass < 3; pass += 1) {
    const next = out
      .replace(/&#x([0-9a-f]+);?/gi, (_m, hex: string) => {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      })
      .replace(/&#([0-9]+);?/g, (_m, dec: string) => {
        const code = Number.parseInt(dec, 10);
        return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      })
      .replace(/&colon;/gi, ':')
      .replace(/&tab;/gi, '\t')
      .replace(/&newline;/gi, '\n');
    if (next === out) break;
    out = next;
  }
  return out;
}

function decodeCssEscapes(input: string): string {
  return input
    .replace(/\\(?:\r\n|[\r\n\f])/g, '')
    .replace(/\\([0-9a-fA-F]{1,6})[ \t\r\n\f]?/g, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/\\([^\r\n\f0-9a-fA-F])/g, '$1');
}

function isSafeSingleUrl(rawUrl: string): boolean {
  const decoded = decodeBasicHtmlEntities(rawUrl);
  const compact = decoded.replace(/[\x00-\x20\x7F]+/g, '');
  if (UNSAFE_URL_SCHEME_RE.test(compact)) return false;
  if (DATA_SCHEME_RE.test(compact) && !SAFE_DATA_IMAGE_RE.test(compact)) return false;
  return true;
}

function isSafeSrcset(rawValue: string): boolean {
  const decoded = decodeBasicHtmlEntities(rawValue);
  let idx = 0;
  const len = decoded.length;
  while (idx < len) {
    while (idx < len && /[\s,]/.test(decoded[idx]!)) idx += 1;
    if (idx >= len) break;
    const start = idx;
    let consumedDataComma = false;
    while (idx < len && !/\s/.test(decoded[idx]!)) {
      if (decoded[idx] === ',') {
        if (!consumedDataComma) {
          const prefix = decoded.slice(start, idx + 1).replace(/[\x00-\x20\x7F]+/g, '');
          if (SAFE_DATA_IMAGE_RE.test(prefix)) {
            consumedDataComma = true;
            idx += 1;
            continue;
          }
        }
        break;
      }
      idx += 1;
    }
    const urlToken = decoded.slice(start, idx);
    if (!isSafeSingleUrl(urlToken)) return false;
    while (idx < len && decoded[idx] !== ',') idx += 1;
    if (idx < len && decoded[idx] === ',') idx += 1;
  }
  return true;
}

/**
 * Rejects inline event-handler attributes (on*), srcdoc, unsafe CSS functions/properties, and executable URL schemes in attrs.
 */
export function isSafeHtmlAttr(rawName: string, rawValue: string): boolean {
  const name = rawName.trim().toLowerCase();
  if (!name || name.startsWith('on') || name === 'srcdoc') return false;
  if (URL_ATTR_NAMES.has(name)) {
    if (name === 'srcset') {
      if (!isSafeSrcset(rawValue)) return false;
    } else if (name === 'ping') {
      const tokens = decodeBasicHtmlEntities(rawValue).trim().split(/\s+/).filter(Boolean);
      if (!tokens.every((token) => isSafeSingleUrl(token))) return false;
    } else if (!isSafeSingleUrl(rawValue)) {
      return false;
    }
  }
  if (name === 'style') {
    const normalized = decodeCssEscapes(
      decodeBasicHtmlEntities(rawValue).replace(/\/\*[\s\S]*?\*\//g, '')
    )
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/[\x00-\x20\x7F]+/g, '');
    if (UNSAFE_STYLE_PATTERN_RE.test(normalized)) return false;
  }
  return true;
}

/**
 * Strips hollow tofu / PUA / dangerous control & bidi characters so textContent stays crisp.
 */
export function sanitizeDisplayText(input: unknown, maxLen = 2000): string {
  if (input === null || input === undefined) return '';
  const raw = typeof input === 'string' ? input : String(input);
  return raw
    .replace(BIDI_CTRL_RE, '')
    .replace(DISALLOWED_GLYPH_RE, '')
    .slice(0, Math.max(0, maxLen));
}

/**
 * Pure escaping helper for tests & plain-text serialization (DOM always uses textContent).
 */
export function escapePlainText(input: unknown): string {
  return sanitizeDisplayText(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function clear(node: Element | null | undefined): void {
  if (!node) return;
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  opts?: ElOptions,
  children?: readonly ChildNodeInput[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (opts) {
    if (opts.className) node.className = opts.className;
    if (opts.id) node.id = opts.id;
    if (opts.htmlFor && 'htmlFor' in node) {
      (node as HTMLLabelElement).htmlFor = opts.htmlFor;
    }
    if (opts.role) node.setAttribute('role', opts.role);
    if (opts.title) node.title = sanitizeDisplayText(opts.title, 200);
    if (opts.testId) node.setAttribute('data-testid', opts.testId);
    if (opts.ariaLabel !== undefined) node.setAttribute('aria-label', sanitizeDisplayText(opts.ariaLabel, 240));
    if (opts.ariaModal !== undefined) node.setAttribute('aria-modal', opts.ariaModal ? 'true' : 'false');
    if (opts.ariaPressed !== undefined) node.setAttribute('aria-pressed', opts.ariaPressed ? 'true' : 'false');
    if (opts.ariaSelected !== undefined) node.setAttribute('aria-selected', opts.ariaSelected ? 'true' : 'false');
    if (opts.ariaControls) node.setAttribute('aria-controls', opts.ariaControls);
    if (opts.ariaHidden !== undefined) node.setAttribute('aria-hidden', opts.ariaHidden ? 'true' : 'false');
    if (opts.tabIndex !== undefined) node.tabIndex = opts.tabIndex;

    if (opts.type !== undefined && 'type' in node) {
      (node as HTMLInputElement | HTMLButtonElement).type = opts.type;
    }
    if (opts.value !== undefined && 'value' in node) {
      (node as HTMLInputElement).value = opts.value;
    }
    if (opts.placeholder !== undefined && 'placeholder' in node) {
      (node as HTMLInputElement).placeholder = sanitizeDisplayText(opts.placeholder, 120);
    }
    if (opts.accept !== undefined && 'accept' in node) {
      (node as HTMLInputElement).accept = opts.accept;
    }
    if (opts.min !== undefined && 'min' in node) {
      (node as HTMLInputElement).min = opts.min;
    }
    if (opts.max !== undefined && 'max' in node) {
      (node as HTMLInputElement).max = opts.max;
    }
    if (opts.step !== undefined && 'step' in node) {
      (node as HTMLInputElement).step = opts.step;
    }
    if (opts.maxLength !== undefined && 'maxLength' in node) {
      (node as HTMLInputElement).maxLength = opts.maxLength;
    }
    if (opts.disabled !== undefined && 'disabled' in node) {
      (node as HTMLButtonElement | HTMLInputElement).disabled = Boolean(opts.disabled);
    }
    if (opts.checked !== undefined && 'checked' in node) {
      (node as HTMLInputElement).checked = Boolean(opts.checked);
    }
    if (opts.dataset) {
      for (const [k, v] of Object.entries(opts.dataset)) {
        if (v === undefined) continue;
        node.setAttribute(`data-${k}`, v === null ? 'null' : String(v));
      }
    }
    if (opts.attrs) {
      for (const [k, v] of Object.entries(opts.attrs)) {
        if (v === undefined) continue;
        const valStr = v === null ? 'null' : String(v);
        if (!isSafeHtmlAttr(k, valStr)) continue;
        node.setAttribute(k, valStr);
      }
    }
    if (opts.style) {
      Object.assign(node.style, opts.style);
    }
    if (opts.on) {
      for (const [ev, fn] of Object.entries(opts.on)) {
        if (fn) node.addEventListener(ev, fn);
      }
    }
    if (opts.text !== undefined) {
      node.textContent = sanitizeDisplayText(opts.text);
    }
  }
  if (children) {
    for (const child of children) {
      if (child === null || child === undefined || child === false) continue;
      if (typeof child === 'string' || typeof child === 'number') {
        node.appendChild(document.createTextNode(sanitizeDisplayText(child)));
      } else {
        node.appendChild(child);
      }
    }
  }
  return node;
}

export function svgIcon(iconId: IconId, size = 16, color = 'currentColor'): SVGSVGElement {
  const icon = createIconSvgElement(iconId, size, color);
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

export function isTouchViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const hasTouch = 'ontouchstart' in window || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
  const narrow = typeof window.innerWidth === 'number' && window.innerWidth <= 640;
  return Boolean(coarse || hasTouch || narrow);
}

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (node) => node.offsetParent !== null || node.getClientRects().length > 0
  );
}

export function trapFocusOnTab(ev: KeyboardEvent, container: HTMLElement): boolean {
  if (ev.key !== 'Tab') return false;
  const items = getFocusableElements(container);
  if (items.length === 0) {
    ev.preventDefault();
    container.focus();
    return true;
  }
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const active = document.activeElement as HTMLElement | null;
  if (ev.shiftKey) {
    if (!active || active === first || !container.contains(active)) {
      ev.preventDefault();
      last.focus();
      return true;
    }
  } else {
    if (!active || active === last || !container.contains(active)) {
      ev.preventDefault();
      first.focus();
      return true;
    }
  }
  return false;
}

export function formatSafeNumber(value: unknown, fallback = 0): string {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return String(Math.round(num));
}
