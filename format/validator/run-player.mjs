// Node only: load a card's page (its own loader and player) in a vm with stubbed browser APIs, with no input.
// Returns every AudioBuffer it rendered on load, and any forbidden API it touched (SPEC 3.1).
// The page's own code runs here, so only use it on cards you mean to test.
import vm from 'node:vm';

export function makeRunner() {
  return (loaderText, digits) => {
    const bufs = [], forbidden = new Set();
    class AudioBuffer { constructor(o) { this.a = new Float32Array(o.length); bufs.push(this.a); this.duration = o.length / 44100; } getChannelData() { return this.a; } }
    const stub = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : stub(), apply: () => stub(), construct: () => stub(), set: () => true });
    const trap = name => new Proxy(function () {}, { get: () => trap(name), apply: () => { forbidden.add(name); return stub(); }, construct: () => { forbidden.add(name); return stub(); } });
    const ctx = { N: { innerText: digits, innerHTML: '', append() {} }, document: stub(), navigator: stub(), AudioBuffer, AudioContext: stub(), Audio: stub(),
      URL: stub(), Blob: stub(), MediaMetadata: stub(), setTimeout: f => f(),
      fetch: trap('fetch'), XMLHttpRequest: trap('XMLHttpRequest'), WebSocket: trap('WebSocket'), EventSource: trap('EventSource'),
      localStorage: trap('localStorage'), sessionStorage: trap('sessionStorage'), indexedDB: trap('indexedDB') };
    vm.createContext(ctx);
    vm.runInContext('Math.random=function(){F.add("Math.random");return .5};Date.now=function(){F.add("Date.now");return 0};performance={now(){F.add("performance.now");return 0}}', Object.assign(ctx, { F: forbidden }));
    delete ctx.F;
    vm.runInContext('var F;' + loaderText, Object.assign(ctx, { F: forbidden }), { timeout: 120000 });
    return { buffers: bufs, forbidden: [...forbidden] };
  };
}
