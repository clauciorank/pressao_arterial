import axios from "axios";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export const api = axios.create({ baseURL: API_URL });

export function setAuthToken(token: string | null) {
  if (token) {
    api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common["Authorization"];
  }
}

// Auth
export const authApi = {
  register: (data: { name: string; email: string; password: string; role: string }) =>
    api.post("/auth/register", data),
  login: (data: { email: string; password: string }) => api.post("/auth/login", data),
  me: () => api.get("/auth/me"),
};

// Measurements
export const measurementsApi = {
  list: (params?: { page?: number; patient_id?: string }) =>
    api.get("/measurements/", { params }),
  create: (data: object) => api.post("/measurements/", data),
  update: (id: string, data: object) => api.put(`/measurements/${id}`, data),
  delete: (id: string) => api.delete(`/measurements/${id}`),
};

// Patients (admin)
export const patientsApi = {
  list: () => api.get("/patients/"),
  create: (data: { name: string; email: string; password: string }) =>
    api.post("/patients/", data),
  get: (id: string) => api.get(`/patients/${id}`),
};

// Dashboard
export const dashboardApi = {
  stats: (params?: { period?: number; patient_id?: string }) =>
    api.get("/dashboard/stats", { params }),
};

// Profile
export const profileApi = {
  get: () => api.get("/profile/"),
  update: (data: object) => api.put("/profile/", data),
};
