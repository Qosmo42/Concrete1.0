export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: false },
  telemetry: false,
  runtimeConfig: { lunivoMode: "", lunivoOrigin: "" },
  modules: ["@nuxt/eslint"],
  css: [
    "@fontsource-variable/sofia-sans",
    "@fontsource-variable/sofia-sans-extra-condensed",
    "~/style.css",
  ],
  app: {
    head: {
      title: "Lunivo: chat with AI characters",
      link: [{ rel: "icon", href: "/icon.png" }],
      meta: [
        {
          name: "viewport",
          content:
            "width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content",
        },
        { name: "theme-color", content: "#0b0a09" },
        {
          name: "description",
          content:
            "Pick a character and start writing. Anime, film, games, history and original characters who answer in your language.",
        },
        { property: "og:title", content: "Lunivo: chat with AI characters" },
        {
          property: "og:image",
          content: "https://lunivo.q7apps.online/img/icon.png",
        },
      ],
    },
  },
  typescript: { strict: true },
});
