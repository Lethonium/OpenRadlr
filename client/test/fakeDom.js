// A small fake DOM for view tests: elements with attributes, children, listeners and focus, no browser.
export function fakeEl(tag = "div") {
  const listeners = new Map();
  const attrs = new Map();
  const el = {
    tagName: tag.toUpperCase(), dataset: {}, hidden: false, children: [], parent: null, textContent: "", innerHTML: "", className: "",
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    setAttribute(name, value) { attrs.set(name, String(value)); },
    removeAttribute(name) { attrs.delete(name); },
    getAttribute(name) { return attrs.has(name) ? attrs.get(name) : null; },
    append(...kids) { for (const kid of kids) { kid.parent = el; el.children.push(kid); } },
    replaceChildren(...kids) { el.children = []; el.append(...kids); },
    contains(other) { for (let node = other; node; node = node.parent) if (node === el) return true; return false; },
    focus() { el.focused = (el.focused ?? 0) + 1; el.ownerDoc && (el.ownerDoc.activeElement = el); },
    fire(type, event = {}) { for (const fn of [...(listeners.get(type) ?? [])]) fn({ target: el, ...event }); },
    listenerCount(type) { return listeners.get(type)?.size ?? 0; },
    all() { return el.children.flatMap((kid) => [kid, ...kid.all()]); },
    style: { props: {}, setProperty(name, value) { this.props[name] = value; } },
    /** Only tag names ("button"), enough for click delegation. */
    closest(tagName) { for (let node = el; node; node = node.parent) if (node.tagName === tagName.toUpperCase()) return node; return null; },
  };
  return el;
}

export function fakeDoc() {
  const doc = fakeEl("document");
  doc.createElement = (tag) => {
    const el = fakeEl(tag);
    el.ownerDocument = doc;
    el.ownerDoc = doc;
    return el;
  };
  doc.body = fakeEl("body");
  return doc;
}

export const fakeNarrow = (matches) => ({ matches, addEventListener() {}, removeEventListener() {} });
