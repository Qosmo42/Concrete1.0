export type Testimonial = {
  quote: string;
  name: string;
  detail: string;
};

// Sample reviews for the demo layout, inspired by the store's
// "Reviews" and "Client love" highlights.
export const testimonials: Testimonial[] = [
  {
    quote:
      "The cotton is so soft and the embroidery is even neater in person. My chikankari kurti has become my go-to for every function.",
    name: "Priya S.",
    detail: "Anokhi Chikankari Kurti",
  },
  {
    quote:
      "Ordered on WhatsApp, dispatched the same evening and delivered in three days. The colour is exactly like the photos.",
    name: "Neha M.",
    detail: "Radha Bandhani Kurti",
  },
  {
    quote:
      "I have washed my Meera kurti a dozen times and it still holds its shape. That is rare with cotton.",
    name: "Kavita R.",
    detail: "Meera Straight Cotton Kurti",
  },
  {
    quote:
      "Visited the Surat showroom and the team helped me style three outfits. Warm, patient and honest about fabric.",
    name: "Aarti P.",
    detail: "Showroom visit",
  },
];
