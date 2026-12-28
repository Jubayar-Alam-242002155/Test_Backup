// Tiny Chrome DevTools Protocol driver (no Puppeteer/Playwright dependency). Node 24 has a global WebSocket.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

export async function launchChrome(chromePath, profileDir, port) {
  const proc = spawn(chromePath, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1366,900', 'about:blank',
  ], { stdio: 'ignore' });
  let targets;
  for (let i = 0; i < 50; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (targets.length) break; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  const consoleErrors = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      consoleErrors.push(`${msg.params.entry.text} ${msg.params.entry.url ?? ''}`);
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const i = ++id;
    pending.set(i, { resolve, reject });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');

  let metrics = null; // the viewport() override in effect, restored after screenshots
  const evaluate = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const waitFor = async (expr, what, timeoutMs = 15_000) => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      if (await evaluate(expr).catch(() => false)) return;
      if (Date.now() > deadline) throw new Error(`Timed out waiting for: ${what}`);
      await new Promise((r) => setTimeout(r, 150));
    }
  };
  const js = (s) => JSON.stringify(s);
  const api = {
    consoleErrors,
    evaluate,
    /** Forces the light or dark colour scheme (headless Chrome follows the OS otherwise). */
    colorScheme: (value) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] }),
    /** Real (trusted) key press, e.g. 'Escape': synthetic events can't close a <dialog>. */
    press: async (key) => {
      const codes = { Escape: 27, Enter: 13, Tab: 9, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39 };
      for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: codes[key] ?? 0 });
    },
    /** A real mouse drag (press, move in steps, release) in viewport coordinates. `during` runs before the release. */
    drag: async (x1, y1, x2, y2, during) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1 });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', buttons: 1, clickCount: 1 });
      const steps = 12;
      for (let i = 1; i <= steps; i++) {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + ((x2 - x1) * i) / steps, y: y1 + ((y2 - y1) * i) / steps, button: 'left', buttons: 1 });
        await new Promise((r) => setTimeout(r, 16));
      }
      if (during) await during();
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', buttons: 0, clickCount: 1 });
    },
    /** Emulates a viewport size (mobile layout checks); call with no arguments to reset. */
    viewport: (width, height) => {
      metrics = width ? { width, height, deviceScaleFactor: 1, mobile: width < 768 } : null;
      return metrics ? send('Emulation.setDeviceMetricsOverride', metrics) : send('Emulation.clearDeviceMetricsOverride');
    },
    waitFor,
    goto: async (url) => { await send('Page.navigate', { url }); await waitFor(`document.readyState === 'complete'`, 'page load'); },
    waitText: (text, timeoutMs) => waitFor(`document.body.innerText.includes(${js(text)})`, `text "${text}"`, timeoutMs),
    hasText: (text) => evaluate(`document.body.innerText.includes(${js(text)})`),
    /** Clicks the first visible button/link/option whose text starts with `text`. */
    click: async (text) => {
      await waitFor(`!![...document.querySelectorAll('button,a,[role=option]')].find(e => e.offsetParent !== null && e.innerText.trim().startsWith(${js(text)}) && !e.disabled)`, `clickable "${text}"`);
      await evaluate(`[...document.querySelectorAll('button,a,[role=option]')].find(e => e.offsetParent !== null && e.innerText.trim().startsWith(${js(text)}) && !e.disabled).click()`);
    },
    /** Types into an input the way a user does, so React sees it. */
    type: async (selector, text) => {
      await waitFor(`!!document.querySelector(${js(selector)})`, selector);
      await evaluate(`(() => { const el = document.querySelector(${js(selector)}); el.focus(); el.select?.(); })()`);
      await send('Input.insertText', { text });
    },
    select: async (selector, value) => {
      await waitFor(`!!document.querySelector(${js(selector)})`, selector);
      await evaluate(`(() => { const el = document.querySelector(${js(selector)});
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, ${js(String(value))});
        el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    },
    check: async (labelText) => {
      await waitFor(`!![...document.querySelectorAll('label')].find(l => l.innerText.includes(${js(labelText)}))`, `checkbox "${labelText}"`);
      await evaluate(`[...document.querySelectorAll('label')].find(l => l.innerText.includes(${js(labelText)})).querySelector('input').click()`);
    },
    /**
     * Full-page screenshot. The viewport is grown to the page height first (instead of
     * captureBeyondViewport) so fixed layers such as the app's background cover the whole image.
     * With a modal open the page can't scroll, so the visible viewport is captured as is.
     */
    screenshot: async (file) => {
      // Let entrance animations finish (infinite ones such as spinners and skeletons excepted).
      await evaluate(`Promise.race([
        Promise.all(document.getAnimations()
          .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => {}))),
        new Promise((r) => setTimeout(r, 2000)),
      ])`);
      const [width, height, full, modal] = await evaluate(`[innerWidth, innerHeight, document.documentElement.scrollHeight, !!document.querySelector('dialog[open]')]`);
      const grow = !modal && full > height;
      if (grow) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: full, deviceScaleFactor: 1, mobile: width < 768 });
        await evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
      }
      try {
        const { data } = await send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(file, Buffer.from(data, 'base64'));
      } finally {
        if (grow) await (metrics ? send('Emulation.setDeviceMetricsOverride', metrics) : send('Emulation.clearDeviceMetricsOverride'));
      }
    },
    close: () => { try { ws.close(); } catch { /* ignore */ } proc.kill('SIGKILL'); },
  };
  return api;
}
