import assert from "node:assert/strict";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import {
  CPU,
  avrInstruction,
  AVRIOPort,
  AVRTimer,
  AVRADC,
  portBConfig,
  portCConfig,
  portDConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  adcConfig,
} from "avr8js";
import { createRuntime, step, validate, KINDS } from "../public/engine.js";
const results = JSON.parse(
  await readFile("var/qa/compiler-results.json", "utf8"),
);
const toolsRoot = path.join(
  process.env.HOME,
  ".arduino15/packages/arduino/tools/avr-gcc",
);
const nm = path.join(
  toolsRoot,
  (await readdir(toolsRoot)).sort().at(-1),
  "bin/avr-nm",
);
function loadHex(text) {
  const bytes = new Uint8Array(32768);
  let upper = 0;
  for (const line of text.trim().split(/\r?\n/)) {
    const length = parseInt(line.slice(1, 3), 16),
      offset = parseInt(line.slice(3, 7), 16),
      type = parseInt(line.slice(7, 9), 16);
    if (type === 4) upper = parseInt(line.slice(9, 13), 16) * 65536;
    if (type === 0)
      for (let i = 0; i < length; i++)
        bytes[upper + offset + i] = parseInt(
          line.slice(9 + i * 2, 11 + i * 2),
          16,
        );
  }
  return new Uint16Array(bytes.buffer);
}
const summaries = [];
for (const result of results) {
  const dir = path.join("var/builds", result.buildId),
    p = JSON.parse(await readFile(path.join(dir, "project.json"), "utf8"));
  const cpu = new CPU(
    loadHex(await readFile(path.join(dir, "out/sketch.ino.hex"), "utf8")),
  );
  const portB = new AVRIOPort(cpu, portBConfig),
    portC = new AVRIOPort(cpu, portCConfig),
    portD = new AVRIOPort(cpu, portDConfig);
  new AVRTimer(cpu, timer0Config);
  new AVRTimer(cpu, timer1Config);
  new AVRTimer(cpu, timer2Config);
  const adc = new AVRADC(cpu, adcConfig);
  const symbols = execFileSync(
    nm,
    ["-C", path.join(dir, "out/sketch.ino.elf")],
    { encoding: "utf8" },
  );
  const match = symbols.match(/^([a-f0-9]+) [bBdD] v$/m);
  assert.ok(match, "AVR value array symbol");
  const addr = parseInt(match[1], 16) - 0x800000,
    memory = new DataView(cpu.data.buffer),
    order = validate(p).order,
    r = createRuntime();
  const hardwareInputs = p.nodes.filter((n) =>
    ["input", "analog"].includes(KINDS[n.type].physical),
  );
  const outs = p.nodes.filter(
    (n) =>
      KINDS[n.type].physical &&
      !["input", "analog"].includes(KINDS[n.type].physical),
  );
  const advance = (ms) => {
    const end = cpu.cycles + ms * 16000;
    while (cpu.cycles < end) {
      avrInstruction(cpu);
      cpu.tick();
    }
  };
  for (let i = 0; i < 8; i++) {
    portD.setPin(i, true);
    portB.setPin(i, true);
  }
  advance(25); // startup and peripheral initialization, outputs stable before test input changes
  let checks = 0;
  const schedule = p.nodes.some((n) => ["ton", "tof"].includes(n.type))
    ? [
        { ms: 70, first: 0 },
        { ms: 2500, first: 1 },
        { ms: 5500, first: 0 },
      ]
    : Array.from({ length: 12 }, (_, i) => ({
        ms: 70,
        first: i % 2,
        second: i === 5 ? 1 : 0,
        analog: [0, 512, 1023, 256][i % 4],
      }));
  for (const segment of schedule) {
    const input = {};
    hardwareInputs.forEach((n, i) => {
      const value =
        n.type === "analog"
          ? (segment.analog ?? 0)
          : i === 0
            ? segment.first
            : segment.second || 0;
      input[n.id] = value;
      if (n.type === "analog")
        adc.channelValues[Number(n.params.pin.slice(1))] =
          ((value + 0.2) / 1024) * 5;
      else {
        const pin = Number(n.params.pin);
        (pin < 8 ? portD : portB).setPin(pin < 8 ? pin : pin - 8, !value);
      }
    });
    for (let t = 0; t < segment.ms; t += 10) step(p, r, input, 10);
    advance(segment.ms);
    for (const n of outs) {
      const actual = memory.getFloat32(
        addr + order.findIndex((x) => x.id === n.id) * 4,
        true,
      );
      assert.equal(
        actual,
        r.values[n.id],
        result.example + " / " + n.label + " / " + JSON.stringify(segment),
      );
      checks++;
    }
  }
  summaries.push({ example: result.example, checks });
  console.log("AVR MATCH " + result.example + " (" + checks + " outputs)");
}
await writeFile("var/qa/avr-parity.json", JSON.stringify(summaries, null, 2));
console.log(
  "All generated binaries match functional simulation at sampled stable states. This is not an electrical/hardware validation.",
);
