/**
 * Return fixed, contextual copy for user-visible failures.
 * Never pass through an exception message, server response, SDK detail, or stack trace.
 */
const APPROVED_AUTH_MESSAGES = new Set([
  "Adresse email ou mot de passe incorrect.",
  "Veuillez confirmer votre adresse email avant de vous connecter.",
  "La connexion prend trop de temps. Vérifiez votre réseau, puis réessayez.",
  "Cette adresse email est déjà associée à un compte.",
  "Le mot de passe doit contenir au moins 6 caractères.",
  "Compte créé. Confirmez votre adresse email, puis connectez-vous.",
]);

export function getUserFacingErrorMessage(error: unknown, fallback: string): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string" &&
    APPROVED_AUTH_MESSAGES.has(error.message)
  ) {
    return error.message;
  }
  return fallback;
}
