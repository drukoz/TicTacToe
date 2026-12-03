/**
 * Minimal DOM and canvas stub, just enough for main.js to run in Node.
 *
 * The page module touches a handful of browser APIs: the elements it looks up
 * by id, the `[data-dir]` buttons, window keydown/resize, requestAnimationFrame,
 * devicePixelRatio, localStorage and ResizeObserver. This module fakes all of
 * them, records events, and lets a test drive time with `runFrames(ms)`.
 */

class StubElement {
  constructor(id, tagName) {
    this.id = id;
    this.tagName = tagName;
    this.textContent = '';
    this.dataset = {};
    this.listeners = new Map();
    this.classes = new Set();
    this.classList = {
      toggle: (name, on) => (on ? this.classes.add(name) : this.classes.delete(name)),
      add: (name) => this.classes.add(name),
      remove: (name) => this.classes.delete(name),
      contains: (name) => this.classes.has(name),
    };
  }

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }

  /** Fire `type` handlers, as a user interaction would. */
  dispatch(type, extra = {}) {
    for (const handler of this.listeners.get(type) ?? []) {
      handler({ type, target: this, preventDefault() {}, ...extra });
    }
  }

  blur() {}
  focus() {}
}

/**
 * main.js asks `event.target instanceof HTMLElement`, so the stub elements must
 * sit under that constructor, as real DOM nodes do.
 */
export class HTMLElement extends StubElement {}
class HTMLCanvasElement extends HTMLElement {}
class HTMLButtonElement extends HTMLElement {}
class HTMLSelectElement extends HTMLElement {}

/** Canvas 2D context that swallows every drawing call. */
function stubContext() {
  return new Proxy(
    { canvas: null },
    {
      get: (target, prop) => (prop in target ? target[prop] : () => {}),
      set: (target, prop, value) => {
        target[prop] = value;
        return true;
      },
    },
  );
}

/**
 * Install the stub globals. Call before importing the page module.
 *
 * @param {object} [options]
 * @param {number} [options.cssSize=480] CSS width of the canvas in pixels
 * @param {number} [options.dpr=2] device pixel ratio
 * @param {string} [options.seedBest] value pre-stored under the best-score key
 * @returns stubbed environment plus input and time helpers
 */
export function installDom({ cssSize = 480, dpr = 2, seedBest } = {}) {
  const store = new Map();
  if (seedBest !== undefined) store.set('snake.best', seedBest);

  const canvas = new HTMLCanvasElement('board', 'CANVAS');
  canvas.clientWidth = cssSize;
  canvas.clientHeight = cssSize;
  canvas.width = cssSize;
  canvas.height = cssSize;
  canvas.getContext = () => stubContext();

  const elements = new Map([['board', canvas]]);
  const classes = {
    P: HTMLElement,
    BUTTON: HTMLButtonElement,
    SELECT: HTMLSelectElement,
  };
  for (const [id, tag] of [
    ['score', 'P'],
    ['fill', 'P'],
    ['best', 'P'],
    ['status', 'P'],
    ['start', 'BUTTON'],
    ['speed', 'SELECT'],
  ]) {
    const Tag = classes[tag];
    elements.set(id, new Tag(id, tag));
  }

  const pads = [0, 3, 2, 1].map((dir) => {
    const pad = new HTMLButtonElement('', 'BUTTON');
    pad.dataset.dir = String(dir);
    return pad;
  });
  const body = new HTMLElement('', 'BODY');

  const windowListeners = new Map();
  const documentListeners = new Map();
  const addInto = (map) => (type, handler) => {
    if (!map.has(type)) map.set(type, []);
    map.get(type).push(handler);
  };
  const fire = (map, type, event = {}) => {
    for (const handler of map.get(type) ?? []) {
      handler({ type, target: body, preventDefault() {}, ...event });
    }
  };

  let rafQueue = [];
  let clock = 0;

  globalThis.HTMLElement = HTMLElement;
  globalThis.ResizeObserver = class {
    constructor(callback) {
      this.callback = callback;
    }
    observe() {}
    disconnect() {}
  };
  globalThis.document = {
    hidden: false,
    body,
    getElementById: (id) => elements.get(id) ?? null,
    querySelectorAll: (selector) => (selector === '[data-dir]' ? pads : []),
    addEventListener: addInto(documentListeners),
  };
  globalThis.window = {
    location: { protocol: 'http:', href: 'http://localhost:8000/' },
    devicePixelRatio: dpr,
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
    addEventListener: addInto(windowListeners),
    requestAnimationFrame: (callback) => {
      rafQueue.push(callback);
      return rafQueue.length;
    },
  };

  /**
   * Press a key as if `target` had focus.
   *
   * @returns the event, so a test can read `event.prevented`
   */
  function pressKey(name, target = body) {
    const event = { type: 'keydown', key: name, target, prevented: false };
    event.preventDefault = () => {
      event.prevented = true;
    };
    for (const handler of windowListeners.get('keydown') ?? []) handler(event);
    return event;
  }

  return {
    elements,
    canvas,
    pads,
    body,
    store,

    /** Element by id, as the page uses it. */
    el: (id) => elements.get(id),

    /** Press a key as if the body had focus. */
    key: (name) => pressKey(name),

    /** Press a key while a form control (button, select, ...) has focus. */
    keyOn: (name, element) => pressKey(name, element),

    /** Click one of the on-screen arrow buttons. */
    clickPad: (dir) => pads.find((pad) => pad.dataset.dir === String(dir)).dispatch('click'),

    /** Change the speed selector and fire its change event. */
    setSpeed: (value) => {
      const select = elements.get('speed');
      select.value = String(value);
      select.dispatch('change');
    },

    /** Advance the clock in ~16 ms slices, running one rAF batch per slice. */
    runFrames(ms, slice = 16) {
      for (let elapsed = 0; elapsed < ms; elapsed += slice) {
        clock += slice;
        const batch = rafQueue;
        rafQueue = [];
        for (const callback of batch) callback(clock);
      }
    },

    resize(width) {
      canvas.clientWidth = width;
      canvas.clientHeight = width;
      fire(windowListeners, 'resize');
    },

    hideTab(hidden = true) {
      globalThis.document.hidden = hidden;
      fire(documentListeners, 'visibilitychange');
    },
  };
}

/** rng value that makes snake.js `placeFood` choose free-cell `index`. */
export function rngFor(index, total) {
  return () => (index + 0.5) / total;
}
