import { t } from "./i18n.js";
// One storage key per project keeps unrelated edits independent across tabs.
const prefix = "arduino-lab:v1:";
export function browserProjects(url, options = {}, storage = localStorage) {
  const [root, id, revisions, number] = url.slice(5).split("/");
  if (root !== "projects")
    throw new Error(t("This feature needs the self-hosted edition."));
  const load = (key) => JSON.parse(storage.getItem(key) || "[]");
  if (!id) {
    const projects = Object.keys(storage)
      .filter((key) => key.startsWith(prefix))
      .map((key) => load(key)[0])
      .filter(Boolean)
      .map(({ project, version, updated }) => ({
        id: project.id,
        name: project.name,
        version,
        updated,
      }))
      .sort((a, b) => b.updated - a.updated);
    return { projects };
  }
  const key = prefix + id;
  const history = load(key);
  const version = history[0]?.version ?? 0;
  if (options.method === "PUT" || options.method === "DELETE") {
    const body = JSON.parse(options.body);
    if (body.version !== version)
      throw Object.assign(new Error(t("Changed in another tab. Save a copy.")), {
        status: 409,
      });
    if (options.method === "DELETE") {
      storage.removeItem(key);
      return {};
    }
    if (body.project.id !== id) throw new Error(t("Unexpected project ID."));
    history.unshift({
      project: body.project,
      updated: Date.now(),
      version: version + 1,
    });
    storage.setItem(key, JSON.stringify(history.slice(0, 30)));
    return history[0];
  }
  if (revisions && !number) return { revisions: history };
  const item = number
    ? history.find((r) => r.version === Number(number))
    : history[0];
  if (!item) throw new Error(t("Project version not found on this device."));
  return item;
}
