import { browserProjects } from "./browser-projects.js";
const localOnly = document.documentElement.hasAttribute("data-browser-only");
const savedLabel = localOnly ? "Saved on device · v" : "Saved on server · v";
import {
  KINDS,
  uid,
  node,
  project,
  validate,
  createRuntime,
  step,
  compile,
  pinout,
  allowedPins,
} from "./engine.js";
import { EXAMPLES } from "./examples.js";
const $ = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
let view = "home",
  tab = "logic",
  p = null,
  version = 0,
  selected = null,
  selectedWire = -1,
  pendingPort = null,
  zoom = 1;
let list = [],
  runtime = createRuntime(),
  inputs = {},
  running = false,
  dirty = false,
  saving = null,
  saveTimer = null,
  conflict = false,
  saveText = "All saved",
  history = [],
  future = [],
  trace = [],
  build = null,
  building = false,
  ports = [],
  query = "";
const app = $("#app"),
  dialog = $("#dialog");
const clone = (x) => JSON.parse(JSON.stringify(x));
function toast(text) {
  $("#toast").textContent = text;
  $("#toast").classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $("#toast").classList.remove("show"), 4000);
}
async function api(url, options = {}) {
  if (localOnly) return browserProjects(url, options);
  const res = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  const data = await res.json();
  if (!res.ok)
    throw Object.assign(new Error(data.error || "Could not complete the request."), {
      status: res.status,
      log: data.log,
    });
  return data;
}
function localSet() {
  try {
    if (p)
      localStorage.setItem(
        "arduino-lab-draft",
        JSON.stringify({ project: p, version, dirty }),
      );
  } catch {
    toast("No local storage left. Export a JSON backup.");
  }
}
function localDraft() {
  try {
    return JSON.parse(localStorage.getItem("arduino-lab-draft"));
  } catch {
    return null;
  }
}
function setStatus(text) {
  saveText = text;
  const el = $("#save-state");
  if (el) el.textContent = text;
}
function changed(before) {
  if (before) {
    history.push(before);
    if (history.length > 60) history.shift();
    future = [];
  }
  dirty = true;
  conflict = false;
  build = null;
  runtime = createRuntime();
  trace = [];
  running = false;
  localSet();
  setStatus("Unsaved changes…");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => save(), 900);
}
function edit(fn) {
  if (!p) return;
  const before = clone(p);
  fn();
  changed(before);
  renderEditor();
}
async function save() {
  clearTimeout(saveTimer);
  if (saving) {
    await saving;
    if (dirty && !conflict) return save();
    return;
  }
  if (!p || !dirty || conflict) return;
  const checked = validate(p);
  if (checked.errors.length) {
    setStatus("Local draft · fix the errors to sync");
    return;
  }
  const snapshot = clone(p),
    oldVersion = version;
  setStatus("Saving…");
  saving = (async () => {
    try {
      const result = await api("/api/projects/" + snapshot.id, {
        method: "PUT",
        body: JSON.stringify({ project: snapshot, version: oldVersion }),
      });
      if (p?.id === snapshot.id) {
        version = result.version;
        dirty = JSON.stringify(p) !== JSON.stringify(snapshot);
        setStatus(
          dirty
            ? "Unsaved changes…"
            : savedLabel + version,
        );
        localSet();
      }
    } catch (e) {
      if (p?.id === snapshot.id) {
        conflict = e.status === 409;
        setStatus(
          conflict
            ? "Conflict · use Save copy in the menu"
            : "Not synced · draft is safe on this device",
        );
      }
      toast(e.message);
    } finally {
      saving = null;
    }
  })();
  await saving;
}
async function refresh() {
  try {
    list = (await api("/api/projects")).projects;
  } catch (e) {
    toast("Storage unavailable. Check your browser settings or recover your draft.");
  }
}
function setProject(next, v = 0, isDirty = false) {
  clearTimeout(saveTimer);
  p = clone(next);
  version = v;
  dirty = isDirty;
  conflict = false;
  history = [];
  future = [];
  selected = null;
  selectedWire = -1;
  pendingPort = null;
  runtime = createRuntime();
  inputs = {};
  running = false;
  trace = [];
  build = null;
  tab = "logic";
  view = "editor";
  zoom = innerWidth < 600 ? 0.78 : 1;
  setStatus(
    isDirty ? "Draft recovered" : savedLabel + v,
  );
  localSet();
  render();
}
async function createFrom(index) {
  await save();
  const next =
    index === "blank"
      ? project("My new project")
      : EXAMPLES[Number(index)].create();
  setProject(next, 0, true);
  await save();
  renderEditor();
}
async function openProject(id) {
  await save();
  try {
    const result = await api("/api/projects/" + id);
    setProject(result.project, result.version);
  } catch (e) {
    toast(e.message);
  }
}
async function goHome(next = "home") {
  dialog.close();
  await save();
  running = false;
  clearTimeout(saveTimer);
  view = next;
  query = "";
  await refresh();
  render();
}
function shell() {
  app.innerHTML =
    '<div class="app-shell"><aside class="sidebar"><a href="#" class="brand" data-action="home"><img src="/icon.svg" alt=""><div>arduino<span style="font-weight:400">lab</span><small>IDEAS THAT COME ALIVE</small></div></a><div class="side-label">WORKSPACE</div><nav><button class="nav-button ' +
    (view === "home" ? "active" : "") +
    '" data-action="home"><span class="nav-icon">▦</span> My projects</button><button class="nav-button ' +
    (view === "examples" ? "active" : "") +
    '" data-action="examples"><span class="nav-icon">◇</span> Browse examples</button><button class="nav-button" data-action="help"><span class="nav-icon">⌘</span> Getting started</button></nav><div class="side-bottom"><div class="side-board"><span class="eyebrow">YOUR BOARD</span><strong>Arduino Uno</strong>ATmega328P · 16 MHz<br><span class="dot"></span> Simulation + real hardware</div><span class="dot"></span> ' + (localOnly ? "Browser workshop<br>Projects on this device" : "Workshop on your server<br>Projects shared on this network") + '</div></aside><main class="main"><header class="topbar"><button class="mobile-brand ghost" data-action="home"><img src="/icon.svg" alt="">arduinolab</button><div class="breadcrumb">Your digital workshop <span style="margin:0 10px">/</span> <strong>' +
    (view === "editor"
      ? "Project editor"
      : view === "examples"
        ? "Example library"
        : "My projects") +
    '</strong></div><div class="row"><span class="pill"><span class="dot"></span> Arduino Uno</span><button class="ghost small" data-action="help" aria-label="Help">?</button><span class="avatar">YOU</span></div></header><div id="content"></div></main></div>';
}
function boardArt() {
  return '<svg viewBox="0 0 440 220" aria-label="Illustration of an Arduino board wired to an LED"><path d="M60 65H130V110H170M280 85H355V45H390M280 145H330V185H390" fill="none" stroke="#a4c978" stroke-width="3"/><circle cx="60" cy="65" r="22" fill="#274840" stroke="#83a465"/><path d="M50 65h20m-10-10v20" stroke="#c6ed8a" stroke-width="2"/><g transform="translate(125 36) rotate(-7 90 75)"><rect width="178" height="148" rx="12" fill="#568e72" stroke="#85b291" stroke-width="2"/><circle cx="12" cy="12" r="5" fill="#193a30" stroke="#a7c5a1"/><circle cx="165" cy="135" r="5" fill="#193a30" stroke="#a7c5a1"/><rect x="12" y="28" width="32" height="35" rx="3" fill="#d4dcd3"/><rect x="16" y="97" width="26" height="22" rx="4" fill="#233630"/><rect x="64" y="77" width="88" height="24" rx="2" fill="#1d2d27"/><path d="M68 73v-6m8 6v-6m8 6v-6m8 6v-6m8 6v-6m8 6v-6m8 6v-6m8 6v-6m8 6v-6m8 6v-6M68 105v6m8-6v6m8-6v6m8-6v6m8-6v6m8-6v6m8-6v6m8-6v6m8-6v6m8-6v6" stroke="#bdcbb5" stroke-width="3"/><rect x="62" y="8" width="95" height="13" rx="2" fill="#1e3029"/><rect x="60" y="125" width="99" height="13" rx="2" fill="#1e3029"/><text x="65" y="54" fill="#e3efdc" font-size="19" font-family="monospace">UNO</text><text x="65" y="65" fill="#c8e3b9" font-size="6" letter-spacing="2">DIGITAL WORKSHOP</text><circle cx="52" cy="32" r="3" fill="#c6ed8a"/></g><circle cx="390" cy="45" r="13" fill="#f0bc67" stroke="#f8dfaa" stroke-width="3"/><circle cx="390" cy="45" r="23" fill="#f0bc6718"/><rect x="365" y="169" width="55" height="29" rx="7" fill="#2d4e40" stroke="#8dad72"/><text x="392" y="188" fill="#d4e7b9" text-anchor="middle" font-size="11" font-family="monospace">HIGH</text></svg>';
}
function previewSvg(index = 0) {
  const label = ["LED", "RS", "TOF", "&", "CTU", "PWM", "180°", "3×", "TON"][
    index % 9
  ];
  return (
    '<svg viewBox="0 0 270 100" aria-hidden="true"><path d="M68 50H105V35H160V50H198" fill="none" stroke="#98ad84" stroke-width="2"/><rect x="18" y="30" width="56" height="40" rx="6" fill="#fff" stroke="#bac9ae"/><circle cx="47" cy="50" r="8" fill="#dfebcf" stroke="#91a87c"/><rect x="105" y="20" width="60" height="42" rx="6" fill="#fff" stroke="#bac9ae"/><text x="135" y="46" fill="#63824f" font-family="monospace" text-anchor="middle" font-size="13">' +
    label +
    '</text><rect x="197" y="31" width="53" height="40" rx="6" fill="#fff" stroke="#bac9ae"/><circle cx="224" cy="51" r="9" fill="#eab565" stroke="#d9a457"/></svg>'
  );
}
function renderHome() {
  const draft = localDraft();
  $("#content").innerHTML =
    '<div class="page"><div class="between page-heading"><div><div class="eyebrow muted" style="margin-bottom:12px">WIRE IT. SIMULATE IT. BUILD IT.</div><h1>' +
    (view === "examples" ? "Aprende construyendo." : "Your workbench.") +
    '</h1><p class="muted">' +
    (view === "examples"
      ? "Real examples, ready to open, change and take to your Arduino."
      : "Every good idea starts with one connection.") +
    '</p></div><button class="primary" data-action="new">＋ New project</button></div>' +
    (view === "home"
      ? '<section class="hero"><div class="hero-copy"><div class="eyebrow">YOUR FIRST CIRCUIT</div><h2>From diagram<br>to <span>real world.</span></h2><p>Wire a push button to an LED. Simulate your idea and turn it into code for your Arduino.</p><button class="lime" data-action="example" data-index="0">Build my first circuit &nbsp; ↗</button></div><div class="hero-art">' +
        boardArt() +
        "</div></section>"
      : "") +
    (draft?.dirty
      ? '<div class="warnings between" style="margin:0 0 22px"><span>There is an unsynced local draft: <strong>' +
        esc(draft.project.name) +
        '</strong></span><button class="small" data-action="recover">Recover</button></div>'
      : "") +
    '<div class="between section-heading"><h2>' +
    (view === "home"
      ? 'My projects <span class="muted" style="font-size:12px;margin-left:7px">' +
        list.length +
        "</span>"
      : "Example library") +
    "</h2>" +
    (view === "home"
      ? '<input id="project-search" class="search" placeholder="Search projects…" aria-label="Search projects" value="' +
        esc(query) +
        '">'
      : '<span class="pill">9 circuits · editable</span>') +
    '</div><div class="cards" id="project-cards">' +
    cards() +
    "</div>" +
    (view === "home"
      ? '<div class="between section-heading space-top"><h2>An idea for your next project</h2><button class="ghost small" data-action="examples">See all ↗</button></div><div class="cards">' +
        [1, 5, 4].map((i) => exampleCard(i)).join("") +
        "</div>"
      : "") +
    '<div class="hint-row"><span>◇</span><span>Functional simulation of logic and I/O. Pins and wiring documented for Arduino Uno. Export your projects to keep a backup.</span></div></div>';
}
function cards() {
  return view === "examples"
    ? EXAMPLES.map((_, i) => exampleCard(i)).join("")
    : list
        .filter((r) => r.name.toLowerCase().includes(query.toLowerCase()))
        .map(
          (r, i) =>
            '<button class="project-card" data-action="open" data-id="' +
            esc(r.id) +
            '"><div class="card-preview">' +
            previewSvg(i) +
            '</div><div class="card-body"><h3>' +
            esc(r.name) +
            '</h3><p>Arduino Uno · FBD diagram</p><div class="card-footer"><span>' +
            new Date(r.updated).toLocaleDateString("en", {
              day: "numeric",
              month: "short",
            }) +
            '</span><span class="badge">VERSION ' +
            r.version +
            "</span></div></div></button>",
        )
        .join("") +
        '<button class="project-card new-card" data-action="new"><span class="plus">＋</span>Room for your next idea</button>';
}
function exampleCard(i) {
  const e = EXAMPLES[i];
  return (
    '<button class="project-card" data-action="example" data-index="' +
    i +
    '"><div class="card-preview">' +
    previewSvg(i) +
    '</div><div class="card-body"><h3>' +
    esc(e.name) +
    "</h3><p>" +
    esc(e.description) +
    '</p><div class="card-footer"><span class="badge">' +
    e.category +
    "</span><span>Open ↗</span></div></div></button>"
  );
}
function render() {
  shell();
  if (view === "editor") renderEditor();
  else renderHome();
}
function renderEditor() {
  if (!p) return;
  const scroll = $(".canvas-viewport"),
    position = scroll ? { x: scroll.scrollLeft, y: scroll.scrollTop } : null;
  $("#content").innerHTML =
    '<div class="editor-head"><div style="min-width:0;flex:1"><input class="project-title" id="project-name" maxlength="100" aria-label="Project name" value="' +
    esc(p.name) +
    '"><div class="save-state" id="save-state">' +
    esc(saveText) +
    '</div></div><div class="row"><button class="small" data-action="save">Save</button><button class="small" data-action="menu" aria-label="Project options">•••</button></div></div><div class="editor-toolbar"><div class="tabs" role="tablist">' +
    [
      ["logic", "Logic"],
      ["circuit", "Circuit"],
      ["code", "Code"],
      ["monitor", "Monitor"],
    ]
      .map(
        ([id, title]) =>
          '<button class="tab ' +
          (tab === id ? "active" : "") +
          '" role="tab" aria-selected="' +
          (tab === id) +
          '" data-action="tab" data-tab="' +
          id +
          '">' +
          title +
          "</button>",
      )
      .join("") +
    '</div><div class="row"><button class="small ghost" data-action="undo" ' +
    (!history.length ? "disabled" : "") +
    ' aria-label="Undo">↶</button><button class="small ghost" data-action="redo" ' +
    (!future.length ? "disabled" : "") +
    ' aria-label="Redo">↷</button><button class="small" data-action="reset">↺ Reset</button><button class="primary small" data-action="run" id="run-button">' +
    (running ? "Ⅱ Pause" : "▶ Simulate") +
    '</button></div></div><div class="editor-body"><section class="workspace">' +
    (tab === "logic"
      ? logicView()
      : tab === "circuit"
        ? circuitView()
        : tab === "code"
          ? codeView()
          : monitorView()) +
    '</section><aside class="inspector" id="inspector">' +
    inspector() +
    "</aside></div>";
  if (position && $(".canvas-viewport")) {
    $(".canvas-viewport").scrollLeft = position.x;
    $(".canvas-viewport").scrollTop = position.y;
  }
  if (tab === "logic") drawWires();
  if (tab === "code") renderBuild();
  updateLive();
}
function logicView() {
  return (
    '<div class="canvas-tools"><button class="primary small" data-action="add">＋ Add block</button><div class="row"><button class="small" data-action="zoom-out" aria-label="Zoom out">−</button><button class="small" data-action="fit">' +
    Math.round(zoom * 100) +
    '%</button><button class="small" data-action="zoom-in" aria-label="Zoom in">＋</button></div></div><div class="canvas-viewport"><div class="stage-wrap" style="width:' +
    1500 * zoom +
    "px;height:" +
    1000 * zoom +
    'px"><div class="stage" style="transform:scale(' +
    zoom +
    ')"><svg class="wires" aria-label="Diagram wires"></svg>' +
    p.nodes.map((n) => nodeHtml(n)).join("") +
    "</div></div></div>" +
    (!p.nodes.length
      ? '<div class="connection-tip">Add a block to start your circuit.</div>'
      : pendingPort
        ? '<div class="connection-tip">Tap an input to connect. Escape cancels.</div>'
        : "") +
    '<div class="statusbar"><span id="scan-status">○ Simulation stopped</span><span>' +
    p.nodes.length +
    " blocks · " +
    p.wires.length +
    " wires · scan 10 ms</span></div>"
  );
}
function inputControl(n, full = false) {
  if (n.type === "analog")
    return (
      '<input type="range" min="0" max="1023" value="' +
      (inputs[n.id] || 0) +
      '" data-input="' +
      n.id +
      '" aria-label="' +
      esc(n.label) +
      ' analog value">'
    );
  if (n.type === "button" || n.type === "switch")
    return (
      '<button class="node-input ' +
      (inputs[n.id] ? "on" : "") +
      '" data-action="toggle-input" data-id="' +
      n.id +
      '" aria-pressed="' +
      !!inputs[n.id] +
      '">' +
      (inputs[n.id]
        ? n.type === "button"
          ? "Release"
          : "ON"
        : n.type === "button"
          ? "Press"
          : "OFF") +
      "</button>"
    );
  return (
    '<span class="node-value" data-value="' +
    n.id +
    '">' +
    (runtime.values[n.id] || 0) +
    "</span>"
  );
}
function nodeHtml(n) {
  const k = KINDS[n.type],
    phys = k.physical;
  return (
    '<article class="node ' +
    (selected === n.id ? "selected" : "") +
    '" data-node="' +
    n.id +
    '" style="left:' +
    n.x +
    "px;top:" +
    n.y +
    "px;min-height:" +
    Math.max(104, 70 + k.inputs.length * 28) +
    'px"><div class="node-head" data-drag="' +
    n.id +
    '"><span>' +
    esc(n.label) +
    '</span><span class="symbol">' +
    esc(k.symbol) +
    '</span></div><div class="node-body"><span>' +
    esc(
      phys
        ? (n.params.pin?.startsWith("A") ? "" : "D") + n.params.pin
        : k.group,
    ) +
    "</span>" +
    inputControl(n) +
    "</div>" +
    k.inputs
      .map(
        (name, i) =>
          '<button class="port" style="top:' +
          (50 + i * 28) +
          'px" data-action="input-port" data-id="' +
          n.id +
          '" data-port="' +
          i +
          '" aria-label="' +
          esc(n.label) +
          " input " +
          name +
          '" title="' +
          name +
          '"></button>',
      )
      .join("") +
    (!phys || ["input", "analog"].includes(phys)
      ? '<button class="port out ' +
        (pendingPort === n.id ? "active" : "") +
        '" style="top:50px" data-action="output-port" data-id="' +
        n.id +
        '" aria-label="' +
        esc(n.label) +
        ' output" title="Output"></button>'
      : "") +
    "</article>"
  );
}
function drawWires() {
  const svg = $(".wires");
  if (!svg) return;
  svg.innerHTML = p.wires
    .map((w, i) => {
      const a = p.nodes.find((n) => n.id === w.from),
        b = p.nodes.find((n) => n.id === w.to);
      if (!a || !b) return "";
      const x = a.x + 180,
        y = a.y + 67,
        tx = b.x,
        ty = b.y + 67 + w.port * 28,
        dx = Math.max(60, Math.abs(tx - x) * 0.5);
      const d =
        "M " +
        x +
        " " +
        y +
        " C " +
        (x + dx) +
        " " +
        y +
        ", " +
        (tx - dx) +
        " " +
        ty +
        ", " +
        tx +
        " " +
        ty;
      return (
        '<path class="wire ' +
        (selectedWire === i ? "selected" : "") +
        '" data-wire-live="' +
        i +
        '" d="' +
        d +
        '"/><path class="wire-hit" data-action="wire" data-index="' +
        i +
        '" d="' +
        d +
        '"><title>Select wire</title></path>'
      );
    })
    .join("");
}
function inspector() {
  const checked = validate(p),
    n = p.nodes.find((n) => n.id === selected);
  let text = '<div class="eyebrow">INSPECTOR</div>';
  if (selectedWire >= 0 && p.wires[selectedWire]) {
    const w = p.wires[selectedWire],
      from = p.nodes.find((n) => n.id === w.from),
      to = p.nodes.find((n) => n.id === w.to);
    text +=
      "<h3>Signal connection</h3><p>" +
      esc(from.label) +
      " → " +
      esc(to.label) +
      " · " +
      KINDS[to.type].inputs[w.port] +
      '</p><button class="danger delete-button" data-action="delete-wire">Remove wire</button>';
  } else if (n) {
    const k = KINDS[n.type];
    text +=
      '<div class="between"><h3>' +
      esc(k.name) +
      '</h3><span class="badge">' +
      esc(k.symbol) +
      '</span></div><label class="full">Label<input data-param="label" value="' +
      esc(n.label) +
      '" maxlength="80"></label>';
    if (k.physical)
      text +=
        '<label class="full">Pin on Arduino Uno<select data-param="pin">' +
        allowedPins(n)
          .map(
            (pin) =>
              "<option " +
              (n.params.pin === pin ? "selected" : "") +
              ' value="' +
              pin +
              '">' +
              (pin.startsWith("A") ? "" : "D") +
              pin +
              "</option>",
          )
          .join("") +
        "</select></label>";
    const names = {
      value: "Value",
      period: "Period (ms)",
      on: "On time (ms)",
      phase: "Phase (ms)",
      ms: "Time (ms)",
      preset: "Max count",
      inMin: "Input min",
      inMax: "Input max",
      outMin: "Output min",
      outMax: "Output max",
      frequency: "Frequency (Hz)",
    };
    for (const [key, value] of Object.entries(k.defaults))
      if (typeof value === "number")
        text +=
          "<label>" +
          names[key] +
          '<input type="number" min="0" max="60000" data-param="' +
          key +
          '" value="' +
          n.params[key] +
          '"></label>';
    if (n.type === "compare")
      text +=
        '<label class="full">Operation<select data-param="op">' +
        [">=", "<=", ">", "<", "==", "!="]
          .map(
            (op) =>
              "<option " +
              (n.params.op === op ? "selected" : "") +
              ">" +
              esc(op) +
              "</option>",
          )
          .join("") +
        "</select></label>";
    if (n.type === "led")
      text +=
        '<label class="full">LED color<input type="color" data-param="color" value="' +
        esc(
          /^#[a-f0-9]{6}$/i.test(n.params.color) ? n.params.color : "#efae58",
        ) +
        '"></label>';
    k.inputs.forEach((name, i) => {
      const w = p.wires.find((w) => w.to === n.id && w.port === i);
      text +=
        '<label class="full">Input ' +
        name +
        '<select data-connection="' +
        i +
        '"><option value="">Not connected · 0</option>' +
        p.nodes
          .filter(
            (x) =>
              x.id !== n.id &&
              (!KINDS[x.type].physical ||
                ["input", "analog"].includes(KINDS[x.type].physical)),
          )
          .map(
            (x) =>
              '<option value="' +
              x.id +
              '" ' +
              (w?.from === x.id ? "selected" : "") +
              ">" +
              esc(x.label) +
              "</option>",
          )
          .join("") +
        "</select></label>";
    });
    text +=
      '<div class="help-card">' +
      (k.physical
        ? esc(pinout(p).find((x) => x.id === n.id)?.wiring)
        : n.type === "counter"
          ? "Counts rising edges up to the max. RESET wins."
          : n.type === "latch"
            ? "SET turns the memory on. RESET wins and turns it off."
            : n.type === "pulse"
              ? "Fixed-length pulse. A new edge only fires it again after the last pulse ends."
              : "Inputs are evaluated every cycle, left to right, following the wires.") +
      '</div><button class="danger delete-button" data-action="delete-node">Delete block</button>';
  } else
    text +=
      '<h3>Design your next idea.</h3><p>Select a block to change its settings and assign its pins.</p><div class="help-card"><strong>Wiring is simple</strong><br>1. Tap the output dot.<br>2. Tap the input of another block.<br>3. Press Simulate and change the inputs.<br><br>Drag the header to move a block. Tap a wire to remove it.</div><button class="delete-button" data-action="add">＋ Browse blocks</button>';
  if (checked.errors.length)
    text +=
      '<div class="error-box" style="margin-top:20px">' +
      checked.errors.map(esc).join("<br>") +
      "</div>";
  if (checked.warnings.length)
    text +=
      '<div class="warnings">' +
      checked.warnings.map(esc).join("<br>") +
      "</div>";
  return text;
}
function circuitView() {
  const physical = p.nodes.filter((n) => KINDS[n.type].physical),
    height = Math.max(560, physical.length * 90 + 100);
  const diagram =
    '<svg class="circuit-diagram" viewBox="0 0 820 ' +
    height +
    '" role="img" aria-label="Arduino Uno with components and pin assignments"><rect x="300" y="100" width="225" height="380" rx="20" fill="#4f896e" stroke="#326a50" stroke-width="3"/><circle cx="317" cy="117" r="7" fill="#e1e3cc"/><circle cx="508" cy="462" r="7" fill="#e1e3cc"/><rect x="282" y="140" width="58" height="70" rx="5" fill="#c4ccc7" stroke="#929d97"/><rect x="288" y="151" width="28" height="45" fill="#e3e7e0"/><rect x="322" y="360" width="40" height="40" rx="5" fill="#233c31"/><rect x="379" y="295" width="106" height="40" rx="3" fill="#1c3328"/><text x="432" y="319" font-size="9" font-family="monospace" fill="#a3b59f" text-anchor="middle">ATMEGA328P</text><text x="364" y="247" fill="#eef3e4" font-size="34" font-weight="700">UNO</text><text x="365" y="268" fill="#bfd8b7" font-size="10" letter-spacing="2">ARDUINO LAB</text><circle cx="365" cy="157" r="4" fill="#d0eb95"/><text x="376" y="161" font-size="8" fill="#dce9cd">ON</text>' +
    Array.from(
      { length: 12 },
      (_, i) =>
        '<rect x="500" y="' +
        (134 + i * 25) +
        '" width="12" height="16" rx="1" fill="#203629"/><circle cx="506" cy="' +
        (142 + i * 25) +
        '" r="3" fill="#b9c3aa"/><text x="490" y="' +
        (146 + i * 25) +
        '" text-anchor="end" fill="#e0ebd3" font-size="9" font-family="monospace">D' +
        (i + 2) +
        "</text>",
    ).join("") +
    Array.from(
      { length: 6 },
      (_, i) =>
        '<rect x="311" y="' +
        (228 + i * 20) +
        '" width="12" height="13" fill="#203629"/><text x="330" y="' +
        (238 + i * 20) +
        '" fill="#e0ebd3" font-size="9" font-family="monospace">A' +
        i +
        "</text>",
    ).join("") +
    physical
      .map((n, i) => {
        const rowY = 70 + i * 85,
          mode = KINDS[n.type].physical,
          left = ["input", "analog"].includes(mode),
          x = left ? 35 : 620,
          pinY = n.params.pin.startsWith("A")
            ? 234 + Number(n.params.pin.slice(1)) * 20
            : 142 + (Number(n.params.pin) - 2) * 25,
          pinX = n.params.pin.startsWith("A") ? 317 : 506,
          wireX = left ? x + 160 : x,
          color = left ? "#648cba" : "#b88b3f";
        return (
          '<path d="M ' +
          pinX +
          " " +
          pinY +
          " H " +
          (left ? 265 - i * 8 : 555 + i * 8) +
          " V " +
          rowY +
          " H " +
          wireX +
          '" stroke="' +
          color +
          '" stroke-width="2" fill="none" data-physical-wire="' +
          n.id +
          '"/><circle cx="' +
          pinX +
          '" cy="' +
          pinY +
          '" r="4" fill="' +
          color +
          '"/><rect x="' +
          x +
          '" y="' +
          (rowY - 27) +
          '" width="160" height="56" rx="9" fill="white" stroke="#c8d1bf"/><text x="' +
          (x + 14) +
          '" y="' +
          (rowY - 6) +
          '" font-size="11" fill="#2d4737">' +
          esc(n.label.slice(0, 21)) +
          '</text><text x="' +
          (x + 14) +
          '" y="' +
          (rowY + 13) +
          '" font-size="10" fill="#7d8c73" font-family="monospace">' +
          (n.params.pin.startsWith("A") ? "" : "D") +
          n.params.pin +
          " · " +
          esc(mode.toUpperCase()) +
          '</text><circle cx="' +
          (x + 140) +
          '" cy="' +
          rowY +
          '" r="6" fill="#c1cbb5" data-circuit-led="' +
          n.id +
          '"/>'
        );
      })
      .join("") +
    '<path d="M317 430V' +
    (height - 35) +
    'H760" fill="none" stroke="#64715e" stroke-width="2"/><text x="345" y="' +
    (height - 44) +
    '" font-size="11" fill="#64715e">Common GND · full wiring in Code → Pinout</text></svg>';
  return (
    '<div class="board-view"><div class="between"><div><h2>Your circuit, pin by pin.</h2><p class="mode-note">Physical wiring follows the pin of each block. Tap a component to change its pin.</p></div></div><div class="circuit-scroller">' +
    diagram +
    '</div><div class="controls-grid">' +
    physical
      .map(
        (n) =>
          '<div class="io-card"><button class="ghost small" data-action="select" data-id="' +
          n.id +
          '">' +
          esc(n.label) +
          " ↗</button><p>" +
          (n.params.pin.startsWith("A") ? "" : "D") +
          n.params.pin +
          " · " +
          esc(KINDS[n.type].name) +
          '</p><div class="between">' +
          (n.type === "led" || n.type === "pwm"
            ? '<span class="led-bulb" data-led="' + n.id + '"></span>'
            : "") +
          inputControl(n, true) +
          "</div></div>",
      )
      .join("") +
    "</div>" +
    (!physical.length
      ? '<p class="empty">Add a button, LED or another component from Logic.</p>'
      : "") +
    "</div>"
  );
}
function codeView() {
  let code;
  try {
    code = compile(p);
  } catch (e) {
    code = "// " + e.message;
  }
  return (
    '<div class="code-view"><div class="between wrap"><div><h2>Ready to leave the screen.</h2><p class="mode-note">Arduino code generated from your diagram. Download the sketch for Arduino IDE.</p></div><button class="primary" data-action="compile" ' + (localOnly ? 'style="display:none" disabled ' : '') +
    (building ? "disabled" : "") +
    ">" +
    (building ? "Compiling…" : "✓ Compile for Uno") +
    '</button></div><div class="row wrap"><button class="small" data-action="download-ino">↓ Sketch .ino</button><button class="small" data-action="export">↓ Project JSON</button><button class="small" data-action="pinout">↓ Wiring guide</button></div><div id="build-result"></div><pre><code>' +
    esc(code) +
    '</code></pre><div class="between"><h3>Pinout and wiring</h3><span class="badge">ARDUINO UNO · 5V</span></div><div class="table-wrap"><table><thead><tr><th>COMPONENT</th><th>PIN</th><th>PHYSICAL WIRING</th></tr></thead><tbody>' +
    pinout(p)
      .map(
        (r) =>
          "<tr><td>" +
          esc(r.component) +
          '</td><td class="mono">' +
          esc(r.pin) +
          "</td><td>" +
          esc(r.wiring) +
          "</td></tr>",
      )
      .join("") +
    '</tbody></table></div><p class="mode-note" style="margin-top:18px">Diagram lines are logic signals; the pinout describes the physical wiring. Functional model: no current, bounce or third-party library simulation.</p></div>'
  );
}
function renderBuild() {
  const el = $("#build-result");
  if (!el || !build) return;
  el.innerHTML = build.error
    ? '<div class="error-box" style="margin-top:15px">' +
      esc(build.error) +
      '</div><div class="build-log">' +
      esc(build.log || "") +
      "</div>"
    : '<div class="build-result"><div class="between wrap"><strong>✓ Compile finished</strong><a class="pill" href="' +
      esc(build.hex) +
      '" download>↓ Firmware .hex</a></div><div class="build-log">' +
      esc(build.log) +
      '</div><p class="mode-note" style="margin-top:15px">To upload from your phone, plug the Arduino into this server over USB.</p><div class="row wrap"><select id="serial-port" aria-label="USB port">' +
      (ports.length
        ? ports.map((x) => "<option>" + esc(x) + "</option>").join("")
        : '<option value="">No USB boards connected</option>') +
      '</select><button class="small" data-action="ports">↻ Detect</button><button class="primary small" data-action="upload" ' +
      (!ports.length ? "disabled" : "") +
      ">Upload to Arduino</button></div></div>";
}
function monitorView() {
  return (
    '<div class="monitor"><h2>What happens every cycle.</h2><p class="mode-note">Simulation time and output signals. The simulation pauses when the app is hidden.</p><div class="monitor-grid"><div class="stat"><small>Simulated time</small><strong id="sim-time">0.00 s</strong></div><div class="stat"><small>Logic cycles</small><strong id="sim-scans">0</strong></div><div class="stat"><small>Nominal period</small><strong>10 ms</strong></div></div><canvas id="trace" width="1000" height="300" aria-label="Signal chart for the last 10 seconds"></canvas><div class="trace-key">' +
    p.nodes
      .filter(
        (n) =>
          KINDS[n.type].physical &&
          !["input", "analog"].includes(KINDS[n.type].physical),
      )
      .map(
        (n, i) =>
          '<span style="color:' +
          ["#74b04a", "#d59c3f", "#6e9aca", "#be83c8"][i % 4] +
          '">━ ' +
          esc(n.label) +
          "</span>",
      )
      .join("") +
    '</div><div class="table-wrap space-top"><table><thead><tr><th>BLOCK</th><th>TYPE</th><th>VALUE</th></tr></thead><tbody>' +
    p.nodes
      .map(
        (n) =>
          "<tr><td>" +
          esc(n.label) +
          "</td><td>" +
          esc(KINDS[n.type].name) +
          '</td><td class="mono" data-value="' +
          n.id +
          '">0</td></tr>',
      )
      .join("") +
    "</tbody></table></div></div>"
  );
}
function updateLive() {
  if (view !== "editor" || !p) return;
  document
    .querySelectorAll("[data-value]")
    .forEach((el) => (el.textContent = runtime.values[el.dataset.value] || 0));
  document
    .querySelectorAll("[data-node]")
    .forEach((el) =>
      el.classList.toggle("live", !!runtime.values[el.dataset.node]),
    );
  document
    .querySelectorAll("[data-wire-live]")
    .forEach((el) =>
      el.classList.toggle(
        "live",
        !!runtime.values[p.wires[Number(el.dataset.wireLive)]?.from],
      ),
    );
  document.querySelectorAll("[data-led]").forEach((el) => {
    const n = p.nodes.find((n) => n.id === el.dataset.led),
      value = runtime.values[n.id] || 0;
    el.classList.toggle("on", !!value);
    el.style.setProperty(
      "--led",
      /^#[0-9a-f]{6}$/i.test(n.params.color) ? n.params.color : "#efae58",
    );
    el.style.opacity =
      n.type === "pwm" ? String(0.15 + (0.85 * value) / 255) : "1";
  });
  document
    .querySelectorAll("[data-circuit-led]")
    .forEach((el) =>
      el.setAttribute(
        "fill",
        runtime.values[el.dataset.circuitLed] ? "#eeb359" : "#c1cbb5",
      ),
    );
  document
    .querySelectorAll("[data-physical-wire]")
    .forEach((el) =>
      el.setAttribute(
        "stroke-width",
        runtime.values[el.dataset.physicalWire] ? "4" : "2",
      ),
    );
  const status = $("#scan-status");
  if (status)
    status.textContent =
      (running ? "● Running" : "○ Paused") +
      " · " +
      (runtime.now / 1000).toFixed(2) +
      " s";
  if ($("#sim-time"))
    $("#sim-time").textContent = (runtime.now / 1000).toFixed(2) + " s";
  if ($("#sim-scans")) $("#sim-scans").textContent = runtime.scans;
  const canvas = $("#trace");
  if (canvas) {
    const ctx = canvas.getContext("2d"),
      out = p.nodes.filter(
        (n) =>
          KINDS[n.type].physical &&
          !["input", "analog"].includes(KINDS[n.type].physical),
      );
    ctx.clearRect(0, 0, 1000, 300);
    ctx.strokeStyle = "#31483c";
    ctx.lineWidth = 1;
    for (let x = 0; x < 1000; x += 100) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 300);
      ctx.stroke();
    }
    out.forEach((n, i) => {
      ctx.strokeStyle = ["#c6ed8a", "#f5b65a", "#8cb6e4", "#cf9adc"][i % 4];
      ctx.lineWidth = 2;
      ctx.beginPath();
      const band = 280 / Math.max(1, out.length),
        base = 15 + i * band,
        max = n.type === "pwm" ? 255 : n.type === "servo" ? 180 : 1;
      trace.forEach((r, j) => {
        const x = (j * 1000) / 200,
          y = base + band * 0.8 - ((r[n.id] || 0) / max) * band * 0.65;
        j ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      });
      ctx.stroke();
    });
  }
}
function modal(title, body, actions = "") {
  dialog.innerHTML =
    '<div class="between dialog-heading"><h2>' +
    title +
    '</h2><button class="ghost" data-action="close-dialog" aria-label="Close">✕</button></div>' +
    body +
    (actions ? '<div class="dialog-actions">' + actions + "</div>" : "");
  if (!dialog.open) dialog.showModal();
}
function newDialog() {
  modal(
    "A new idea.",
    '<p class="muted">Start blank or from a circuit that already works.</p><div class="dialog-grid"><button class="block-option" data-action="example" data-index="blank"><span class="symbol">＋</span>Blank project<small>THE CANVAS IS YOURS</small></button>' +
      EXAMPLES.map(
        (e, i) =>
          '<button class="block-option" data-action="example" data-index="' +
          i +
          '"><span class="symbol">' +
          ["◉", "RS", "TOF", "&", "CTU", "≈", "↗", "◌", "TON"][i] +
          "</span>" +
          esc(e.name) +
          "<small>" +
          e.category +
          "</small></button>",
      ).join("") +
      "</div>",
  );
}
function addDialog() {
  modal(
    "Block library",
    '<p class="muted">Inputs, logic and outputs. Everything your next circuit needs.</p>' +
      [...new Set(Object.values(KINDS).map((k) => k.group))]
        .map(
          (group) =>
            '<div class="library-group"><h3>' +
            group.toUpperCase() +
            '</h3><div class="dialog-grid">' +
            Object.entries(KINDS)
              .filter(([, k]) => k.group === group)
              .map(
                ([type, k]) =>
                  '<button class="block-option" data-action="add-kind" data-type="' +
                  type +
                  '"><span class="symbol">' +
                  esc(k.symbol) +
                  "</span>" +
                  k.name +
                  "</button>",
              )
              .join("") +
            "</div></div>",
        )
        .join(""),
  );
}
function download(name, text, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function guide() {
  return (
    "# " +
    p.name +
    "\n\nArduino Uno — diagram and wiring generated by Arduino Lab.\n\n" +
    pinout(p)
      .map((r) => r.component + " [" + r.pin + "]\n" + r.wiring)
      .join("\n\n") +
    "\n\n1. Disconnect power before wiring.\n2. Wire exactly the pins listed, with a common GND.\n3. External LED: 330 Ω resistor in series. Motors and loads: use a driver, never a pin directly.\n4. Servo: external regulated supply and common GND.\n5. Open sketch.ino in Arduino IDE, pick Uno and the USB port, compile and upload.\n6. The simulation models logic in 10 ms cycles. It does not model electricity, bounce, tolerances, power draw or faults.\n"
  );
}
async function handle(action, el) {
  switch (action) {
    case "home":
      return goHome();
    case "examples":
      return goHome("examples");
    case "new":
      return newDialog();
    case "example":
      dialog.close();
      return createFrom(el.dataset.index);
    case "open":
      return openProject(el.dataset.id);
    case "recover": {
      const d = localDraft();
      if (d?.project) {
        const check = validate(d.project);
        if (check.errors.length) {
          toast("The draft has errors. Import a valid backup.");
          return;
        }
        setProject(d.project, d.version, true);
      }
      return;
    }
    case "save":
      await save();
      return;
    case "tab":
      tab = el.dataset.tab;
      pendingPort = null;
      renderEditor();
      return;
    case "close-dialog":
      dialog.close();
      return;
    case "add":
      return addDialog();
    case "add-kind": {
      dialog.close();
      const type = el.dataset.type,
        used = new Set(
          p.nodes
            .filter((n) => KINDS[n.type].physical)
            .map((n) => n.params.pin),
        );
      const n = node(
        type,
        100 + (p.nodes.length % 4) * 250,
        100 + Math.floor(p.nodes.length / 4) * 165,
      );
      if (KINDS[type].physical) {
        const free = allowedPins(n).find((x) => !used.has(x));
        if (!free) {
          toast("No free pins for this component.");
          return;
        }
        n.params.pin = free;
      }
      edit(() => {
        p.nodes.push(n);
        selected = n.id;
        selectedWire = -1;
      });
      return;
    }
    case "select":
      selected = el.dataset.id;
      selectedWire = -1;
      $("#inspector").innerHTML = inspector();
      return;
    case "wire":
      selectedWire = Number(el.dataset.index);
      selected = null;
      pendingPort = null;
      $("#inspector").innerHTML = inspector();
      drawWires();
      return;
    case "output-port":
      pendingPort = pendingPort === el.dataset.id ? null : el.dataset.id;
      renderEditor();
      return;
    case "input-port": {
      if (!pendingPort) {
        selected = el.dataset.id;
        selectedWire = -1;
        $("#inspector").innerHTML = inspector();
        toast("Tap an output first, or pick the connection in the inspector.");
        return;
      }
      const from = pendingPort,
        to = el.dataset.id,
        port = Number(el.dataset.port),
        next = clone(p);
      next.wires = next.wires.filter((w) => w.to !== to || w.port !== port);
      next.wires.push({ from, to, port });
      const check = validate(next);
      if (check.errors.length) {
        toast(check.errors[0]);
        return;
      }
      pendingPort = null;
      edit(() => (p = next));
      return;
    }
    case "delete-node":
      edit(() => {
        p.nodes = p.nodes.filter((n) => n.id !== selected);
        p.wires = p.wires.filter(
          (w) => w.from !== selected && w.to !== selected,
        );
        selected = null;
      });
      return;
    case "delete-wire":
      edit(() => {
        p.wires.splice(selectedWire, 1);
        selectedWire = -1;
      });
      return;
    case "zoom-in":
      zoom = Math.min(1.5, zoom + 0.15);
      renderEditor();
      return;
    case "zoom-out":
      zoom = Math.max(0.4, zoom - 0.15);
      renderEditor();
      return;
    case "fit":
      zoom = innerWidth < 600 ? 0.6 : 0.85;
      renderEditor();
      $(".canvas-viewport").scrollTo(0, 0);
      return;
    case "undo":
      if (history.length) {
        const old = history.pop();
        future.push(clone(p));
        p = old;
        changed();
        renderEditor();
      }
      return;
    case "redo":
      if (future.length) {
        history.push(clone(p));
        p = future.pop();
        changed();
        renderEditor();
      }
      return;
    case "toggle-input":
      inputs[el.dataset.id] = inputs[el.dataset.id] ? 0 : 1;
      el.classList.toggle("on", !!inputs[el.dataset.id]);
      el.setAttribute("aria-pressed", !!inputs[el.dataset.id]);
      el.textContent = inputs[el.dataset.id]
        ? p.nodes.find((n) => n.id === el.dataset.id).type === "button"
          ? "Release"
          : "ON"
        : p.nodes.find((n) => n.id === el.dataset.id).type === "button"
          ? "Press"
          : "OFF";
      return;
    case "run": {
      const check = validate(p);
      if (check.errors.length) {
        toast(check.errors[0]);
        return;
      }
      running = !running;
      el.textContent = running ? "Ⅱ Pause" : "▶ Simulate";
      updateLive();
      return;
    }
    case "reset":
      runtime = createRuntime();
      trace = [];
      inputs = {};
      running = false;
      renderEditor();
      return;
    case "menu":
      modal(
        "Your project",
        '<div class="dialog-grid"><button data-action="duplicate">Save copy</button><button data-action="export">Export JSON</button><button data-action="import">Import JSON</button><button data-action="revisions">Version history</button><button class="danger" data-action="confirm-delete">Delete project</button><button data-action="home">Go to projects</button></div>',
      );
      return;
    case "duplicate": {
      dialog.close();
      await save();
      const next = clone(p);
      next.id = uid();
      next.name = (next.name + " · copy").slice(0, 100);
      setProject(next, 0, true);
      await save();
      renderEditor();
      return;
    }
    case "export":
      download("arduino-project.json", JSON.stringify(p, null, 2));
      return;
    case "import": {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json,application/json";
      input.onchange = async () => {
        try {
          const file = input.files[0];
          if (!file) return;
          if (file.size > 256000) throw new Error("Archivo demasiado grande.");
          const next = JSON.parse(await file.text()),
            check = validate(next);
          if (check.errors.length) throw new Error(check.errors.join("\n"));
          next.id = uid();
          await save();
          dialog.close();
          setProject(next, 0, true);
          await save();
          renderEditor();
        } catch (e) {
          toast(e.message);
        }
      };
      input.click();
      return;
    }
    case "revisions": {
      await save();
      if (!version) {
        toast("Save your project first.");
        return;
      }
      const data = await api("/api/projects/" + p.id + "/revisions");
      modal(
        "Version history",
        '<p class="muted">The last 30 versions are kept. Restoring creates a new version.</p>' +
          data.revisions
            .map(
              (r) =>
                '<div class="between" style="padding:10px 0;border-bottom:1px solid var(--line)"><span>v' +
                r.version +
                " · " +
                new Date(r.updated).toLocaleString("en") +
                '</span><button class="small" data-action="restore" data-version="' +
                r.version +
                '">Restore</button></div>',
            )
            .join(""),
      );
      return;
    }
    case "restore": {
      const r = await api(
        "/api/projects/" + p.id + "/revisions/" + el.dataset.version,
      );
      dialog.close();
      edit(() => (p = r.project));
      await save();
      return;
    }
    case "confirm-delete":
      modal(
        "Delete this project?",
        "<p>This deletes <strong>" +
          esc(p.name) +
          "</strong> and its versions. You can export a copy first.</p>",
        '<button data-action="export">Export JSON</button><button class="danger" data-action="delete-project">Delete for good</button>',
      );
      return;
    case "delete-project":
      await save();
      if (version)
        await api("/api/projects/" + p.id, {
          method: "DELETE",
          body: JSON.stringify({ version }),
        });
      dialog.close();
      try {
        localStorage.removeItem("arduino-lab-draft");
      } catch {}
      p = null;
      dirty = false;
      await goHome();
      toast("Project deleted.");
      return;
    case "download-ino":
      download("sketch.ino", compile(p), "text/plain");
      return;
    case "pinout":
      download("conexiones.txt", guide(), "text/plain");
      return;
    case "compile": {
      if (building) return;
      const check = validate(p);
      if (check.errors.length) {
        toast(check.errors[0]);
        return;
      }
      await save();
      const snapshot = JSON.stringify(p);
      building = true;
      build = null;
      renderEditor();
      try {
        const result = await api("/api/compile", {
          method: "POST",
          body: JSON.stringify({ project: JSON.parse(snapshot) }),
        });
        if (JSON.stringify(p) === snapshot) {
          build = result;
          ports = (await api("/api/boards")).ports;
        } else
          toast("The circuit changed during the compile. Compile again.");
      } catch (e) {
        build = { error: e.message, log: e.log };
      } finally {
        building = false;
        if (view === "editor") renderEditor();
      }
      return;
    }
    case "ports":
      ports = (await api("/api/boards")).ports;
      renderBuild();
      return;
    case "upload": {
      const port = $("#serial-port").value;
      if (!port || !build?.buildId) return;
      modal(
        "Upload to the real Arduino",
        "<p>This replaces the program on the <strong>Arduino Uno at " +
          esc(port) +
          '</strong>. When it starts, the program will drive the pins listed in the pinout.</p><p class="muted">Check that the wiring matches and that this is the board you want to program.</p>',
        '<button data-action="close-dialog">Cancel</button><button class="primary" data-action="confirm-upload" data-port="' +
          esc(port) +
          '">Confirm and upload</button>',
      );
      return;
    }
    case "confirm-upload": {
      const port = el.dataset.port;
      el.disabled = true;
      el.textContent = "Uploading…";
      try {
        const result = await api("/api/upload", {
          method: "POST",
          body: JSON.stringify({ buildId: build.buildId, port, confirm: true }),
        });
        dialog.close();
        toast("Program uploaded to the Arduino.");
        build.log += "\n" + result.log;
        renderBuild();
      } catch (e) {
        dialog.close();
        toast(e.message);
      }
      return;
    }
    case "help":
      modal(
        "From an idea to your Arduino.",
        '<div style="line-height:1.8"><h3>1. Build</h3><p>Create a project or open an example. Add blocks, drag them and wire an output to an input. You can also connect from the inspector dropdowns.</p><h3>2. Simulate</h3><p>Press Simulate. Buttons have two actions, Press and Release, so they are easy to use with one finger. Active wires light up. Watch timing and signals in Monitor.</p><h3>3. Connect your board</h3><p>Circuit shows the pins. In Code you can download the wiring guide and the .ino sketch. Open the sketch in Arduino IDE to compile and upload.</p><h3>Your work, saved</h3><p>Projects save automatically and keep 30 versions. Export a JSON backup before clearing your data.</p><h3>What the lab covers</h3><p>FBD editor and functional simulator for Arduino Uno. It does not run arbitrary sketches or simulate current, resistors, bounce, sensor protocols or the full CPU. Real loads need correct wiring and power.</p><p class="muted">iPhone: Safari → Share → Add to Home Screen. For HTTPS, serve the app with a certificate your phone trusts.</p></div>',
      );
      return;
  }
}
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-action]");
  if (el) {
    e.preventDefault();
    Promise.resolve(handle(el.dataset.action, el)).catch((err) =>
      toast(err.message),
    );
    return;
  }
  const n = e.target.closest("[data-node]");
  if (n) {
    selected = n.dataset.node;
    selectedWire = -1;
    document
      .querySelectorAll("[data-node]")
      .forEach((x) =>
        x.classList.toggle("selected", x.dataset.node === selected),
      );
    $("#inspector").innerHTML = inspector();
  }
});
document.addEventListener("input", (e) => {
  const el = e.target;
  if (el.id === "project-search") {
    query = el.value;
    $("#project-cards").innerHTML = cards();
  }
  if (el.dataset.input) inputs[el.dataset.input] = Number(el.value);
});
document.addEventListener("change", (e) => {
  const el = e.target;
  if (!p) return;
  if (el.id === "project-name") {
    const name = el.value.trim();
    if (!name) {
      el.value = p.name;
      return;
    }
    edit(() => (p.name = name));
    return;
  }
  if (el.dataset.param) {
    const n = p.nodes.find((n) => n.id === selected);
    if (!n) return;
    const key = el.dataset.param,
      next = clone(p),
      target = next.nodes.find((x) => x.id === selected);
    if (key === "label") target.label = el.value.trim() || KINDS[n.type].name;
    else
      target.params[key] =
        typeof KINDS[n.type].defaults[key] === "number"
          ? Number(el.value)
          : el.value;
    const check = validate(next);
    if (check.errors.length) {
      toast(check.errors[0]);
      renderEditor();
      return;
    }
    edit(() => (p = next));
  }
  if (el.dataset.connection !== undefined) {
    const next = clone(p),
      port = Number(el.dataset.connection);
    next.wires = next.wires.filter((w) => w.to !== selected || w.port !== port);
    if (el.value) next.wires.push({ from: el.value, to: selected, port });
    const checked = validate(next);
    if (checked.errors.length) {
      toast(checked.errors[0]);
      renderEditor();
      return;
    }
    edit(() => (p = next));
  }
});
document.addEventListener("pointerdown", (e) => {
  const head = e.target.closest("[data-drag]");
  if (!head || e.button !== 0) return;
  const n = p.nodes.find((n) => n.id === head.dataset.drag),
    before = clone(p),
    start = { x: e.clientX, y: e.clientY, nx: n.x, ny: n.y };
  let moved = false;
  selected = n.id;
  selectedWire = -1;
  e.preventDefault();
  const move = (ev) => {
    const dx = (ev.clientX - start.x) / zoom,
      dy = (ev.clientY - start.y) / zoom;
    if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
    n.x = Math.round(Math.max(20, Math.min(1300, start.nx + dx)));
    n.y = Math.round(Math.max(65, Math.min(840, start.ny + dy)));
    const el = document.querySelector('[data-node="' + n.id + '"]');
    if (el) {
      el.style.left = n.x + "px";
      el.style.top = n.y + "px";
    }
    drawWires();
  };
  const end = () => {
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerup", end);
    document.removeEventListener("pointercancel", end);
    if (moved) changed(before);
    renderEditor();
  };
  document.addEventListener("pointermove", move);
  document.addEventListener("pointerup", end);
  document.addEventListener("pointercancel", end);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    pendingPort = null;
    if (view === "editor" && !dialog.open) renderEditor();
  }
  if (
    ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName) ||
    view !== "editor" ||
    dialog.open
  )
    return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    handle(e.shiftKey ? "redo" : "undo");
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    save();
  }
  if (e.key === "Delete" || e.key === "Backspace") {
    if (selected) handle("delete-node");
    else if (selectedWire >= 0) handle("delete-wire");
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    running = false;
    inputs = {};
    localSet();
    save();
  } else if (view === "editor") renderEditor();
});
window.addEventListener("beforeunload", (e) => {
  localSet();
  if (dirty) {
    e.preventDefault();
    e.returnValue = "";
  }
});
window.addEventListener("online", () => {
  if (dirty && !conflict) save();
});
setInterval(() => {
  if (!running || !p || document.hidden) return;
  try {
    for (let i = 0; i < 5; i++) step(p, runtime, inputs, 10);
    trace.push({ ...runtime.values });
    if (trace.length > 200) trace.shift();
    updateLive();
  } catch (e) {
    running = false;
    toast(e.message);
  }
}, 50);
await refresh();
render();
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
