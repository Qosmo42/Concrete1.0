/*
  index.js: shared code that every page loads.

  1. buildHeader()  creates the navbar (with the hamburger menu and theme button)
  2. buildFooter()  creates the footer
  3. lazyLoad()     loads images only when they come into view (book section 9.4.5)

  Each page only has an empty <header id="site-header"> and <footer id="site-footer">.
  The markup for both is created here, once, so it is never copy-pasted.
*/

// The pages that appear in the navbar. "page" matches data-page on each <body>.
const NAV_LINKS = [
  { page: "home", label: "Home", href: "index.html" },
  { page: "recipes", label: "Recipes", href: "pages/html/recipes.html" },
  { page: "kitchen", label: "Pantry Match", href: "pages/html/ai-kitchen.html" },
  { page: "forms", label: "Student Forms", href: "pages/html/forms.html" },
  { page: "about", label: "About", href: "pages/html/about.html" },
];

/*
  Builds the navbar and puts it inside <header id="site-header">.
  root   = path back to the site root ("./" or "../../"), so links work from any folder
  active = which page is open, so its link can be highlighted
*/
function buildHeader(root, active) {
  const header = document.getElementById("site-header");
  if (header === null) return;

  const bar = document.createElement("div");
  bar.className = "container header-bar";

  // Logo
  const logo = document.createElement("a");
  logo.className = "logo";
  logo.href = root + "index.html";
  logo.textContent = "Pantry";
  const logoEnd = document.createElement("span");
  logoEnd.textContent = "Pal";
  logo.appendChild(logoEnd);

  // Navigation links
  const nav = document.createElement("nav");
  nav.className = "main-nav";
  const list = document.createElement("ul");
  NAV_LINKS.forEach(function (link) {
    const item = document.createElement("li");
    const anchor = document.createElement("a");
    anchor.href = root + link.href;
    anchor.textContent = link.label;
    if (link.page === active) {
      anchor.classList.add("active");
    }
    item.appendChild(anchor);
    list.appendChild(item);
  });
  nav.appendChild(list);

  // Buttons on the right: theme switch and hamburger (the hamburger only shows on small screens)
  const tools = document.createElement("div");
  tools.className = "header-tools";

  const themeButton = document.createElement("button");
  themeButton.type = "button";
  themeButton.className = "tool-button";

  const menuButton = document.createElement("button");
  menuButton.type = "button";
  menuButton.className = "tool-button menu-button";
  menuButton.textContent = "Menu";
  menuButton.setAttribute("aria-expanded", "false");

  tools.appendChild(themeButton);
  tools.appendChild(menuButton);

  bar.appendChild(logo);
  bar.appendChild(nav);
  bar.appendChild(tools);
  header.appendChild(bar);

  // Hamburger: one click shows or hides the menu by toggling a CSS class
  menuButton.addEventListener("click", function () {
    nav.classList.toggle("nav-open");
    if (nav.classList.contains("nav-open")) {
      menuButton.textContent = "Close";
      menuButton.setAttribute("aria-expanded", "true");
    } else {
      menuButton.textContent = "Menu";
      menuButton.setAttribute("aria-expanded", "false");
    }
  });

  // Bonus 2: the chosen theme is saved in localStorage so it stays on every page
  const savedTheme = localStorage.getItem("pantrypal-theme");
  if (savedTheme === "dark") {
    document.documentElement.dataset.theme = "dark";
    themeButton.textContent = "Light mode";
  } else {
    document.documentElement.dataset.theme = "light";
    themeButton.textContent = "Dark mode";
  }

  themeButton.addEventListener("click", function () {
    if (document.documentElement.dataset.theme === "dark") {
      document.documentElement.dataset.theme = "light";
      themeButton.textContent = "Dark mode";
      localStorage.setItem("pantrypal-theme", "light");
    } else {
      document.documentElement.dataset.theme = "dark";
      themeButton.textContent = "Light mode";
      localStorage.setItem("pantrypal-theme", "dark");
    }
  });
}

/*
  Builds the footer and puts it inside <footer id="site-footer">.
*/
function buildFooter(root) {
  const footer = document.getElementById("site-footer");
  if (footer === null) return;

  const columns = document.createElement("div");
  columns.className = "container footer-columns";

  // Column 1: short description
  const about = document.createElement("div");
  const aboutTitle = document.createElement("h2");
  aboutTitle.textContent = "PantryPal";
  const aboutText = document.createElement("p");
  aboutText.textContent = "Simple recipes, and a way to find one that fits what is already in your kitchen.";
  about.appendChild(aboutTitle);
  about.appendChild(aboutText);

  // Column 2: main pages
  const pages = document.createElement("nav");
  const pagesTitle = document.createElement("h2");
  pagesTitle.textContent = "Pages";
  pages.appendChild(pagesTitle);
  NAV_LINKS.forEach(function (link) {
    const anchor = document.createElement("a");
    anchor.href = root + link.href;
    anchor.textContent = link.label;
    pages.appendChild(anchor);
  });

  columns.appendChild(about);
  columns.appendChild(pages);

  const bottom = document.createElement("p");
  bottom.className = "container footer-bottom";
  bottom.textContent = "PantryPal, a Web Application Development project by Muhammad Anas and Muhammad Hussnain.";

  footer.appendChild(columns);
  footer.appendChild(bottom);
}

/*
  Lazy loading (book section 9.4.5).
  Images start with data-src instead of src, so the browser does not download them.
  When an image gets close to the visible part of the page, its data-src is copied into src.
  The CSS keeps every parent of a lazy image un-positioned, so offsetTop is measured from the top of the page.
*/
function lazyLoad() {
  const images = document.querySelectorAll("img.lazy");
  images.forEach(function (img) {
    if (img.offsetTop < window.innerHeight + window.pageYOffset) {
      img.src = img.dataset.src;
      img.classList.remove("lazy");
    }
  });
}

// Run everything once the page has been parsed
document.addEventListener("DOMContentLoaded", function () {
  const root = document.body.dataset.root;
  const active = document.body.dataset.page;

  buildHeader(root, active);
  buildFooter(root);

  // Frame events: check again whenever the user scrolls or resizes the window
  window.addEventListener("scroll", lazyLoad);
  window.addEventListener("resize", lazyLoad);
  lazyLoad();
});
