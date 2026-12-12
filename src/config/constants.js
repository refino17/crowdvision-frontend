export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000").replace(/\/+$/, "");
export const VIDEO_STREAM_URL = `${API_BASE_URL}/api/video-feed`;
export const DASHBOARD_REFRESH_MS = 15000;
