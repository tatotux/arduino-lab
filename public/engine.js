import { t } from "./i18n.js";
export const SCAN_MS = 10;
const kind = (name, group, inputs, symbol, defaults = {}, physical = null) => ({
  name,
  group,
  inputs,
  symbol,
  defaults,
  physical,
});
export const KINDS = {
  button: kind(t("Push button"), t("Inputs"), [], "↧", { pin: "2" }, "input"),
  switch: kind(t("Switch"), t("Inputs"), [], "⏻", { pin: "3" }, "input"),
  analog: kind(t("Potentiometer"), t("Inputs"), [], "◴", { pin: "A0" }, "analog"),
  constant: kind(t("Constant"), t("Inputs"), [], "#", { value: 1 }),
  clock: kind(t("Clock"), t("Inputs"), [], "↻", {
    period: 1000,
    on: 500,
    phase: 0,
  }),
  and: kind("AND", t("Logic"), ["A", "B"], "&"),
  or: kind("OR", t("Logic"), ["A", "B"], "≥1"),
  xor: kind("XOR", t("Logic"), ["A", "B"], "=1"),
  nand: kind("NAND", t("Logic"), ["A", "B"], "!&"),
  nor: kind("NOR", t("Logic"), ["A", "B"], "!≥1"),
  not: kind("NOT", t("Logic"), ["IN"], "!"),
  ton: kind(t("On delay"), t("Timers"), ["IN"], "TON", { ms: 1500 }),
  tof: kind(t("Off delay"), t("Timers"), ["IN"], "TOF", { ms: 1500 }),
  pulse: kind(t("Edge pulse"), t("Timers"), ["IN"], "TP", { ms: 500 }),
  latch: kind(t("Start / stop memory"), t("Memory"), ["SET", "RESET"], "RS"),
  counter: kind(t("Up counter"), t("Memory"), ["CU", "RESET"], "CTU", {
    preset: 5,
  }),
  compare: kind(t("Compare"), t("Analog"), ["A", "B"], "≥", { op: ">=" }),
  map: kind(t("Scale signal"), t("Analog"), ["IN"], "↗", {
    inMin: 0,
    inMax: 1023,
    outMin: 0,
    outMax: 255,
  }),
  led: kind(
    "LED",
    t("Outputs"),
    ["IN"],
    "◉",
    { pin: "13", color: "#f9b84a" },
    "output",
  ),
  output: kind(
    t("Digital output"),
    t("Outputs"),
    ["IN"],
    "Q",
    { pin: "8" },
    "output",
  ),
  pwm: kind(t("Dimmable LED · PWM"), t("Outputs"), ["IN"], "≈", { pin: "5" }, "pwm"),
  servo: kind(t("Servo motor"), t("Outputs"), ["IN"], "↗", { pin: "9" }, "servo"),
  buzzer: kind(
    t("Passive buzzer"),
    t("Outputs"),
    ["IN"],
    "♪",
    { pin: "8", frequency: 1000 },
    "buzzer",
  ),
};
export function uid() {
  return (
    globalThis.crypto?.randomUUID?.() ||
    "p" + Date.now().toString(36) + Math.random().toString(36).slice(2)
  );
}
export function node(type, x = 80, y = 80, params = {}) {
  return {
    id: uid(),
    type,
    label: KINDS[type].name,
    x,
    y,
    params: { ...KINDS[type].defaults, ...params },
  };
}
export function project(name = t("Untitled project")) {
  return { schema: 1, id: uid(), name, board: "uno", nodes: [], wires: [] };
}
export const digitalPins = Array.from({ length: 12 }, (_, i) => String(i + 2));
export const analogPins = Array.from({ length: 6 }, (_, i) => "A" + i);
export const pwmPins = ["3", "5", "6", "9", "10", "11"];
export function allowedPins(n) {
  return KINDS[n.type]?.physical === "analog"
    ? analogPins
    : KINDS[n.type]?.physical === "pwm"
      ? pwmPins
      : digitalPins;
}
export function validate(p) {
  const errors = [],
    warnings = [];
  if (
    !p ||
    p.schema !== 1 ||
    p.board !== "uno" ||
    typeof p.name !== "string" ||
    !p.name.trim() ||
    p.name.length > 100 ||
    !Array.isArray(p.nodes) ||
    !Array.isArray(p.wires)
  )
    return { errors: [t("Invalid project format.")], warnings, order: [] };
  if (p.nodes.length > 80 || p.wires.length > 200)
    return {
      errors: [t("Limit: 80 blocks and 200 wires.")],
      warnings,
      order: [],
    };
  const byId = new Map(),
    pins = new Map(),
    ports = new Set();
  for (const n of p.nodes) {
    if (
      !n ||
      typeof n.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(n.id) ||
      byId.has(n.id) ||
      !Object.hasOwn(KINDS, n.type) ||
      typeof n.label !== "string" ||
      n.label.length > 80 ||
      !Number.isFinite(n.x) ||
      !Number.isFinite(n.y) ||
      n.x < 0 ||
      n.x > 3000 ||
      n.y < 0 ||
      n.y > 2400 ||
      !n.params ||
      typeof n.params !== "object"
    ) {
      errors.push(t("Invalid block or duplicate id."));
      continue;
    }
    byId.set(n.id, n);
    for (const [key, value] of Object.entries(KINDS[n.type].defaults)) {
      const actual = n.params[key];
      if (
        typeof value === "number" &&
        (!Number.isInteger(actual) || actual < 0 || actual > 60000)
      )
        errors.push(n.label + t(": parameter ") + key + t(" is invalid (0–60000)."));
    }
    if (
      n.type === "clock" &&
      (!(n.params.period >= 20) ||
        n.params.on > n.params.period ||
        n.params.phase >= n.params.period)
    )
      errors.push(n.label + t(": check period, on time and phase."));
    if (["ton", "tof", "pulse"].includes(n.type) && n.params.ms < 10)
      errors.push(n.label + t(": minimum time is 10 ms."));
    if (n.type === "map" && n.params.inMin >= n.params.inMax)
      errors.push(n.label + t(": input min must be lower than input max."));
    if (
      n.type === "compare" &&
      ![">=", "<=", ">", "<", "==", "!="].includes(n.params.op)
    )
      errors.push(t("Invalid comparison."));
    if (
      n.type === "buzzer" &&
      (n.params.frequency < 31 || n.params.frequency > 10000)
    )
      errors.push(t("Buzzer frequency: 31–10000 Hz."));
    if (KINDS[n.type].physical) {
      if (!allowedPins(n).includes(n.params.pin))
        errors.push(n.label + t(": pick a compatible pin."));
      else if (pins.has(n.params.pin))
        errors.push(
          "Pin " +
            n.params.pin +
            t(" is shared by ") +
            pins.get(n.params.pin) +
            t(" and ") +
            n.label +
            ".",
        );
      else pins.set(n.params.pin, n.label);
    }
  }
  if (errors.length) return { errors, warnings, order: [] };
  const incoming = new Map(p.nodes.map((n) => [n.id, []])),
    outgoing = new Map(p.nodes.map((n) => [n.id, []])),
    indegree = new Map(p.nodes.map((n) => [n.id, 0]));
  for (const w of p.wires) {
    if (
      !w ||
      !byId.has(w.from) ||
      !byId.has(w.to) ||
      !Number.isInteger(w.port) ||
      w.port < 0 ||
      w.port >= KINDS[byId.get(w.to)?.type]?.inputs.length ||
      w.from === w.to
    ) {
      errors.push(t("Wire with invalid ends."));
      continue;
    }
    if (
      KINDS[byId.get(w.from).type].physical &&
      !["input", "analog"].includes(KINDS[byId.get(w.from).type].physical)
    ) {
      errors.push(t("A physical output cannot feed another block."));
      continue;
    }
    const key = w.to + ":" + w.port;
    if (ports.has(key)) {
      errors.push(t("Two wires on the same input."));
      continue;
    }
    ports.add(key);
    incoming.get(w.to).push(w);
    outgoing.get(w.from).push(w.to);
    indegree.set(w.to, indegree.get(w.to) + 1);
  }
  const queue = p.nodes
      .filter((n) => indegree.get(n.id) === 0)
      .map((n) => n.id),
    order = [];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    order.push(byId.get(id));
    for (const next of outgoing.get(id)) {
      indegree.set(next, indegree.get(next) - 1);
      if (!indegree.get(next)) queue.push(next);
    }
  }
  if (order.length !== p.nodes.length)
    errors.push(
      t("The wires form a loop. Use an RS memory or a counter to keep state."),
    );
  for (const n of p.nodes)
    KINDS[n.type].inputs.forEach((name, i) => {
      if (!ports.has(n.id + ":" + i))
        warnings.push(
          n.label + t(": input ") + name + t(" not connected (value 0)."),
        );
    });
  if (
    p.nodes.some((n) => n.type === "servo") &&
    p.nodes.some((n) => n.type === "pwm" && ["9", "10"].includes(n.params.pin))
  )
    errors.push(t("Servo uses Timer1: PWM on D9/D10 is not available."));
  if (
    p.nodes.some((n) => n.type === "buzzer") &&
    p.nodes.some((n) => n.type === "pwm" && ["3", "11"].includes(n.params.pin))
  )
    errors.push(
      t("The buzzer uses Timer2: PWM on D3/D11 is not available."),
    );
  if (p.nodes.filter((n) => n.type === "buzzer").length > 1)
    errors.push(t("Arduino Uno supports one active tone() buzzer."));
  return { errors, warnings, order };
}
export function createRuntime() {
  return {
    now: 0,
    state: Object.create(null),
    values: Object.create(null),
    scans: 0,
  };
}
export function step(p, r, inputs = {}, dt = SCAN_MS) {
  const checked = validate(p);
  if (checked.errors.length) throw new Error(checked.errors.join("\n"));
  r.now = (r.now + dt) >>> 0;
  r.scans++;
  const source = new Map(p.wires.map((w) => [w.to + ":" + w.port, w.from]));
  for (const n of checked.order) {
    const s = (r.state[n.id] ??= {
      q: 0,
      prev: false,
      active: false,
      t: 0,
      count: 0,
    });
    const a = r.values[source.get(n.id + ":0")] || 0,
      b = r.values[source.get(n.id + ":1")] || 0,
      v = n.params;
    const elapsed = (r.now - s.t) >>> 0;
    let q = 0;
    switch (n.type) {
      case "button":
      case "switch":
        q = inputs[n.id] ? 1 : 0;
        break;
      case "analog":
        q = Math.round(Math.max(0, Math.min(1023, Number(inputs[n.id]) || 0)));
        break;
      case "constant":
        q = v.value;
        break;
      case "clock":
        q = ((r.now + v.phase) >>> 0) % v.period < v.on ? 1 : 0;
        break;
      case "and":
        q = !!a && !!b ? 1 : 0;
        break;
      case "or":
        q = a || b ? 1 : 0;
        break;
      case "xor":
        q = !!a !== !!b ? 1 : 0;
        break;
      case "nand":
        q = !(a && b) ? 1 : 0;
        break;
      case "nor":
        q = !(a || b) ? 1 : 0;
        break;
      case "not":
        q = a ? 0 : 1;
        break;
      case "ton":
        if (!a) {
          s.active = false;
          q = 0;
        } else {
          if (!s.active) {
            s.active = true;
            s.t = r.now;
          }
          q = (r.now - s.t) >>> 0 >= v.ms ? 1 : 0;
        }
        break;
      case "tof":
        if (a) {
          s.active = false;
          s.q = 1;
        } else if (s.prev) {
          s.active = true;
          s.t = r.now;
        }
        if (!a && s.active && (r.now - s.t) >>> 0 >= v.ms) {
          s.q = 0;
          s.active = false;
        }
        q = s.q;
        break;
      case "pulse":
        if (a && !s.prev && !s.active) {
          s.active = true;
          s.t = r.now;
        }
        if (s.active && (r.now - s.t) >>> 0 >= v.ms) s.active = false;
        q = s.active ? 1 : 0;
        break;
      case "latch":
        q = b ? 0 : a ? 1 : s.q;
        break;
      case "counter":
        if (b) s.count = 0;
        else if (a && !s.prev) s.count = Math.min(v.preset, s.count + 1);
        q = s.count;
        break;
      case "compare":
        q = {
          ">": a > b,
          "<": a < b,
          ">=": a >= b,
          "<=": a <= b,
          "==": a === b,
          "!=": a !== b,
        }[v.op]
          ? 1
          : 0;
        break;
      case "map": {
        const clamped = Math.max(v.inMin, Math.min(v.inMax, a));
        q = Math.round(
          v.outMin +
            ((clamped - v.inMin) * (v.outMax - v.outMin)) / (v.inMax - v.inMin),
        );
        break;
      }
      case "pwm":
        q = Math.round(Math.max(0, Math.min(255, a)));
        break;
      case "servo":
        q = Math.round(Math.max(0, Math.min(180, a)));
        break;
      default:
        q = a ? 1 : 0;
    }
    s.prev = !!a;
    s.q = q;
    r.values[n.id] = q;
  }
  return r.values;
}
export function pinout(p) {
  return p.nodes
    .filter((n) => KINDS[n.type].physical)
    .map((n) => {
      const pin = n.params.pin,
        kind = KINDS[n.type].physical;
      const wiring =
        kind === "input"
          ? t("Button/switch between D") +
            pin +
            t(" and GND. INPUT_PULLUP: closed = 1.")
          : kind === "analog"
            ? t("10 kΩ potentiometer: ends to 5V and GND, wiper to ") + pin + "."
            : kind === "servo"
              ? t("Signal to D") +
                pin +
                t(". External regulated 5V supply; common GND.")
              : kind === "buzzer"
                ? t("Passive piezo buzzer: + to D") + pin + t(", − to GND.")
                : kind === "output" && n.type === "output"
                  ? "D" +
                    pin +
                    t(" to the input of a suitable driver module; common GND. Never wire motors directly.")
                  : "D" +
                    pin +
                    t(" → 330 Ω resistor → LED anode; cathode → GND.") +
                    (pin === "13" ? t(" Also lights the built-in LED.") : "");
      return {
        id: n.id,
        component: n.label,
        type: n.type,
        pin,
        mode: kind,
        wiring,
      };
    });
}
export function compile(p) {
  const checked = validate(p);
  if (checked.errors.length) throw new Error(checked.errors.join("\n"));
  if (!p.nodes.length) throw new Error(t("Add blocks before compiling."));
  const ids = new Map(checked.order.map((n, i) => [n.id, i])),
    source = new Map(p.wires.map((w) => [w.to + ":" + w.port, w.from]));
  const safe = (s) =>
    s.replace(/[\r\n]/g, " ").replace(/[^\p{L}\p{N} .,:;()°Ω→+−/_-]/gu, "");
  const lines = [
    t("// Arduino Lab — FBD logic, Arduino Uno"),
    t("// Nominal 10 ms scan. No delay(); INPUT_PULLUP inputs are active LOW."),
    ...pinout(p).map((x) => "// " + safe(x.component) + ": " + safe(x.wiring)),
    "#include <Arduino.h>",
    "#include <math.h>",
  ];
  const servos = checked.order.filter((n) => n.type === "servo");
  if (servos.length) lines.push("#include <Servo.h>");
  const count = Math.max(1, checked.order.length);
  lines.push(
    "float v[" + count + "] = {};",
    "bool prev[" + count + "] = {}, active[" + count + "] = {};",
    "uint32_t stamp[" + count + "] = {}, counts[" + count + "] = {};",
    "uint32_t lastScan = 0, bootTime = 0;",
  );
  servos.forEach((n) => lines.push("Servo servo" + ids.get(n.id) + ";"));
  lines.push("void setup() {", "  bootTime = millis(); lastScan = bootTime;");
  for (const n of checked.order) {
    const k = KINDS[n.type].physical,
      pin = n.params.pin;
    if (k === "input") lines.push("  pinMode(" + pin + ", INPUT_PULLUP);");
    else if (k && k !== "analog" && k !== "servo")
      lines.push(
        "  pinMode(" + pin + ", OUTPUT); digitalWrite(" + pin + ", LOW);",
      );
    else if (k === "servo")
      lines.push(
        "  servo" +
          ids.get(n.id) +
          ".attach(" +
          pin +
          "); servo" +
          ids.get(n.id) +
          ".write(0);",
      );
  }
  lines.push("}", "void scan(uint32_t now) {");
  for (const n of checked.order) {
    const i = ids.get(n.id),
      v = n.params,
      pin = v.pin;
    const value = (port) =>
      source.has(n.id + ":" + port)
        ? "v[" + ids.get(source.get(n.id + ":" + port)) + "]"
        : "0";
    const a = value(0),
      b = value(1),
      q = "v[" + i + "]",
      act = "active[" + i + "]",
      t = "stamp[" + i + "]",
      prev = "prev[" + i + "]",
      cnt = "counts[" + i + "]";
    lines.push("  // " + safe(n.label));
    let code;
    switch (n.type) {
      case "button":
      case "switch":
        code = q + " = digitalRead(" + pin + ") == LOW;";
        break;
      case "analog":
        code = q + " = analogRead(" + pin + ");";
        break;
      case "constant":
        code = q + " = " + v.value + ";";
        break;
      case "clock":
        code =
          q +
          " = ((uint32_t)(now + " +
          v.phase +
          "UL) % " +
          v.period +
          "UL) < " +
          v.on +
          "UL;";
        break;
      case "and":
        code = q + " = " + a + " && " + b + ";";
        break;
      case "or":
        code = q + " = " + a + " || " + b + ";";
        break;
      case "xor":
        code = q + " = bool(" + a + ") != bool(" + b + ");";
        break;
      case "nand":
        code = q + " = !(" + a + " && " + b + ");";
        break;
      case "nor":
        code = q + " = !(" + a + " || " + b + ");";
        break;
      case "not":
        code = q + " = !" + a + ";";
        break;
      case "ton":
        code =
          "if (!" +
          a +
          ") { " +
          act +
          " = false; " +
          q +
          " = 0; } else { if (!" +
          act +
          ") { " +
          act +
          " = true; " +
          t +
          " = now; } " +
          q +
          " = (uint32_t)(now - " +
          t +
          ") >= " +
          v.ms +
          "UL; }";
        break;
      case "tof":
        code =
          "if (" +
          a +
          ") { " +
          act +
          " = false; " +
          q +
          " = 1; } else if (" +
          prev +
          ") { " +
          act +
          " = true; " +
          t +
          " = now; } if (!" +
          a +
          " && " +
          act +
          " && (uint32_t)(now-" +
          t +
          ") >= " +
          v.ms +
          "UL) { " +
          q +
          " = 0; " +
          act +
          " = false; }";
        break;
      case "pulse":
        code =
          "if (" +
          a +
          " && !" +
          prev +
          " && !" +
          act +
          ") { " +
          act +
          "=true; " +
          t +
          "=now; } if (" +
          act +
          " && (uint32_t)(now-" +
          t +
          ") >= " +
          v.ms +
          "UL) " +
          act +
          "=false; " +
          q +
          "=" +
          act +
          ";";
        break;
      case "latch":
        code = q + " = " + b + " ? 0 : " + a + " ? 1 : " + q + ";";
        break;
      case "counter":
        code =
          "if (" +
          b +
          ") " +
          cnt +
          "=0; else if (" +
          a +
          " && !" +
          prev +
          " && " +
          cnt +
          " < " +
          v.preset +
          "UL) ++" +
          cnt +
          "; " +
          q +
          "=" +
          cnt +
          ";";
        break;
      case "compare":
        code = q + " = " + a + " " + v.op + " " + b + ";";
        break;
      case "map": {
        const den = v.inMax - v.inMin;
        code =
          q +
          " = (float)(((int64_t)" +
          v.outMin +
          " * " +
          den +
          " + (int64_t)(constrain((long)" +
          a +
          ", " +
          v.inMin +
          "L, " +
          v.inMax +
          "L) - " +
          v.inMin +
          "L) * (" +
          v.outMax +
          "L - " +
          v.outMin +
          "L) + " +
          Math.floor(den / 2) +
          ") / " +
          den +
          ");";
        break;
      }
      case "pwm":
        code =
          q +
          " = floorf(constrain(" +
          a +
          ", 0.0f, 255.0f)+0.5f); analogWrite(" +
          pin +
          ", (int)" +
          q +
          ");";
        break;
      case "servo":
        code =
          q +
          " = floorf(constrain(" +
          a +
          ", 0.0f, 180.0f)+0.5f); servo" +
          i +
          ".write((int)" +
          q +
          ");";
        break;
      case "buzzer":
        code =
          q +
          " = bool(" +
          a +
          "); if (" +
          q +
          ") tone(" +
          pin +
          ", " +
          v.frequency +
          "); else noTone(" +
          pin +
          ");";
        break;
      default:
        code =
          q +
          " = bool(" +
          a +
          "); digitalWrite(" +
          pin +
          ", " +
          q +
          " ? HIGH : LOW);";
    }
    lines.push("  " + code, "  " + prev + " = bool(" + a + ");");
  }
  lines.push(
    "}",
    "void loop() {",
    "  uint32_t current = millis();",
    "  if ((uint32_t)(current - lastScan) < 10UL) return;",
    "  lastScan = current;",
    "  scan((uint32_t)(current - bootTime));",
    "}",
  );
  return lines.join("\n") + "\n";
}
