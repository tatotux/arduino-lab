# Arduino Lab test coverage

| Suite | Command | What it checks |
| --- | --- | --- |
| Engine and API | `npm test` | 14 node:test tests |
| Browser | `npm run test:e2e` | 4 flows on desktop Chromium and on WebKit with an emulated iPhone 13 |
| AVR compile | `npm run test:compile` | The 9 examples compile to valid Intel HEX with a real toolchain |
| Firmware vs. engine | `npm run test:avr` | Runs the compiled firmware on avr8js and compares stored output values with the visual engine |

## Behavior covered

- Binary gates, NOT, default inputs and topological order.
- TON/TOF/TP, reset priority, edges, counter saturation and timer rollover.
- Analog scaling, PWM and servo end points and center, exclusive phases.
- Pin conflicts, PWM capability, timers, wire loops, multiple drivers on one input and pin injection.
- Project CRUD, version history and optimistic conflicts.
- Rejection of foreign origins, private files and uploads to arbitrary paths.
- Creating from an example and from scratch; add, connect, disconnect and undo.
- Press/release with a visible LED, and persistence after reload.
- Export, history, copy, delete and recovery from a conflict between two devices.

## Firmware parity

`test:compile` builds the nine examples and checks the HEX files. `test:avr` runs them on a simulated ATmega328P with GPIO, timers and ADC, then compares the output values stored by the firmware with the visual engine. It covers digital inputs, memory, counting, timing and analog levels. Results go to `var/qa/`.

These are sampled steady states. They do not prove cycle-by-cycle equality, electrical levels, real PWM or servo motion.

## Not covered

- Uploading to a physical Uno, USB permissions and a wired circuit.
- Installing the PWA on a physical phone.
- Broad fuzzing and long runs with 80 blocks.
