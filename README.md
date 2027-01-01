# Arduino Lab

Arduino Lab is a browser editor where you wire function blocks, the way you would on a PLC, and run them on an Arduino Uno. You drag a button, a timer and an LED onto the canvas, connect them, press **Simulate**, and watch the signals change every 10 ms. When it works on screen, the app writes the Arduino sketch for you and can compile it with `arduino-cli`.

The browser and self-hosted editions open in Spanish for Spanish language browsers and English otherwise. Use **Español** or **English** to save a preference on this device. A link with `?lang=es` or `?lang=en` temporarily overrides it.

It is meant for robotics and IoT classes and for makers: you learn timers, latches and counters on a phone or laptop first, then move the same logic to a real board.

![Arduino Lab editor](docs/screenshot.png)

If you want to learn the PLC side properly (Ladder, Structured Text, Siemens names), the course lives in [plc-basics](https://github.com/tatotux/plc-basics). This repo is the hardware playground for it.

## What it does

- Runs a PLC-style scan cycle in the browser: read inputs, evaluate blocks in wiring order, write outputs, every 10 ms.
- Has 23 block types:
  - Inputs: push button, switch, potentiometer, constant, clock.
  - Logic: AND, OR, XOR, NAND, NOR, NOT.
  - Timers: TON (on delay), TOF (off delay), TP (non-retriggerable pulse).
  - Memory: RS latch with reset priority, CTU up counter on rising edges.
  - Analog: compare, linear scaling.
  - Outputs: LED, digital output, PWM, servo, passive buzzer.
- Ships with 9 examples: your first circuit (button to LED), start and stop, stairwell light, two-hand control, parts counter, analog dimmer, servo control, three-phase traffic light and delayed alarm.
- Shows four views: **Logic** (the diagram), **Circuit** (the board and its pins), **Code** (generated sketch and pinout) and **Monitor** (values and a 10-second trend).
- Generates a non-blocking `sketch.ino` (no `delay()`), a wiring guide and the pinout.
- Compiles to Intel HEX for `arduino:avr:uno` with `arduino-cli`, and can upload to a Uno plugged into the server over USB.
- Saves projects in SQLite with autosave, the last 30 versions per project and conflict detection between devices. You can also import and export JSON.

The server and the UI have no runtime dependencies. Node.js 24 and its built-in `node:sqlite` are enough.

## Quick start

```sh
git clone https://github.com/tatotux/arduino-lab.git
cd arduino-lab
npm ci
npm start
```

Open http://127.0.0.1:4180, pick **Your first circuit**, press **Simulate** and tap **Press** / **Release**. The LED lights up in Circuit, the signal shows in Monitor and the sketch is in Code.

To change the host, port or turn on HTTPS, copy `.env.example` to `.env` and edit it. `APP_ORIGIN` must match the URL you open in the browser, because the server rejects writes from other origins.

## From the screen to a real Arduino

1. Open **Code → Pinout** and download the wiring guide.
2. Press **Compile for Uno**. The server runs `arduino-cli` and shows errors and flash/RAM use.
3. Download `sketch.ino` for the Arduino IDE, or the `.hex` firmware.
4. To upload from the app, plug the Uno into the server over USB, press **Detect**, pick the port and confirm.

Compiling needs `arduino-cli` with the AVR core and the Servo library:

```sh
arduino-cli core install arduino:avr
arduino-cli lib install Servo
```

Set `ARDUINO_CLI` in `.env` if the binary is not in `~/.local/bin`.

Wiring notes:

- Digital inputs use `INPUT_PULLUP`, so a button closed to GND reads as 1.
- External LEDs need a 330 Ω resistor in series.
- The servo needs its own 5V supply and a common GND.
- Motors and other loads need a driver. Never connect them straight to a pin.
- The servo uses Timer1, so PWM on D9/D10 is blocked when a servo is in the project. The buzzer uses Timer2, so PWM on D3/D11 is blocked. D0/D1 stay free for serial. Only one `tone()` buzzer per project.

On Linux, the service user needs read/write access to `/dev/ttyACM*` or `/dev/ttyUSB*`, usually through the `dialout` group.

## Limits

This is a functional simulator for block logic and I/O. It is not TIA Portal, LOGO! Soft Comfort or a full electronics emulator.

- Wire loops are rejected. Use an RS latch or a counter to keep state.
- Unconnected inputs read 0 and show a warning.
- It does not model current, resistors, contact bounce, tolerances, power, short circuits, motors or sensor protocols.
- It does not import arbitrary C++ sketches or third-party libraries. No Ladder view, no HMI, no ESP32 or other boards (yet).
- On start, memories and counters are 0, digital outputs are low and the servo is at 0°. Nothing is retained in EEPROM.
- The generated firmware runs a non-blocking loop with a nominal 10 ms period. The simulation can run slower on a busy phone and pauses when the tab is hidden.
- The server only compiles code generated from a validated diagram, never code sent by the browser.
- Limits per install: 500 projects, 80 blocks and 200 wires per project, 256 KB JSON, 30 recent builds.
- Projects are shared by everyone who can reach the server. There are no user accounts, so keep it on a private network.

## Run it as a service

`deploy/arduino-lab.service` is a systemd user unit. Copy it to `~/.config/systemd/user/`, fix `WorkingDirectory`, put your settings in `.env`, then:

```sh
systemctl --user daemon-reload
systemctl --user enable --now arduino-lab
journalctl --user -u arduino-lab -n 50
```

Back up the database while it runs:

```sh
npm run backup -- /path/to/backups/arduino-lab.sqlite
```

The backup uses the SQLite backup API, so it includes committed WAL data. To restore, stop the service, copy the file to `var/projects.sqlite` (with no old `-wal`/`-shm` files) and start it again.

## Tests

```sh
npm test                # engine and API (node:test)
npx playwright install chromium webkit
npm run test:e2e        # browser flows, desktop Chromium and iPhone 13 WebKit
npm run test:compile    # needs a running server and arduino-cli: compiles the 9 examples
npm run test:avr        # runs those binaries on a simulated ATmega328P (avr8js) and compares outputs with the engine
```

See [TEST_COVERAGE.md](TEST_COVERAGE.md) for what each suite covers.

## Project layout

- `public/engine.js`: validation, simulation, sketch generator and pinout.
- `public/examples.js`: the 9 starter circuits.
- `public/app.js`, `public/styles.css`: touch editor, library, inspector and views.
- `server.mjs`: API, SQLite storage, versions and `arduino-cli` calls.
- `scripts/`: compile and AVR checks, test server, backup, screenshots.
- `deploy/`: systemd unit.
- `tests/`: engine/API tests and Playwright specs.

## Related projects

- [plc-basics](https://github.com/tatotux/plc-basics): a free PLC course with a tiny Structured Text simulator. Arduino Lab is its hardware companion.
- [sudoku](https://github.com/tatotux/sudoku): nueve., an offline Sudoku PWA built with the same zero-dependency Node.js setup.

## Credits

Created by Eduardo Uribe ([@tatotux](https://github.com/tatotux)). Released under the [MIT License](LICENSE).

If you fork it, use it in a class or build something on top of it, please keep the copyright notice and add a link back to https://github.com/tatotux/arduino-lab. It helps other teachers and makers find the original.

## Cloudflare Pages

Use Node 24, build command `npm run pages` and output directory `dist`.
This build runs entirely in the browser. Saves are local to this device.
Use export to keep backups. Server-only operations require a separate
self-hosted installation. Never publish the repository root or a data folder.
