/**
 * Domain contracts for future AI-powered meal recommendations.
 * Kept strictly type-only until the real backend and AI services are connected.
 */
export type MealDietaryPreference = 'vegetarian' | 'vegan' | 'eggetarian' | 'non-vegetarian' | 'any';

export interface MealQueryRequest {
  prompt: string;
  campusZone?: string;
  dietaryPreference?: MealDietaryPreference;
  maxBudgetInr?: number;
}

export interface MealSuggestion {
  id: string;
  title: string;
  rationale: string;
  dietaryTag: MealDietaryPreference;
  sourceLabel: string;
}

export interface MealRecommendationResult {
  queryId: string;
  suggestions: MealSuggestion[];
  generatedAt: string;
}
