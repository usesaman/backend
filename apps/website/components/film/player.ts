/**
 * Plays a scene from the copies of the real app in public/scenes (made by scripts/capture-app.mjs): the page before an
 * action, the action driven by one number from 0 to 1 (so scrolling plays it both ways), and the page after it.
 * Plain DOM, so the docs (Vue) use the same file.
 */
export type SceneName = 'board' | 'query' | 'desk' | 'ops' | 'wiki' | 'assets' | 'issue' | 'backlog' | 'portal';

/** The size the copies were taken at. */
const W = 1440;
const H = 900;
/** Below this width the camera moves closer and follows the mouse. */
const NARROW = 560;
const CLOSE = 640;
/** When the page after the action takes over. */
const SWAP = 0.72;

type Point = { x: number; y: number };

const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n));
const seg = (p: number, a: number, b: number) => {
  const x = clamp((p - a) / (b - a));
  return x * x * (3 - 2 * x);
};
const mix = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** The part of the window a close-up shows: left, top and width. The height follows the screen. */
const FOCUS: Record<SceneName, [number, number, number]> = {
  board: [250, 60, 1190],
  backlog: [250, 0, 1190],
  issue: [180, 0, 1100],
  query: [250, 40, 1190],
  desk: [230, 190, 960],
  ops: [250, 30, 1190],
  wiki: [260, 60, 1180],
  assets: [220, 20, 1000],
  portal: [230, 250, 980],
};

/** How far a scene is that is played by scrolling: from 70 % of it in view until shortly below the bar at the top. */
export function scrolled(el: Element) {
  const { top, height } = el.getBoundingClientRect();
  const from = innerHeight - height * 0.7;
  const to = Math.min(from - 200, Math.max(90, (innerHeight - height) * 0.25));
  return clamp((from - top) / (from - to));
}

export function createPlayer(screen: HTMLElement, url: string, onReady?: () => void, close = false) {
  const focus = close ? FOCUS[url.slice(url.lastIndexOf('/') + 1) as SceneName] : undefined;
  const stage = document.createElement('div');
  stage.className = 'f-window';
  const frames = ['a', 'b'].map((state) => {
    const frame = document.createElement('iframe');
    frame.tabIndex = -1;
    frame.title = '';
    // No scripts run in the copies; same origin so the player can move things in them.
    frame.setAttribute('sandbox', 'allow-same-origin');
    frame.src = `${url}-${state}.html`;
    stage.append(frame);
    return frame;
  });
  stage.insertAdjacentHTML('beforeend', '<svg class="f-cursor" viewBox="0 0 24 24"><path d="M5 3l14 8.5-6.2 1.2L9.6 19z"/></svg>');
  const cursor = stage.lastElementChild as SVGElement;
  screen.append(stage);

  let progress = 0;
  const loaded = new Set<HTMLIFrameElement>();
  const find = (name: string) => frames[0].contentDocument?.querySelector<HTMLElement>(`[data-sc="${name}"]`) ?? null;
  // Measured anew every time: nothing in the copies is moved, and their layout can still settle after loading.
  const rect = (el: Element) => el.getBoundingClientRect();
  const middle = (el: Element): Point => {
    const r = rect(el);
    return { x: r.x + Math.min(r.width / 2, 260), y: r.y + Math.min(r.height / 2, 130) };
  };

  function theme() {
    const dark = document.documentElement.classList.contains('dark');
    for (const frame of loaded) {
      const html = frame.contentDocument!.documentElement;
      html.classList.toggle('dark', dark);
      html.classList.toggle('light', !dark);
      html.setAttribute('data-theme', dark ? 'dark' : 'light');
      html.style.colorScheme = dark ? 'dark' : 'light';
    }
  }

  function write(el: HTMLElement, text: string) {
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      (el as HTMLInputElement).value = text;
      // The query editor shows its text on a layer below a see-through textarea.
      const layer = el.previousElementSibling as HTMLElement | null;
      if (layer?.tagName === 'PRE') {
        layer.dataset.placeholder ??= layer.innerHTML;
        if (text) layer.textContent = text;
        else layer.innerHTML = layer.dataset.placeholder;
      }
    } else {
      el.textContent = text;
      el.closest('[contenteditable]')?.querySelectorAll<HTMLElement>('[data-slate-placeholder]').forEach((n) => (n.style.display = text ? 'none' : ''));
      el.classList.toggle('is-editor-empty', !text);
    }
  }

  let lifted: HTMLElement | undefined;
  /** A copy of what is dragged, above everything, so no list can cut it off or scroll away with it. */
  function ghost(el: HTMLElement) {
    if (!lifted?.isConnected) {
      lifted = el.cloneNode(true) as HTMLElement;
      lifted.removeAttribute('data-sc');
      el.ownerDocument.body.append(lifted);
    }
    const r = rect(el);
    lifted.style.cssText = `position:fixed;z-index:999;left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px;margin:0;box-shadow:0 18px 30px -12px rgb(0 0 0 / .4)`;
    return lifted;
  }

  let ready = false;
  let wanted = true;
  const reveal = () => (stage.style.opacity = ready && wanted ? '' : '0');
  reveal();

  function draw() {
    if (!ready) return;
    const p = progress;
    const after = p >= SWAP;
    frames[0].style.visibility = after ? 'hidden' : 'visible';
    frames[1].style.visibility = after ? 'visible' : 'hidden';

    const type = find('type');
    const from = find('from');
    const to = find('to');
    const click = find('click');
    const rest: Point = focus ? { x: focus[0] + focus[2] * 0.72, y: focus[1] + focus[2] * 0.45 } : { x: W * 0.62, y: H * 0.72 };
    let mouse = rest;
    let down = false;
    let aim: Point | undefined;
    if (from && to) {
      const start = middle(from);
      // Up into a list above (the backlog) the drag ends at its foot; sideways into a column of the board it keeps its height.
      const box = rect(to);
      const end = box.bottom < start.y ? { x: middle(to).x, y: box.bottom - 12 } : { x: middle(to).x, y: Math.max(start.y, box.y + 130) };
      const drag = seg(p, 0.3, 0.68);
      mouse = p < 0.3 ? mix(rest, start, seg(p, 0, 0.24)) : mix(start, end, drag);
      down = p >= 0.27 && !after;
      aim = p < 0.3 ? start : after ? end : mouse;
      const card = ghost(from);
      card.style.display = down ? '' : 'none';
      card.style.transform = `translate(${mouse.x - start.x}px, ${mouse.y - start.y}px) rotate(-2deg)`;
      from.style.opacity = down ? '0.35' : '';
    } else if (type) {
      const text = type.dataset.text ?? '';
      const at = middle(type);
      write(type, text.slice(0, Math.round(text.length * clamp((p - 0.14) / 0.42))));
      mouse = mix(rest, at, seg(p, 0, 0.12));
      if (click) mouse = mix(mouse, middle(click), seg(p, 0.58, 0.68));
      down = (p > 0.11 && p < 0.14) || (!!click && p >= 0.68 && !after);
    } else if (click) {
      mouse = mix(rest, middle(click), seg(p, 0.05, 0.55));
      down = p >= 0.62 && !after;
    }
    const target = click ?? type;
    aim ??= target ? middle(type && !(click && p >= 0.62) ? type : target) : mouse;
    if (after) mouse = mix(mouse, rest, seg(p, 0.8, 1));

    const width = screen.clientWidth;
    // Narrow screens get closer still, and the camera follows the mouse.
    const narrow = width < NARROW;
    const seen = narrow ? CLOSE : (focus?.[2] ?? W);
    const scale = width / seen;
    const view = { w: seen, h: screen.clientHeight / scale };
    const x = clamp(narrow ? aim.x - view.w / 2 : (focus?.[0] ?? 0), 0, W - view.w);
    const y = clamp(narrow ? aim.y - view.h / 2 : (focus?.[1] ?? 0), 0, Math.max(0, H - view.h));
    stage.style.transform = `scale(${scale}) translate(${-x}px, ${-y}px)`;
    cursor.style.transform = `translate(${mouse.x - 5}px, ${mouse.y - 3}px) scale(${down ? 0.82 : 1})`;
  }

  for (const frame of frames) {
    frame.addEventListener('load', () => {
      const doc = frame.contentDocument;
      if (!doc?.body?.childElementCount) return;
      loaded.add(frame);
      theme();
      // Scroll positions can only be set once the styles are there.
      requestAnimationFrame(() => {
        doc.querySelectorAll<HTMLElement>('[data-scroll]').forEach((el) => (el.scrollTop = Number(el.dataset.scroll)));
        if (loaded.size < 2) return;
        ready = true;
        draw();
        reveal();
        onReady?.();
      });
    });
  }
  const themes = new MutationObserver(theme);
  themes.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  const sizes = new ResizeObserver(draw);
  sizes.observe(screen);

  return {
    set(next: number) {
      progress = clamp(next);
      draw();
    },
    show(visible: boolean) {
      wanted = visible;
      reveal();
    },
    destroy() {
      themes.disconnect();
      sizes.disconnect();
      stage.remove();
    },
  };
}
