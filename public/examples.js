import { project, node } from "./engine.js";
const make = (name, description, category, build) => ({
  name,
  description,
  category,
  create: () => {
    const p = project(name);
    const add = (type, x, y, params = {}, label) => {
      const n = node(type, x, y, params);
      if (label) n.label = label;
      p.nodes.push(n);
      return n;
    };
    const wire = (from, to, port = 0) =>
      p.wires.push({ from: from.id, to: to.id, port });
    build(add, wire);
    return p;
  },
});
export const EXAMPLES = [
  make(
    "Your first circuit",
    "One button, one LED. From your screen to pins D2 and D13.",
    "START",
    (n, w) => {
      const a = n("button", 80, 140, {}, "Test button"),
        b = n("led", 400, 140, {}, "Status light");
      w(a, b);
    },
  ),
  make(
    "Start and stop",
    "RS memory where stop wins, like a motor control circuit.",
    "CONTROL",
    (n, w) => {
      const a = n("button", 60, 80, { pin: "2" }, "Start"),
        b = n("button", 60, 260, { pin: "3" }, "Stop"),
        c = n("latch", 350, 150),
        d = n("led", 650, 150, { pin: "13" }, "Motor · indicator");
      w(a, c);
      w(b, c, 1);
      w(c, d);
    },
  ),
  make(
    "Stairwell light",
    "The light stays on for 5 seconds after you let go.",
    "TIME",
    (n, w) => {
      const a = n("button", 60, 160),
        b = n("tof", 350, 160, { ms: 5000 }),
        c = n("led", 650, 160);
      w(a, b);
      w(b, c);
    },
  ),
  make(
    "Two hands, one output",
    "The AND gate turns the LED on only when both inputs are on.",
    "LOGIC",
    (n, w) => {
      const a = n("switch", 60, 60, { pin: "2" }, "Left hand"),
        b = n("switch", 60, 260, { pin: "3" }, "Right hand"),
        c = n("and", 350, 150),
        d = n("led", 650, 150);
      w(a, c);
      w(b, c, 1);
      w(c, d);
    },
  ),
  make(
    "Parts counter",
    "Five input edges turn on the batch-complete signal.",
    "MEMORY",
    (n, w) => {
      const a = n("button", 50, 60, { pin: "2" }, "Part sensor"),
        b = n("button", 50, 260, { pin: "3" }, "Reset batch"),
        c = n("counter", 330, 130, { preset: 5 }),
        d = n("constant", 330, 340, { value: 5 }, "Batch size"),
        e = n("compare", 610, 160),
        f = n("led", 890, 160);
      w(a, c);
      w(b, c, 1);
      w(c, e);
      w(d, e, 1);
      w(e, f);
    },
  ),
  make(
    "Analog dimmer",
    "A potentiometer sets LED brightness with PWM.",
    "ANALOG",
    (n, w) => {
      const a = n("analog", 60, 140),
        b = n("map", 350, 140),
        c = n("pwm", 650, 140);
      w(a, b);
      w(b, c);
    },
  ),
  make(
    "Servo control",
    "Turns the A0 reading into a 0 to 180° position.",
    "MOTION",
    (n, w) => {
      const a = n("analog", 60, 140),
        b = n("map", 350, 140, { outMax: 180 }),
        c = n("servo", 650, 140);
      w(a, b);
      w(b, c);
    },
  ),
  make(
    "Three-phase traffic light",
    "Three lights, a six-second cycle and separate phases.",
    "SEQUENCE",
    (n, w) => {
      [
        ["Red", "4", "#ff6262", 0],
        ["Green", "5", "#57dba0", 4000],
        ["Amber", "6", "#f9b84a", 2000],
      ].forEach(([label, pin, color, phase], i) => {
        const a = n(
            "clock",
            80,
            50 + i * 170,
            { period: 6000, on: 2000, phase },
            "Phase " + label,
          ),
          b = n("led", 420, 50 + i * 170, { pin, color }, label);
        w(a, b);
      });
    },
  ),
  make(
    "Delayed alarm",
    "A condition held for 2 seconds turns on the alarm.",
    "TIME",
    (n, w) => {
      const a = n("switch", 60, 150, { pin: "2" }, "Alarm condition"),
        b = n("ton", 350, 150, { ms: 2000 }),
        c = n("buzzer", 650, 150);
      w(a, b);
      w(b, c);
    },
  ),
];
