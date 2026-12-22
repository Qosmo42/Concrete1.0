import { env } from '@/config/env';
import { ServiceNotConfiguredError } from '@/services/api/client';
import type { MealQueryRequest, MealRecommendationResult } from '@/types';

/**
 * Contract for the future AI meal recommendation service.
 * Does not synthesize mock suggestions when unconfigured.
 */
export async function requestMealRecommendations(
  query: MealQueryRequest,
): Promise<MealRecommendationResult> {
  if (!env.aiServiceUrl) {
    throw new ServiceNotConfiguredError('CampusBite AI Service', 'VITE_AI_SERVICE_URL');
  }

  const response = await fetch(env.aiServiceUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(query),
  });

  if (!response.ok) {
    throw new Error(`AI recommendation service responded with ${response.status}`);
  }

  return (await response.json()) as MealRecommendationResult;
}

export function isAiServiceConfigured(): boolean {
  return env.aiServiceUrl !== null;
}
