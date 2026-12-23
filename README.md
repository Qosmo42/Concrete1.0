# 🍽️ Recipe Finder

A modern and responsive recipe discovery application built with **React + Vite**. Recipe Finder allows users to explore a collection of recipes, browse different dishes, and access detailed information about individual recipes through a clean and intuitive interface.

The application integrates the DummyJSON Recipes API to dynamically retrieve recipe data and uses React Router for seamless navigation between pages. It is designed with a reusable component-based architecture to keep the application organized, maintainable, and easy to extend.

## 🌐 Live Demo

**[Explore Recipe Finder](https://recipe-finder-suprio-dev.vercel.app/)**

## ✨ Features

- **Recipe Discovery:** Browse and explore a collection of recipes fetched from an external API.
- **Recipe Details:** View detailed information about individual recipes through dedicated pages.
- **Dynamic Routing:** Navigate between recipe pages using React Router and dynamic URL parameters.
- **Load More:** Load additional recipes to explore more dishes without navigating away from the listing page.
- **API Integration:** Retrieve recipe information dynamically using Axios.
- **Loading States:** Display appropriate loading states while fetching recipe data.
- **Error Handling:** Handle API request errors to provide a better user experience.
- **Responsive UI:** Enjoy a clean interface designed for different screen sizes.

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| React.js | Component-based UI development |
| Vite | Fast development server and build tool |
| Tailwind CSS | Styling and responsive layouts |
| React Router | Client-side navigation and dynamic routing |
| Axios | HTTP requests and API integration |
| DummyJSON API | Dynamic recipe data source |

## 🌐 API Integration

Recipe Finder uses the [DummyJSON Recipes API](https://dummyjson.com/docs/recipes) as its external data source.

The API provides recipe information that the application uses to display recipe collections and individual recipe details.

**Fetch All Recipes**

```text
https://dummyjson.com/recipes
```

**Fetch a Single Recipe**

```text
https://dummyjson.com/recipes/{id}
```

## 🏗️ Project Architecture

The project follows a component-based architecture that separates reusable UI components, application pages, and entry-point files.

```text
React-Recipe-Project/
│
├── public/
│   ├── favicon/
│   │   └── favicon.ico
│   │
│   └── images/
│       ├── recipe-1.svg
│       ├── recipe-2.svg
│       ├── recipe-3.svg
│       ├── recipe-4.svg
│       ├── recipe-5.svg
│       └── recipe-6.svg
│
├── src/
│   ├── components/
│   │   ├── Navbar.jsx
│   │   └── RecipeCard.jsx
│   │
│   ├── pages/
│   │   ├── Home.jsx
│   │   ├── NotFound.jsx
│   │   └── RecipeDetail.jsx
│   │
│   ├── hooks/
│   │   └── useLoading.js
│   │
│   ├── App.jsx
│   ├── index.css
│   └── main.jsx
│
├── .gitignore
├── eslint.config.js
├── index.html
├── LICENSE
├── package-lock.json
├── package.json
├── README.md
├── vercel.json
└── vite.config.js
```

### Components

- **Navbar.jsx:** Handles the application's navigation interface and provides access to different sections.
- **RecipeCard.jsx:** A reusable component responsible for displaying individual recipe information in a card layout.

### Pages

- **Home.jsx:** The main page where users can browse available recipes, explore the recipe collection, and load additional recipes.
- **RecipeDetail.jsx:** Displays detailed information about a selected recipe by retrieving its ID from the URL and fetching the corresponding data from the API.
- **NotFound.jsx:** Provides a fallback page for routes that do not match any available application page.

### Application Entry Points

- **App.jsx:** Defines the application's routing structure and connects the different pages and components.
- **main.jsx:** Serves as the entry point of the React application and renders the root component.
- **index.css:** Contains the application's global styling.

## 📖 Key Concepts Practiced

- Building reusable components with React.
- Managing component state using `useState`.
- Handling side effects and API requests using `useEffect`.
- Integrating external APIs using Axios.
- Implementing client-side routing with React Router.
- Working with dynamic routes and URL parameters using `useParams`.
- Managing asynchronous data fetching.
- Implementing loading and error states.
- Organizing projects using a component-based architecture.
- Creating responsive user interfaces with Tailwind CSS.

---

**Built with React + Vite** 🚀