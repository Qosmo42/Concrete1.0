import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...entradas: ClassValue[]) => twMerge(clsx(entradas));
