// Archetypes of the demo project: 15 people in total (the sum of "count").
//
//   id, group, label  identity. "group" is how the report splits results (see "groups" in project.json).
//   fit               primario | secundario | fuera → inside / near / outside the audience you declared. It lets the report
//                     show whether people OUTSIDE your target feel excluded or confused. (Wire-format values, kept stable.)
//   count             how many people of this kind. The total of all counts is the size of the farm.
//   age [min,max], langs {lang: weight}, devices {desktop|mobile: weight}, tech [1-5], patience [1-5]
//   finePrint         (optional, 0-1) chance that this person reads the privacy policy / terms. Default: 0.25 if tech can reach 4-5,
//                     else 0.05. Most people never open them, so keep it low except for sceptics, lawyers, journalists…
//   a11yOk            may this person receive an accessibility need in the cross-cutting assignment?
//   arrival, goals, concerns, background, quirk   lists the generator samples from (written in the project's language).
//
// The generator (src/profiles.mjs) combines this with names, ages and devices using a fixed seed: same seed, same people.

export const archetypes = [
  {
    id: "home-cook", group: "home-cooks", label: "Home cook", fit: "primario", count: 8, age: [24, 65],
    langs: { en: 1 }, devices: { mobile: 0.6, desktop: 0.4 }, tech: [2, 4], patience: [2, 4], a11yOk: true,
    arrival: ["a friend sent you the link", "you searched for a way to keep recipes in one place"],
    goals: ["see if it would replace the pile of screenshots of recipes on your phone", "find out whether it is free", "check whether you can use it while cooking"],
    concerns: ["that it costs money", "that it asks for too much personal data", "that it is complicated to import recipes"],
    background: ["You cook for a family of four on weeknights.", "You love trying new recipes at weekends.", "You are a student who cooks on a budget."],
    quirk: ["You read only the headings.", "You never read the terms.", "You leave if a page takes more than a few seconds."],
  },
  {
    id: "pro-cook", group: "pros", label: "Professional cook", fit: "fuera", count: 3, age: [28, 55],
    langs: { en: 1 }, devices: { desktop: 0.5, mobile: 0.5 }, tech: [2, 4], patience: [1, 3], a11yOk: false,
    arrival: ["a colleague mentioned it in the kitchen"],
    goals: ["see whether it could manage recipes for a restaurant", "check if you can share recipes with a team"],
    concerns: ["that it is only for home use", "no team features", "no export of recipes"],
    background: ["You are a sous-chef in a busy restaurant.", "You run a small catering business."],
    quirk: ["You want to know immediately if it is for professionals."],
  },
  {
    id: "skeptic", group: "skeptics", label: "Privacy-minded skeptic", fit: "secundario", count: 4, age: [30, 60],
    langs: { en: 1 }, devices: { desktop: 0.8, mobile: 0.2 }, tech: [4, 5], patience: [3, 5], finePrint: 0.9, a11yOk: true,
    arrival: ["you are comparing recipe apps"],
    goals: ["find out who is behind the product and what happens with your data"],
    concerns: ["marketing language", "missing privacy policy", "no company information", "hidden costs"],
    background: ["You work in IT and read the terms of everything.", "You are a freelance journalist who writes about apps."],
    quirk: ["You look for a company name, address and privacy policy before anything else."],
  },
];

// The cross-cutting accessibility needs come from the language pack (src/i18n/*.mjs → a11yProfiles) and the counts in
// project.json → "a11y". To define your own, export `a11yProfiles` from this file instead:
//   export const a11yProfiles = [{ mode: "screenreader", label: "…", count: 2, note: "…" }, …];
