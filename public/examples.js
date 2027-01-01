import { t } from "./i18n.js";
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
    t("Your first circuit"),
    t("One button, one LED. From your screen to pins D2 and D13."),
    t("START"),
    (n, w) => {
      const a = n("button", 80, 140, {}, t("Test button")),
        b = n("led", 400, 140, {}, t("Status light"));
      w(a, b);
    },
  ),
  make(
    t("Start and stop"),
    t("RS memory where stop wins, like a motor control circuit."),
    "CONTROL",
    (n, w) => {
      const a = n("button", 60, 80, { pin: "2" }, t("Start")),
        b = n("button", 60, 260, { pin: "3" }, t("Stop")),
        c = n("latch", 350, 150),
        d = n("led", 650, 150, { pin: "13" }, t("Motor · indicator"));
      w(a, c);
      w(b, c, 1);
      w(c, d);
    },
  ),
  make(
    t("Stairwell light"),
    t("The light stays on for 5 seconds after you let go."),
    t("TIME"),
    (n, w) => {
      const a = n("button", 60, 160),
        b = n("tof", 350, 160, { ms: 5000 }),
        c = n("led", 650, 160);
      w(a, b);
      w(b, c);
    },
  ),
  make(
    t("Two hands, one output"),
    t("The AND gate turns the LED on only when both inputs are on."),
    t("LOGIC"),
    (n, w) => {
      const a = n("switch", 60, 60, { pin: "2" }, t("Left hand")),
        b = n("switch", 60, 260, { pin: "3" }, t("Right hand")),
        c = n("and", 350, 150),
        d = n("led", 650, 150);
      w(a, c);
      w(b, c, 1);
      w(c, d);
    },
  ),
  make(
    t("Parts counter"),
    t("Five input edges turn on the batch-complete signal."),
    t("MEMORY"),
    (n, w) => {
      const a = n("button", 50, 60, { pin: "2" }, t("Part sensor")),
        b = n("button", 50, 260, { pin: "3" }, t("Reset batch")),
        c = n("counter", 330, 130, { preset: 5 }),
        d = n("constant", 330, 340, { value: 5 }, t("Batch size")),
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
    t("Analog dimmer"),
    t("A potentiometer sets LED brightness with PWM."),
    t("ANALOG"),
    (n, w) => {
      const a = n("analog", 60, 140),
        b = n("map", 350, 140),
        c = n("pwm", 650, 140);
      w(a, b);
      w(b, c);
    },
  ),
  make(
    t("Servo control"),
    t("Turns the A0 reading into a 0 to 180° position."),
    t("MOTION"),
    (n, w) => {
      const a = n("analog", 60, 140),
        b = n("map", 350, 140, { outMax: 180 }),
        c = n("servo", 650, 140);
      w(a, b);
      w(b, c);
    },
  ),
  make(
    t("Three-phase traffic light"),
    t("Three lights, a six-second cycle and separate phases."),
    t("SEQUENCE"),
    (n, w) => {
      [
        [t("Red"), "4", "#ff6262", 0],
        [t("Green"), "5", "#57dba0", 4000],
        [t("Amber"), "6", "#f9b84a", 2000],
      ].forEach(([label, pin, color, phase], i) => {
        const a = n(
            "clock",
            80,
            50 + i * 170,
            { period: 6000, on: 2000, phase },
            t("Phase ") + label,
          ),
          b = n("led", 420, 50 + i * 170, { pin, color }, label);
        w(a, b);
      });
    },
  ),
  make(
    t("Delayed alarm"),
    t("A condition held for 2 seconds turns on the alarm."),
    t("TIME"),
    (n, w) => {
      const a = n("switch", 60, 150, { pin: "2" }, t("Alarm condition")),
        b = n("ton", 350, 150, { ms: 2000 }),
        c = n("buzzer", 650, 150);
      w(a, b);
      w(b, c);
    },
  ),
];
