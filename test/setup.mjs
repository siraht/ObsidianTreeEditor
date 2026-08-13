if (typeof globalThis.window !== "undefined") {
  Object.defineProperty(globalThis.window.document, "win", {
    configurable: true,
    value: globalThis.window,
  });
  globalThis.window.createEl = function createEl(tag, options) {
    const element = this.document.createElement(tag);
    if (typeof options === "string") element.textContent = options;
    return element;
  };
}
