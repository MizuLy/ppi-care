import { API } from "../utils/api";

// every admin call sends the sign-in cookie; a 401 means the session is over
async function request(path, { json, ...options } = {}) {
  let res;
  try {
    res = await fetch(`${API}/api/admin${path}`, {
      credentials: "include",
      ...options,
      ...(json && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(json) }),
    });
  } catch {
    throw new Error("Cannot reach the server. Is it running?");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw Object.assign(new Error(body.error || `Request failed (${res.status})`), { status: res.status });
  }
  return res;
}
const getJson = async (path, options) => (await request(path, options)).json();

export const me = () => getJson("/me");
export const login = (email, password) => getJson("/login", { method: "POST", json: { email, password } });
export const logout = () => getJson("/logout", { method: "POST" });
export const fetchStats = () => getJson("/stats");
export const fetchAiUsage = () => getJson("/ai-usage");
export const listStations = (kind) => getJson(`/${kind}`);
export const saveStation = (kind, { id, ...body }) =>
  getJson(id ? `/${kind}/${id}` : `/${kind}`, { method: id ? "PUT" : "POST", json: body });
export const deleteStation = (kind, id) => getJson(`/${kind}/${id}`, { method: "DELETE" });

export function importStations(kind, file, { dryRun, removeMissing }) {
  const form = new FormData();
  form.append("file", file);
  form.append("dryRun", String(dryRun));
  form.append("removeMissing", String(removeMissing));
  return getJson(`/${kind}/import`, { method: "POST", body: form });
}

export const fetchDatasets = () => getJson("/autodoctor");
export const fetchDatasetRows = (set) => getJson(`/autodoctor/${set}/rows`);
export const importDataset = (set, file, { dryRun }) => {
  const form = new FormData();
  form.append("file", file);
  form.append("dryRun", String(dryRun));
  return getJson(`/autodoctor/${set}/import`, { method: "POST", body: form });
};
export const downloadDataset = async (set, what) =>
  (await request(what === "template" ? `/autodoctor/${set}/template` : `/autodoctor/${set}/export?format=${what}`)).blob();

export const exportStations = async (kind) => (await request(`/${kind}/export`)).blob();
