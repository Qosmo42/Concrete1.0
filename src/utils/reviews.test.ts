import assert from "node:assert/strict";
import test from "node:test";
import { WORLD_COUNTRIES, filterWorldCountries } from "../data/worldCountries.ts";
import {
  computeReviewSummary,
  filterAndSortReviews,
  type GuestReview,
} from "./reviews.ts";

const SAMPLE_REVIEWS: GuestReview[] = [
  {
    id: "r1",
    propertyId: "villa-1",
    authorName: "Maya",
    authorCountry: "India",
    rating: 5,
    title: "Unforgettable river sunset",
    comment: "Beautiful teak home right by the pier.",
    dateIso: "2026-11-25",
    stayType: "Couple Stay",
    verifiedStay: true,
    photos: ["data:image/jpeg;base64,abc", "data:image/jpeg;base64,def"],
    helpfulCount: 10,
  },
  {
    id: "r2",
    propertyId: "villa-1",
    authorName: "Liam",
    authorCountry: "Australia",
    rating: 4,
    title: "Quiet and spotless",
    comment: "Easy ferry ride into Old Town.",
    dateIso: "2026-11-20",
    stayType: "Solo Retreat",
    verifiedStay: false,
    photos: [],
    helpfulCount: 3,
  },
  {
    id: "r3",
    propertyId: "villa-1",
    authorName: "Sora",
    authorCountry: "Japan",
    rating: 3,
    title: "Great location, warm afternoons",
    comment: "Terrace is lovely in the evening breeze.",
    dateIso: "2026-11-28",
    stayType: "Friends Getaway",
    verifiedStay: true,
    photos: ["data:image/jpeg;base64,xyz"],
    helpfulCount: 1,
  },
];

test("WORLD_COUNTRIES contains 195 unique sovereign countries", () => {
  assert.equal(WORLD_COUNTRIES.length, 195);
  const codes = new Set(WORLD_COUNTRIES.map((c) => c.code));
  const names = new Set(WORLD_COUNTRIES.map((c) => c.name));
  assert.equal(codes.size, 195, "Country ISO codes must be unique");
  assert.equal(names.size, 195, "Country names must be unique");
});

test("filterWorldCountries searches by name, capital, landmark, and region", () => {
  const byName = filterWorldCountries(WORLD_COUNTRIES, "India", "All");
  assert.ok(byName.some((c) => c.code === "IN"));

  const byCapital = filterWorldCountries(WORLD_COUNTRIES, "Tokyo", "All");
  assert.equal(byCapital.length, 1);
  assert.equal(byCapital[0].name, "Japan");

  const byLandmark = filterWorldCountries(WORLD_COUNTRIES, "Machu Picchu", "All");
  assert.equal(byLandmark.length, 1);
  assert.equal(byLandmark[0].name, "Peru");

  const oceania = filterWorldCountries(WORLD_COUNTRIES, "", "Oceania");
  assert.equal(oceania.length, 14);
});

test("computeReviewSummary calculates average, verified count, photo count, and bars", () => {
  const summary = computeReviewSummary(SAMPLE_REVIEWS);
  assert.equal(summary.count, 3);
  assert.equal(summary.average, 4.0);
  assert.equal(summary.verifiedCount, 2);
  assert.equal(summary.photoCount, 3);

  const fiveStar = summary.distribution.find((d) => d.stars === 5);
  const fourStar = summary.distribution.find((d) => d.stars === 4);
  const threeStar = summary.distribution.find((d) => d.stars === 3);
  assert.equal(fiveStar?.count, 1);
  assert.equal(fiveStar?.pct, 33);
  assert.equal(fourStar?.count, 1);
  assert.equal(threeStar?.count, 1);
});

test("filterAndSortReviews filters verified/photos and sorts properly", () => {
  const verified = filterAndSortReviews(SAMPLE_REVIEWS, "verified", "recent");
  assert.deepEqual(verified.map((r) => r.id), ["r3", "r1"]);

  const withPhotos = filterAndSortReviews(SAMPLE_REVIEWS, "photos", "highest");
  assert.deepEqual(withPhotos.map((r) => r.id), ["r1", "r3"]);

  const lowest = filterAndSortReviews(SAMPLE_REVIEWS, "all", "lowest");
  assert.deepEqual(lowest.map((r) => r.id), ["r3", "r2", "r1"]);
});
