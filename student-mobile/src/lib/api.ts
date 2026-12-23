import axios from 'axios';

export const api = axios.create({
  baseURL: '/api',
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('lms_student_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('lms_student_token');
      localStorage.removeItem('lms_student_user');
    }
    return Promise.reject(err);
  }
);

export interface StudentUser {
  id: number;
  name: string;
  email: string;
  role: string;
  department?: string;
  rollNumber?: string;
  phone?: string;
}
