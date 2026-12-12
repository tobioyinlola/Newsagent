import { useEffect, useRef, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";

export type Pill = { label: string; tilt: number; icon: ReactNode };

/**
 * The pills fall into a heap and can be picked up, thrown and stacked. The physics library loads only when the section
 * scrolls into view. Visitors who ask for reduced motion get the same pills laid out still.
 */
export function PillPile({ pills }: { pills: Pill[] }) {
  const reduce = useReducedMotion();
  const box = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el || reduce) return;
    let stop = () => {};
    let cancelled = false;
    const io = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      const Matter = (await import("matter-js")).default;
      if (cancelled) return;
      stop = start(Matter, el);
    }, { rootMargin: "0px 0px -15% 0px" });
    io.observe(el);
    return () => { cancelled = true; io.disconnect(); stop(); };
  }, [reduce]);

  return (
    <ul ref={box} className={reduce ? "cf-pile-still" : "cf-pile-live"} aria-label="What slows founders down">
      {pills.map((p, i) => (
        <li key={p.label} className="cf-pill" data-pill style={reduce ? { transform: `rotate(${p.tilt}deg)` } : { opacity: 0 }} data-order={i}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p.icon}</svg>
          <span>{p.label}</span>
        </li>
      ))}
    </ul>
  );
}

function start(Matter: typeof import("matter-js"), el: HTMLUListElement) {
  const { Engine, Bodies, Body, Composite, Mouse, MouseConstraint, Sleeping } = Matter;
  const nodes = Array.from(el.querySelectorAll<HTMLElement>("[data-pill]"));
  let width = el.clientWidth;
  let height = el.clientHeight;
  const engine = Engine.create({ enableSleeping: true });
  engine.gravity.y = 1.1;
  const wall = (x: number, y: number, w: number, h: number) => Bodies.rectangle(x, y, w, h, { isStatic: true });
  let walls: Matter.Body[] = [];
  const buildWalls = () => {
    Composite.remove(engine.world, walls);
    // Thick walls, so a hard throw cannot pass through them.
    walls = [wall(width / 2, height + 300, width * 3 + 1200, 600), wall(-300, height / 2 - 600, 600, height + 2400), wall(width + 300, height / 2 - 600, 600, height + 2400)];
    Composite.add(engine.world, walls);
  };
  buildWalls();

  const bodies = nodes.map((node, i) => {
    const w = node.offsetWidth, h = node.offsetHeight;
    const body = Bodies.rectangle(width * (0.2 + Math.random() * 0.6), -h - i * 90, w, h, {
      chamfer: { radius: h / 2 }, restitution: 0.35, friction: 0.4, frictionAir: 0.012, angle: (Math.random() - 0.5) * 1.2,
    });
    Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.08);
    return body;
  });
  // Released one after another so they rain down rather than arrive as a block.
  const timers = bodies.map((b, i) => window.setTimeout(() => Composite.add(engine.world, b), 120 + i * 260));

  // Picking up: our own pointer handling, so a finger on empty space still scrolls the page.
  const mouse = Mouse.create(el);
  const m = mouse as unknown as { element: HTMLElement; mousemove: EventListener; mousedown: EventListener; mouseup: EventListener; mousewheel: EventListener; touchmove: EventListener; touchstart: EventListener; touchend: EventListener };
  for (const [ev, fn] of [["mousemove", m.mousemove], ["mousedown", m.mousedown], ["mouseup", m.mouseup], ["mousewheel", m.mousewheel], ["DOMMouseScroll", m.mousewheel], ["touchmove", m.touchmove], ["touchstart", m.touchstart], ["touchend", m.touchend]] as const) el.removeEventListener(ev, fn);
  const drag = MouseConstraint.create(engine, { mouse, constraint: { stiffness: 0.25, damping: 0.1, render: { visible: false } } });
  Composite.add(engine.world, drag);
  const place = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    mouse.position.x = e.clientX - r.left; mouse.position.y = e.clientY - r.top;
  };
  const down = (e: PointerEvent) => {
    if (!(e.target as HTMLElement).closest("[data-pill]")) return;
    place(e); mouse.button = 0; mouse.mousedownPosition.x = mouse.position.x; mouse.mousedownPosition.y = mouse.position.y;
    el.setPointerCapture(e.pointerId); el.dataset.held = "1";
  };
  const move = (e: PointerEvent) => { if (mouse.button === 0) place(e); };
  const up = () => { mouse.button = -1; delete el.dataset.held; };
  el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);

  let raf = 0, visible = true;
  const paint = () => {
    bodies.forEach((b, i) => {
      const n = nodes[i];
      n.style.opacity = "1";
      n.style.transform = `translate(${b.position.x - n.offsetWidth / 2}px, ${b.position.y - n.offsetHeight / 2}px) rotate(${b.angle}rad)`;
      n.style.zIndex = drag.body === b ? "30" : "";
    });
  };
  // Keeps every pill on the stage: no faster than a throw can reasonably be, and one that still escapes is put back.
  const keep = () => bodies.forEach((b) => {
    const v = b.velocity, speed = Math.hypot(v.x, v.y);
    if (speed > 28) Body.setVelocity(b, { x: (v.x / speed) * 28, y: (v.y / speed) * 28 });
    const out = b.position.x < -20 || b.position.x > width + 20 || b.position.y > height + 60;
    if (out) { Body.setPosition(b, { x: Math.min(Math.max(b.position.x, 60), width - 60), y: height - 40 }); Body.setVelocity(b, { x: 0, y: 0 }); }
  });
  const tick = () => {
    if (visible) { Engine.update(engine, 1000 / 60); keep(); paint(); }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  const watch = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { rootMargin: "200px" });
  watch.observe(el);
  const ro = new ResizeObserver(() => {
    const w = el.clientWidth, h = el.clientHeight;
    if (w === width && h === height) return;
    width = w; height = h; buildWalls();
    bodies.forEach((b) => { if (b.position.x > width - 20) Body.setPosition(b, { x: width - 60, y: b.position.y }); Sleeping.set(b, false); });
  });
  ro.observe(el);

  return () => {
    cancelAnimationFrame(raf); timers.forEach(clearTimeout); watch.disconnect(); ro.disconnect();
    el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
    Composite.clear(engine.world, false); Engine.clear(engine);
  };
}
