import { useEffect, useRef, useState } from "react";
import RecipeCard from "../components/RecipeCard";
import axios from "axios";
import useLoading from "../hooks/useLoading";

function Home() {
  const [recipes, setRecipes] = useState([]);
  const [total, setTotal] = useState(0);
  const { loading, startLoading, stopLoading } = useLoading();
  const [errorMessage, setErrorMessage] = useState("");
  const [query, setQuery] = useState("");
  const searchRef = useRef(null);

  async function fetchRecipes(skipCount, query) {
    try {
      let url = `https://dummyjson.com/recipes?limit=6&skip=${skipCount}`;
      if (query) {
        url = `https://dummyjson.com/recipes/search?limit=6&skip=${skipCount}&q=${encodeURIComponent(query)}`;
      }
      const { data } = await axios.get(url);
      if (data.total === 0) setErrorMessage(`No recipes found for "${query}"`);
      else setErrorMessage("");

      if (skipCount === 0) setRecipes(data.recipes);
      else setRecipes((prev) => [...prev, ...data.recipes]);
      setTotal(data.total);
    } catch (error) {
      setErrorMessage("Please try again later.");
    } finally {
      stopLoading();
    }
  }

  useEffect(() => {
    fetchRecipes(0);
  }, []);

  useEffect(() => {
    searchRef.current.focus();
  }, []);

  function handleSearch(e) {
    e.preventDefault();

    const form = new FormData(e.target);
    let query = form.get("query").trim();

    if (query) {
      fetchRecipes(0, query);
      setQuery(query);
      startLoading();
      return;
    }
    setQuery("");
    startLoading();
    fetchRecipes(0, "");
  }

  return (
    <main className="min-h-screen bg-background">
      {/* Hero Section */}
      <section className="relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-5 md:px-10 pt-16 pb-14 md:pt-24 md:pb-20">
          <div className="max-w-3xl mx-auto text-center">
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-accent/10 text-accent text-xs sm:text-sm font-semibold tracking-wide mb-7">
              <span>✦</span>
              DISCOVER YOUR NEXT FAVOURITE MEAL
            </span>

            <h1 className="font-serif text-4xl sm:text-5xl md:text-7xl font-bold text-text leading-tight tracking-tight">
              Good food,
              <span className="block text-accent italic">great moments.</span>
            </h1>

            <p className="mt-6 text-muted text-base md:text-lg leading-relaxed max-w-xl mx-auto">
              Explore delicious recipes, discover new flavours and find
              inspiration for your next homemade masterpiece.
            </p>

            {/* Search Bar */}
            <form
              onSubmit={handleSearch}
              className="flex flex-row gap-2 max-w-xl mx-auto mt-10 p-2 bg-card border border-border rounded-2xl shadow-lg shadow-black/5"
            >
              <div className="flex items-center flex-1 gap-3 px-3">
                <span className="text-xl text-muted">⌕</span>

                <input
                  type="text"
                  ref={searchRef}
                  placeholder="Search dishes, ingredients..."
                  name="query"
                  className="w-full min-w-0 py-3 bg-transparent text-text placeholder:text-muted outline-none text-sm md:text-base"
                />
              </div>

              <button
                type="submit"
                className="shrink-0 bg-accent hover:bg-accent-hover text-white px-4 sm:px-8 py-3 rounded-xl font-semibold text-sm sm:text-base transition-all duration-300 hover:shadow-md active:scale-95"
              >
                Search →
              </button>
            </form>

            <p className="mt-5 text-xs text-muted">
              Find something delicious to cook today.
            </p>
          </div>
        </div>
      </section>

      {/* Recipe Collection */}
      <section className="max-w-7xl mx-auto px-5 md:px-10 pb-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-9">
          <div>
            <span className="text-accent text-xs font-bold tracking-[0.2em] uppercase">
              Explore & Enjoy
            </span>

            <h2 className="font-serif text-3xl md:text-4xl font-bold text-text mt-2">
              {query ? `Results for "${query}"` : "Explore Recipes"}
            </h2>

            <p className="text-muted text-sm mt-2">
              {query
                ? "Here are the recipes we found for you."
                : "Handpicked inspiration for your next delicious creation."}
            </p>
          </div>

          <div className="text-sm text-muted font-medium">
            {total > 0 && `${total} recipes available`}
          </div>
        </div>

        {/* Loading */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="w-10 h-10 border-4 border-accent/20 border-t-accent rounded-full animate-spin"></div>
            <p className="mt-5 text-muted font-medium">
              Preparing something delicious...
            </p>
          </div>
        )}

        {/* Error Message */}
        {!loading && errorMessage && (
          <div className="max-w-xl mx-auto text-center py-16 px-6 bg-card border border-border rounded-2xl">
            <span className="text-5xl">🍽️</span>

            <h3 className="font-serif text-2xl font-bold text-text mt-5">
              No recipes found
            </h3>

            <p className="text-muted mt-3 text-sm">{errorMessage}</p>

            <p className="text-muted text-xs mt-4">
              Try searching with a different dish or ingredient.
            </p>
          </div>
        )}

        {/* Recipe Grid */}
        {!loading && !errorMessage && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
            {recipes.map((recipe) => (
              <RecipeCard key={recipe.id} recipe={recipe} />
            ))}
          </div>
        )}

        {/* Load More */}
        {recipes.length < total && (
          <div className="flex justify-center mt-12">
            <button
              type="submit"
              onClick={() => fetchRecipes(recipes.length, query)}
              className="group flex items-center gap-3 px-9 py-3.5 rounded-xl border border-accent text-accent font-semibold hover:bg-accent hover:text-white transition-all duration-300"
            >
              Load More Recipes
              <span className="transition-transform duration-300 group-hover:translate-y-1">
                ↓
              </span>
            </button>
          </div>
        )}
      </section>
    </main>
  );
}

export default Home;
