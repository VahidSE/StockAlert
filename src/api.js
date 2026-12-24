const DEFAULT_API_BASE_URL = import.meta.env.DEV
  ? "/api/v1"
  : "https://openheroapi-hxg8augpb6gjfqb7.westus3-01.azurewebsites.net/api/v1";
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, "");

export async function apiRequest(path, { token, method = "GET", body } = {}) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error(`Could not connect to the API at ${API_BASE_URL}. Check that it is running and accessible from this app.`);
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const message = typeof data === "string"
      ? data
      : data?.detail || data?.message || data?.title || `Request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  return data;
}

export function extractToken(value) {
  if (typeof value === "string") {
    const token = value.trim();
    return token.split(".").length === 3 ? token : "";
  }
  if (!value || typeof value !== "object") return "";

  const tokenKeys = ["token", "accesstoken", "access_token", "jwt"];
  for (const [key, candidate] of Object.entries(value)) {
    if (tokenKeys.includes(key.toLowerCase()) && typeof candidate === "string") {
      const token = candidate.trim();
      if (token.split(".").length === 3) return token;
    }
  }

  for (const [key, candidate] of Object.entries(value)) {
    if (["data", "result", "auth", "authentication"].includes(key.toLowerCase())) {
      const nestedToken = extractToken(candidate);
      if (nestedToken) return nestedToken;
    }
  }
  return "";
}

export function readField(record, names, fallback = "—") {
  if (!record || typeof record !== "object") return fallback;
  const wanted = names.map((name) => name.toLowerCase());
  const entry = Object.entries(record).find(([key]) => wanted.includes(key.toLowerCase()));
  return entry && entry[1] !== null && entry[1] !== undefined && entry[1] !== ""
    ? entry[1]
    : fallback;
}

function findList(value, label) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") {
    const expectedKeys = [label, "items", "data", "results", "result"];
    for (const key of expectedKeys) {
      const candidate = Object.entries(value).find(([name]) => name.toLowerCase() === key)?.[1];
      if (Array.isArray(candidate)) return candidate;
      if (candidate && typeof candidate === "object") {
        const nested = findList(candidate, label);
        if (nested) return nested;
      }
    }
  }
  return null;
}

export function readList(value, label) {
  const list = findList(value, label);
  if (list) return list;
  throw new Error(`The API returned an unexpected ${label} response. Check the endpoint response shape.`);
}

export function roleLabel(value) {
  if (value === null || value === undefined || value === "") return "Unknown role";
  const role = Number(value);
  if (role === 0) return "Admin";
  if (role === 1) return "User";
  return "Unknown role";
}
