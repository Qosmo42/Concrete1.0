// Barèmes vérifiés en décembre 2026 (sources : revolut.com, help.revolut.com,
// americanexpress.com/fr, milesopedia.fr). Tout est modifiable dans les options.

export const CARD_PRESETS = {
  // ---------- Revolut (RevPoints, France) ----------
  revolut_standard: {
    id: "revolut_standard", issuer: "revolut", name: "Revolut Standard",
    pointsPerEuro: 0.1, // 1 point / 10 €
    fx: { base: 0, weekend: 0.01, overLimit: 0.01 }, // 1 % au-delà de 1 000 €/mois
  },
  revolut_plus: {
    id: "revolut_plus", issuer: "revolut", name: "Revolut Plus",
    pointsPerEuro: 0.1,
    fx: { base: 0, weekend: 0.005, overLimit: 0.005 }, // 0,5 % au-delà de 3 000 €/mois
  },
  revolut_premium: {
    id: "revolut_premium", issuer: "revolut", name: "Revolut Premium",
    pointsPerEuro: 0.25, // 1 point / 4 €
    fx: { base: 0, weekend: 0, overLimit: 0 },
  },
  revolut_metal: {
    id: "revolut_metal", issuer: "revolut", name: "Revolut Metal",
    pointsPerEuro: 0.5, // 1 point / 2 €
    fx: { base: 0, weekend: 0, overLimit: 0 },
  },
  revolut_ultra: {
    id: "revolut_ultra", issuer: "revolut", name: "Revolut Ultra",
    pointsPerEuro: 1, // 1 point / 1 €
    fx: { base: 0, weekend: 0, overLimit: 0 },
  },

  // ---------- American Express Membership Rewards (France) ----------
  amex_blue: {
    id: "amex_blue", issuer: "amex", program: "mr", name: "Amex Blue",
    pointsPerEuro: 1, fx: { base: 0.025, weekend: 0, overLimit: 0 },
  },
  amex_green: {
    id: "amex_green", issuer: "amex", program: "mr", name: "Amex Green",
    pointsPerEuro: 1, fx: { base: 0.025, weekend: 0, overLimit: 0 },
  },
  amex_gold: {
    id: "amex_gold", issuer: "amex", program: "mr", name: "Amex Gold",
    pointsPerEuro: 1, fx: { base: 0.025, weekend: 0, overLimit: 0 },
  },
  amex_platinum: {
    id: "amex_platinum", issuer: "amex", program: "mr", name: "Amex Platinum",
    pointsPerEuro: 1, fx: { base: 0.025, weekend: 0, overLimit: 0 },
  },

  // ---------- Air France KLM - American Express (miles directs) ----------
  amex_afklm: {
    id: "amex_afklm", issuer: "amex", program: "direct", name: "Amex Air France KLM",
    milesPerEuro: 0.5, // 10 € = 5 miles
    bonus: { domains: ["airfrance.", "klm.", "transavia.", "hertz."], milesPerEuro: 1 },
    fx: { base: 0.025, weekend: 0, overLimit: 0 },
  },
};

export const DEFAULT_SETTINGS = {
  ownedCards: ["revolut_standard", "amex_gold"],
  revolutToMiles: 1,          // 1 RevPoint = 1 mile (Flying Blue, jusqu'à 1:1)
  amexMrToMiles: 0.8,         // 5 points MR = 4 miles Flying Blue
  revolutOverLimit: false,    // l'utilisateur a déjà dépassé sa limite de change du mois
  showBubble: true,           // bulle sur la page : site avec une offre, et rappel au paiement
  customCards: [],            // cartes personnalisées ajoutées par l'utilisateur
  revolutPayMultiplier: 2,    // Revolut : « au moins le double de RevPoints » avec Revolut Pay
  offersFeedUrl: "",          // URL d'un fichier JSON d'offres partagé (mis à jour par toi ou des partenaires)
  myOffers: [],               // offres ajoutées à la main depuis la popup
};
