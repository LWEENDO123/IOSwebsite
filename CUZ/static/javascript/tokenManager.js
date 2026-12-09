import { API_BASE, apiFetch } from "./api.js?v=20261204-1";

function relativePath(url) {
  return url.startsWith(API_BASE) ? url.slice(API_BASE.length) : url;
}

export function authorizedGet(url) {
  return apiFetch(relativePath(url), { method: "GET" });
}

export function authorizedPost(url, body) {
  return apiFetch(relativePath(url), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function authorizedPut(url, body) {
  return apiFetch(relativePath(url), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function authorizedDelete(url) {
  return apiFetch(relativePath(url), { method: "DELETE" });
}
