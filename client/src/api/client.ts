import axios from 'axios';

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true, // send the httpOnly auth cookie
});

// pull a readable message out of any API error
export function errorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as any;
    if (data?.errors?.length) return data.errors.map((e: any) => e.message).join(', ');
    if (data?.message) return data.message;
    if (err.code === 'ERR_NETWORK') return 'Cannot reach the server';
  }
  return 'Something went wrong';
}