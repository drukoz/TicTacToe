/**
 * Minimal DOM stub for the Crossword page tests.
 *
 * main.js needs only a small browser surface: getElementById, querySelector,
 * innerHTML rendering, form values, textContent, dataset, classList, focus, and
 * delegated events on #grid. This module parses an HTML string into a tiny node
 * tree, installs `window` and `document`, and returns helpers for firing clicks,
 * input events, and keydown events.
 */

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);

const RAW_TAGS = new Set(['script', 'style', 'textarea', 'title']);

const ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  mdash: '\u2014',
  ndash: '\u2013',
  middot: '\u00b7',
  hellip: '\u2026',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
};

function decodeEntities(text) {
  return String(text).replace(/&(#x?[0-9a-f]+|#\d+|[a-zA-Z]+);/gi, (match, code) => {
    const key = code.toLowerCase();
    if (key.startsWith('#x')) {
      const point = parseInt(key.slice(2), 16);
      return Number.isFinite(point) ? String.fromCodePoint(point) : match;
    }
    if (key.startsWith('#')) {
      const point = parseInt(key.slice(1), 10);
      return Number.isFinite(point) ? String.fromCodePoint(point) : match;
    }
    return ENTITIES[key] ?? match;
  });
}

function dataProperty(name) {
  return name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}

function escapeText(text) {
  return String(text).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
}

function escapeAttribute(text) {
  return escapeText(text).replace(/"/g, '&quot;');
}

function parseCompound(part) {
  const compound = { tag: null, classes: [], id: null, attrs: [] };
  const selector = /([a-zA-Z][\w-]*)|(\*)|\.([\w-]+)|#([\w-]+)|\[([a-zA-Z_][-\w]*)(?:([~^$*|]?=)(?:"([^"]*)"|'([^']*)'|([^\]\s]+)))?\]/g;
  let match;
  let last = 0;

  while ((match = selector.exec(part))) {
    if (match.index !== last) {
      throw new Error(`Unsupported selector part: ${part}`);
    }
    last = selector.lastIndex;

    if (match[1]) compound.tag = match[1];
    else if (match[2]) compound.tag = '*';
    else if (match[3]) compound.classes.push(match[3]);
    else if (match[4]) compound.id = match[4];
    else if (match[5]) {
      compound.attrs.push({
        name: match[5].toLowerCase(),
        op: match[6],
        value: decodeEntities(match[7] ?? match[8] ?? match[9] ?? ''),
      });
    }
  }

  if (last !== part.length) throw new Error(`Unsupported selector part: ${part}`);
  return compound;
}

function parseSelector(selector) {
  return String(selector)
    .split(',')
    .map((sequence) => sequence.trim().split(/\s+/).filter(Boolean).map(parseCompound));
}

function matchCompound(node, compound) {
  if (compound.tag && compound.tag !== '*' && node.tagName !== compound.tag.toUpperCase()) {
    return false;
  }
  if (compound.id && node.getAttribute('id') !== compound.id) return false;
  for (const className of compound.classes) {
    if (!node.classList.contains(className)) return false;
  }
  for (const attr of compound.attrs) {
    const actual = node.getAttribute(attr.name);
    if (actual === null) return false;
    if (attr.op !== undefined && actual !== attr.value) return false;
  }
  return true;
}

function matchParsed(node, parsed) {
  for (const sequence of parsed) {
    if (sequence.length === 0) continue;
    let current = node;
    let matched = true;
    for (let i = sequence.length - 1; i >= 0; i--) {
      if (!current || current.nodeType !== 1 || !matchCompound(current, sequence[i])) {
        matched = false;
        break;
      }
      current = current.parentNode;
    }
    if (matched) return true;
  }
  return false;
}

function isElement(node) {
  return Boolean(node) && node.nodeType === 1;
}

function nodeText(node) {
  if (node.nodeType === 3) return node.data;
  if (node.nodeType === 1) return node.childNodes.map(nodeText).join('');
  return '';
}

function serializeNode(node) {
  if (node.nodeType === 3) return escapeText(node.data);
  if (node.nodeType === 1) return serializeElement(node);
  return '';
}

function serializeElement(node) {
  const tag = node.tagName.toLowerCase();
  const attrs = [...node.attributes.entries()]
    .map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`)
    .join('');
  if (VOID_TAGS.has(tag)) return `<${tag}${attrs}>`;
  return `<${tag}${attrs}>${node.childNodes.map(serializeNode).join('')}</${tag}>`;
}

class StubNode {
  constructor() {
    this.parentNode = null;
  }
}

class StubText extends StubNode {
  constructor(data) {
    super();
    this.nodeType = 3;
    this.data = String(data);
  }

  get textContent() {
    return this.data;
  }

  set textContent(value) {
    this.data = String(value);
  }
}

class StubElement extends StubNode {
  constructor(tagName) {
    super();
    this.tagName = String(tagName).toUpperCase();
    this.nodeType = 1;
    this.childNodes = [];
    this.attributes = new Map();
    this.dataset = {};
    this._listeners = new Map();
    this._value = '';
    this.focused = false;

    const self = this;
    const add = (...names) => {
      const classes = self._getClassSet();
      for (const name of names) classes.add(name);
      self._setClassSet(classes);
    };
    const remove = (...names) => {
      const classes = self._getClassSet();
      for (const name of names) classes.delete(name);
      self._setClassSet(classes);
    };
    const contains = (name) => self._getClassSet().has(name);
    const toggle = (name, force) => {
      const has = contains(name);
      if (force === undefined) {
        if (has) remove(name);
        else add(name);
        return !has;
      }
      if (force) add(name);
      else remove(name);
      return Boolean(force);
    };

    this.classList = { add, remove, toggle, contains };
  }

  _getClassSet() {
    return new Set((this.getAttribute('class') ?? '').split(/\s+/).filter(Boolean));
  }

  _setClassSet(classes) {
    const value = [...classes].join(' ');
    if (value) this.setAttribute('class', value);
    else this.removeAttribute('class');
  }

  get children() {
    return this.childNodes.filter(isElement);
  }

  get className() {
    return this.getAttribute('class') ?? '';
  }

  set className(value) {
    if (value) this.setAttribute('class', value);
    else this.removeAttribute('class');
  }

  getAttribute(name) {
    return this.attributes.get(String(name).toLowerCase()) ?? null;
  }

  setAttribute(name, value) {
    const key = String(name).toLowerCase();
    const text = String(value);
    this.attributes.set(key, text);
    if (key.startsWith('data-')) this.dataset[dataProperty(key.slice(5))] = text;
    if (key === 'value' && (this.tagName === 'INPUT' || this.tagName === 'TEXTAREA')) {
      this._value = text;
    }
  }

  removeAttribute(name) {
    const key = String(name).toLowerCase();
    const had = this.attributes.delete(key);
    if (key.startsWith('data-')) delete this.dataset[dataProperty(key.slice(5))];
    return had;
  }

  hasAttribute(name) {
    return this.attributes.has(String(name).toLowerCase());
  }

  get id() {
    return this.getAttribute('id') ?? '';
  }

  set id(value) {
    this.setAttribute('id', value);
  }

  get options() {
    return this.querySelectorAll('option');
  }

  get value() {
    if (this.tagName === 'SELECT') {
      const options = this.options;
      const selected = options.find((option) => option.getAttribute('selected') !== null) ?? options[0];
      if (!selected) return '';
      const value = selected.getAttribute('value');
      return value === null ? selected.textContent : value;
    }
    if (this.tagName === 'TEXTAREA' || this.tagName === 'INPUT') return this._value;
    return this.getAttribute('value') ?? '';
  }

  set value(value) {
    const text = String(value);
    if (this.tagName === 'SELECT') {
      for (const option of this.options) option.selected = option.value === text;
      return;
    }
    this._value = text;
    if (this.tagName === 'INPUT') this.setAttribute('value', text);
  }

  get selected() {
    return this.getAttribute('selected') !== null;
  }

  set selected(value) {
    if (value) this.setAttribute('selected', '');
    else this.removeAttribute('selected');
  }

  get textContent() {
    return nodeText(this);
  }

  set textContent(value) {
    this.childNodes = [];
    const text = String(value);
    if (text !== '') this.appendText(text);
  }

  get innerHTML() {
    return this.childNodes.map(serializeNode).join('');
  }

  set innerHTML(markup) {
    this.childNodes = [];
    parseFragment(String(markup), this);
  }

  append(node) {
    node.parentNode = this;
    this.childNodes.push(node);
    return node;
  }

  appendText(text) {
    return this.append(new StubText(text));
  }

  getElementById(id) {
    if (this.getAttribute('id') === String(id)) return this;
    for (const child of this.children) {
      const found = child.getElementById(id);
      if (found) return found;
    }
    return null;
  }

  querySelectorAll(selector) {
    const parsed = parseSelector(selector);
    const found = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (matchParsed(child, parsed)) found.push(child);
        walk(child);
      }
    };
    walk(this);
    return found;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  matches(selector) {
    return matchParsed(this, parseSelector(selector));
  }

  closest(selector) {
    const parsed = parseSelector(selector);
    let node = this;
    while (node) {
      if (node.nodeType === 1 && matchParsed(node, parsed)) return node;
      node = node.parentNode;
    }
    return null;
  }

  addEventListener(type, handler) {
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    this._listeners.get(type).push(handler);
  }

  removeEventListener(type, handler) {
    const handlers = this._listeners.get(type);
    if (!handlers) return;
    const index = handlers.indexOf(handler);
    if (index !== -1) handlers.splice(index, 1);
  }

  getListeners(type) {
    return this._listeners.get(type) ?? [];
  }

  dispatch(type, init = {}) {
    return dispatchEvent(this, { type, ...init });
  }

  focus() {
    const doc = globalThis.document;
    if (doc?.activeElement && doc.activeElement !== this) doc.activeElement.focused = false;
    this.focused = true;
    if (doc) doc.activeElement = this;
  }

  blur() {
    this.focused = false;
    if (globalThis.document?.activeElement === this) globalThis.document.activeElement = null;
  }
}

function dispatchEvent(node, init) {
  const event = {
    ...init,
    type: init.type,
    target: node,
    currentTarget: node,
    prevented: false,
    preventDefault() {
      this.prevented = true;
    },
  };

  let current = node;
  while (current) {
    event.currentTarget = current;
    for (const handler of current.getListeners(event.type).slice()) handler(event);
    current = current.parentNode;
  }
  return event;
}

function findTagEnd(html, start) {
  let i = start + 1;
  let quote = null;
  while (i < html.length) {
    const ch = html[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
    i += 1;
  }
  return html.length;
}

function parseAttributes(raw) {
  const attrs = [];
  const attr = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let match;
  while ((match = attr.exec(raw))) {
    attrs.push([match[1].toLowerCase(), decodeEntities(match[2] ?? match[3] ?? match[4] ?? '')]);
  }
  return attrs;
}

function parseFragment(html, parent) {
  const stack = [parent];
  let i = 0;

  while (i < html.length) {
    if (html[i] === '<') {
      if (html.startsWith('<!--', i)) {
        const end = html.indexOf('-->', i);
        i = end === -1 ? html.length : end + 3;
        continue;
      }
      if (html[i + 1] === '!') {
        const end = html.indexOf('>', i);
        i = end === -1 ? html.length : end + 1;
        continue;
      }
      if (html[i + 1] === '/') {
        const end = html.indexOf('>', i);
        const tag = html.slice(i + 2, end).trim().toLowerCase();
        for (let j = stack.length - 1; j > 0; j -= 1) {
          if (stack[j].tagName.toLowerCase() === tag) {
            stack.length = j;
            break;
          }
        }
        i = end + 1;
        continue;
      }

      const tagMatch = /^<([a-zA-Z][^\s>/]*)/.exec(html.slice(i));
      if (!tagMatch) {
        stack[stack.length - 1].appendText('<');
        i += 1;
        continue;
      }

      const tag = tagMatch[1].toLowerCase();
      const end = findTagEnd(html, i);
      const attrRaw = html.slice(i + tagMatch[1].length + 1, end);
      const selfClosing = html[end - 1] === '/';
      const element = new StubElement(tag);
      for (const [name, value] of parseAttributes(attrRaw)) element.setAttribute(name, value);
      stack[stack.length - 1].append(element);
      i = end + 1;

      if (VOID_TAGS.has(tag) || selfClosing) continue;

      if (RAW_TAGS.has(tag)) {
        const close = `</${tag}>`;
        const closeIndex = html.toLowerCase().indexOf(close, i);
        const raw = closeIndex === -1 ? html.slice(i) : html.slice(i, closeIndex);
        if (tag === 'textarea') element.value = decodeEntities(raw);
        else element.appendText(raw);
        i = closeIndex === -1 ? html.length : closeIndex + close.length;
        continue;
      }

      stack.push(element);
      continue;
    }

    const next = html.indexOf('<', i);
    const text = html.slice(i, next === -1 ? html.length : next);
    if (text.trim() !== '') stack[stack.length - 1].appendText(decodeEntities(text));
    i = next === -1 ? html.length : next;
  }
}

/**
 * Install a fresh DOM for one page import.
 *
 * @param {{ html?: string }} [options] HTML to parse into the document.
 */
export function installDom({ html = '' } = {}) {
  const root = new StubElement('html');
  if (html) parseFragment(html, root);

  const documentElement = root.querySelector('html') ?? root;
  const body = root.querySelector('body') ?? root;
  const documentListeners = new Map();
  const windowListeners = new Map();

  const addInto = (map) => (type, handler) => {
    if (!map.has(type)) map.set(type, []);
    map.get(type).push(handler);
  };
  const removeIn = (map) => (type, handler) => {
    const handlers = map.get(type);
    if (!handlers) return;
    const index = handlers.indexOf(handler);
    if (index !== -1) handlers.splice(index, 1);
  };

  const store = new Map();
  const localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };

  const document = {
    nodeType: 9,
    documentElement,
    body,
    activeElement: body,
    hidden: false,
    getElementById: (id) => root.getElementById(id),
    querySelector: (selector) => root.querySelector(selector),
    querySelectorAll: (selector) => root.querySelectorAll(selector),
    createElement: (tagName) => new StubElement(tagName),
    addEventListener: addInto(documentListeners),
    removeEventListener: removeIn(documentListeners),
  };

  const rafQueue = new Map();
  let rafId = 0;

  const window = {
    document,
    location: { protocol: 'http:', href: 'http://localhost:8000/' },
    devicePixelRatio: 1,
    localStorage,
    addEventListener: addInto(windowListeners),
    removeEventListener: removeIn(windowListeners),
    requestAnimationFrame: (callback) => {
      rafId += 1;
      rafQueue.set(rafId, callback);
      return rafId;
    },
    cancelAnimationFrame: (id) => rafQueue.delete(id),
  };

  globalThis.document = document;
  globalThis.window = window;
  globalThis.localStorage = localStorage;
  globalThis.HTMLElement = StubElement;
  globalThis.requestAnimationFrame = window.requestAnimationFrame;
  globalThis.cancelAnimationFrame = window.cancelAnimationFrame;

  const fire = (node, type, init = {}) => {
    if (!node) throw new Error(`Cannot fire ${type}: missing target`);
    return node.dispatch(type, { type, ...init });
  };

  return {
    root,
    document,
    window,

    el: (id) => root.getElementById(id),
    qs: (selector) => root.querySelector(selector),
    qsa: (selector) => root.querySelectorAll(selector),

    fire,
    click: (node) => fire(node, 'click'),
    input: (node, value) => {
      node.value = String(value);
      return fire(node, 'input');
    },
    key: (node, key) => fire(node, 'keydown', { key }),
    focus: (node) => {
      node.focus();
      return node;
    },
    activeElement: () => document.activeElement,
  };
}
