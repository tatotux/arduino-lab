import test from "node:test";
import assert from "node:assert/strict";
import {
  project,
  node,
  validate,
  createRuntime,
  step,
  compile,
  pinout,
} from "../public/engine.js";
import { EXAMPLES } from "../public/examples.js";
function graph(type, params = {}) {
  const p = project(),
    a = node("switch", 0, 0, { pin: "2" }),
    b = node("switch", 0, 160, { pin: "3" }),
    n = node(type, 300, 0, params),
    out = node("led", 600, 0, { pin: "13" });
  p.nodes = [a, b, n, out];
  p.wires = [
    { from: a.id, to: n.id, port: 0 },
    { from: n.id, to: out.id, port: 0 },
  ];
  if (
    ["and", "or", "xor", "nand", "nor", "latch", "counter", "compare"].includes(
      type,
    )
  )
    p.wires.push({ from: b.id, to: n.id, port: 1 });
  return { p, a, b, n, out, r: createRuntime() };
}
test("all starter circuits validate and generate Arduino programs with documented pins", () => {
  for (const e of EXAMPLES) {
    const p = e.create();
    assert.deepEqual(validate(p).errors, [], e.name);
    assert.deepEqual(validate(p).warnings, [], e.name);
    assert.match(compile(p), /void setup\(\)/);
    assert.match(compile(p), /void loop\(\)/);
    assert.ok(pinout(p).length);
    step(p, createRuntime());
  }
});
test("logic truth tables for all binary gates", () => {
  const expected = {
    and: [0, 0, 0, 1],
    or: [0, 1, 1, 1],
    xor: [0, 1, 1, 0],
    nand: [1, 1, 1, 0],
    nor: [1, 0, 0, 0],
  };
  for (const [type, table] of Object.entries(expected)) {
    const { p, a, b, n, r } = graph(type);
    for (let i = 0; i < 4; i++) {
      step(p, r, { [a.id]: i >> 1, [b.id]: i & 1 });
      assert.equal(r.values[n.id], table[i], type + " " + i);
    }
  }
});
test("NOT and missing input default zero", () => {
  const { p, a, n, r } = graph("not");
  step(p, r, { [a.id]: 0 });
  assert.equal(r.values[n.id], 1);
  step(p, r, { [a.id]: 1 });
  assert.equal(r.values[n.id], 0);
  p.wires = p.wires.filter((w) => w.to !== n.id);
  step(p, r, {});
  assert.equal(r.values[n.id], 1);
  assert.ok(validate(p).warnings.length);
});
test("TON waits full interval, resets when input drops, handles uint32 wrap", () => {
  const { p, a, n, r } = graph("ton", { ms: 100 });
  step(p, r, { [a.id]: 1 });
  for (let i = 0; i < 9; i++) step(p, r, { [a.id]: 1 });
  assert.equal(r.values[n.id], 0);
  step(p, r, { [a.id]: 1 });
  assert.equal(r.values[n.id], 1);
  step(p, r, {});
  assert.equal(r.values[n.id], 0);
  r.now = 0xfffffff0;
  step(p, r, { [a.id]: 1 });
  for (let i = 0; i < 10; i++) step(p, r, { [a.id]: 1 });
  assert.equal(r.values[n.id], 1);
});
test("TOF holds after release and cancels countdown on reactivation", () => {
  const { p, a, n, r } = graph("tof", { ms: 100 });
  step(p, r, { [a.id]: 1 });
  step(p, r, {});
  for (let i = 0; i < 9; i++) step(p, r, {});
  assert.equal(r.values[n.id], 1);
  step(p, r, {});
  assert.equal(r.values[n.id], 0);
  step(p, r, { [a.id]: 1 });
  step(p, r, {});
  step(p, r, { [a.id]: 1 });
  assert.equal(r.values[n.id], 1);
});
test("pulse is edge triggered, non retriggerable while active and fixed duration", () => {
  const { p, a, n, r } = graph("pulse", { ms: 100 });
  step(p, r, { [a.id]: 1 });
  assert.equal(r.values[n.id], 1);
  step(p, r, {});
  step(p, r, { [a.id]: 1 });
  for (let i = 0; i < 8; i++) step(p, r, { [a.id]: 1 });
  assert.equal(r.values[n.id], 0);
  step(p, r, { [a.id]: 1 });
  assert.equal(r.values[n.id], 0);
  step(p, r, {});
  step(p, r, { [a.id]: 1 });
  assert.equal(r.values[n.id], 1);
});
test("RS latches and reset wins simultaneous inputs", () => {
  const { p, a, b, n, r } = graph("latch");
  step(p, r, { [a.id]: 1 });
  step(p, r, {});
  assert.equal(r.values[n.id], 1);
  step(p, r, { [a.id]: 1, [b.id]: 1 });
  assert.equal(r.values[n.id], 0);
});
test("counter counts edges, saturates and resets with priority", () => {
  const { p, a, b, n, r } = graph("counter", { preset: 2 });
  step(p, r, { [a.id]: 1 });
  step(p, r, { [a.id]: 1 });
  assert.equal(r.values[n.id], 1);
  step(p, r, {});
  step(p, r, { [a.id]: 1 });
  assert.equal(r.values[n.id], 2);
  step(p, r, {});
  step(p, r, { [a.id]: 1 });
  assert.equal(r.values[n.id], 2);
  step(p, r, { [a.id]: 1, [b.id]: 1 });
  assert.equal(r.values[n.id], 0);
});
test("analog maps exact end points and clamps PWM and servo", () => {
  for (const index of [5, 6]) {
    const p = EXAMPLES[index].create(),
      input = p.nodes[0],
      out = p.nodes.at(-1),
      r = createRuntime();
    step(p, r, { [input.id]: 0 });
    assert.equal(r.values[out.id], 0);
    step(p, r, { [input.id]: 1023 });
    assert.equal(r.values[out.id], index === 5 ? 255 : 180);
    step(p, r, { [input.id]: 512 });
    assert.equal(r.values[out.id], index === 5 ? 128 : 90);
  }
});
test("rejects pin collisions, incompatible PWM pins, timer conflicts and malformed graph", () => {
  const p = EXAMPLES[0].create();
  p.nodes[1].params.pin = "2";
  assert.match(validate(p).errors.join(), /is shared by/);
  p.nodes[1].params.pin = "13";
  p.nodes.push(node("pwm", 0, 0, { pin: "8" }));
  assert.match(validate(p).errors.join(), /compatible/);
  const s = EXAMPLES[6].create();
  s.nodes.push(node("pwm", 0, 0, { pin: "10" }));
  assert.match(validate(s).errors.join(), /Timer1/);
  assert.ok(validate({}).errors.length);
});
test("rejects cycles, duplicate drivers, bad IDs, and arbitrary compiler injection", () => {
  const { p, n } = graph("and");
  p.wires.push({ from: n.id, to: n.id, port: 0 });
  assert.ok(validate(p).errors.length);
  const q = EXAMPLES[0].create();
  q.nodes[0].params.pin = '2); system("bad")';
  assert.throws(() => compile(q));
  const r = EXAMPLES[0].create();
  r.wires.push({ ...r.wires[0] });
  assert.match(validate(r).errors.join(), /Two wires/);
  const c = project();
  const a = node("not"),
    b = node("not");
  c.nodes = [a, b];
  c.wires = [
    { from: a.id, to: b.id, port: 0 },
    { from: b.id, to: a.id, port: 0 },
  ];
  assert.match(validate(c).errors.join(), /loop/);
});
test("signal ordering is topological, independent of visual and insertion order", () => {
  const p = EXAMPLES[5].create(),
    r = createRuntime(),
    id = p.nodes[0].id,
    out = p.nodes[2].id;
  p.nodes.reverse();
  step(p, r, { [id]: 1023 });
  assert.equal(r.values[out], 255);
});
test("traffic phases have one active lamp at each scan", () => {
  const p = EXAMPLES[7].create(),
    r = createRuntime(),
    out = p.nodes.filter((n) => n.type === "led");
  for (let i = 0; i < 1200; i++) {
    step(p, r);
    assert.equal(
      out.reduce((s, n) => s + r.values[n.id], 0),
      1,
    );
  }
});
