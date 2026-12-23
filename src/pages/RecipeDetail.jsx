import axios from "axios";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import useLoading from "../hooks/useLoading";

function RecipeDetail() {
  const { id } = useParams();
  const [recipe, setRecipe] = useState({});
  const { loading, stopLoading } = useLoading();
  const [errorMessage, setErrorMessage] = useState("");

  async function fetchRecipe(params) {
    try {
      const { data } = await axios.get(`https://dummyjson.com/recipes/${id}`);

      setRecipe(data);
    } catch (error) {
      setErrorMessage("Could not load recipe details. Please try again.");
    } finally {
     stopLoading();
    }
  }

  useEffect(() => {
    fetchRecipe();
  }, []);

  if (loading) {
    return (
      <main className="min-h-screen bg-background flex flex-col items-center justify-center">
        <div className="w-12 h-12 border-4 border-accent/20 border-t-accent rounded-full animate-spin" />
        <p className="text-muted font-medium mt-5">
          Preparing your recipe...
        </p>
      </main>
    );
  }

  if (errorMessage) {
    return (
      <main className="min-h-screen bg-background max-w-7xl mx-auto px-5 md:px-10 py-10">
        <Link
          to="/"
          className="text-accent hover:underline inline-flex items-center gap-2 mb-8 font-medium"
        >
          <svg
            className="w-5 h-5 stroke-current fill-none"
            strokeWidth="2"
            viewBox="0 0 24 24"
          >
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
          Back to Home
        </Link>

        <div className="max-w-xl mx-auto text-center py-20 px-6 bg-card border border-border rounded-2xl">
          <span className="text-5xl">🍽️</span>

          <h2 className="font-serif text-2xl font-bold text-text mt-5">
            Recipe unavailable
          </h2>

          <p className="text-muted mt-3 text-sm">
            {errorMessage || "Recipe not found."}
          </p>

          <Link
            to="/"
            className="inline-flex mt-7 bg-accent hover:bg-accent-hover text-white px-6 py-3 rounded-xl font-semibold transition-colors"
          >
            Explore Recipes
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background">

      {/* Main Recipe Section */}
      <section className="max-w-7xl mx-auto px-5 md:px-10 pt-8 md:pt-12 pb-14">

        {/* Breadcrumb */}
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm text-muted hover:text-accent transition-colors mb-8 font-medium"
        >
          <svg
            className="w-4 h-4 stroke-current fill-none"
            strokeWidth="2"
            viewBox="0 0 24 24"
          >
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
          Back to all recipes
        </Link>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16 items-center">

          {/* Recipe Image */}
          <div className="relative group">
            <div className="overflow-hidden rounded-3xl shadow-xl shadow-black/10">
              <img
                src={recipe.image}
                alt={recipe.name}
                className="w-full h-[320px] sm:h-[420px] lg:h-[520px] object-cover transition-transform duration-700 group-hover:scale-105"
              />
            </div>

            <div className="absolute bottom-5 left-5 right-5 flex flex-wrap gap-2">
              <span className="bg-white/90 backdrop-blur-md text-gray-900 px-4 py-2 rounded-full text-sm font-bold shadow-md">
                {recipe.cuisine}
              </span>

              <span className="bg-white/90 backdrop-blur-md text-gray-900 px-4 py-2 rounded-full text-sm font-bold shadow-md">
                {recipe.difficulty}
              </span>
            </div>
          </div>

          {/* Recipe Information */}
          <div className="flex flex-col">

            <span className="text-accent text-xs font-bold tracking-[0.2em] uppercase mb-4">
              Discover & Cook
            </span>

            <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl font-bold text-text leading-tight">
              {recipe.name}
            </h1>

            <p className="text-muted mt-5 leading-relaxed text-base">
              A delicious recipe worth trying. Explore the ingredients,
              follow the cooking instructions and create something wonderful.
            </p>

            {/* Rating */}
            <div className="flex items-center gap-2 mt-6">
              <div className="flex items-center gap-1 bg-accent/10 px-3 py-2 rounded-lg">
                <svg
                  className="w-5 h-5 fill-accent"
                  viewBox="0 0 24 24"
                >
                  <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                </svg>

                <span className="font-bold text-text">
                  {recipe.rating}
                </span>
              </div>

              <span className="text-sm text-muted">
                ({recipe.reviewCount} reviews)
              </span>
            </div>

            {/* Quick Information */}
            <div className="grid grid-cols-2 gap-3 mt-8">

              <div className="bg-card border border-border rounded-2xl p-4">
                <span className="text-2xl">🥣</span>
                <p className="text-xs text-muted mt-3">Preparation</p>
                <p className="font-bold text-text text-lg mt-1">
                  {recipe.prepTimeMinutes} mins
                </p>
              </div>

              <div className="bg-card border border-border rounded-2xl p-4">
                <span className="text-2xl">🔥</span>
                <p className="text-xs text-muted mt-3">Cooking Time</p>
                <p className="font-bold text-text text-lg mt-1">
                  {recipe.cookTimeMinutes} mins
                </p>
              </div>

              <div className="bg-card border border-border rounded-2xl p-4">
                <span className="text-2xl">🍽️</span>
                <p className="text-xs text-muted mt-3">Servings</p>
                <p className="font-bold text-text text-lg mt-1">
                  {recipe.servings}
                </p>
              </div>

              <div className="bg-card border border-border rounded-2xl p-4">
                <span className="text-2xl">⚡</span>
                <p className="text-xs text-muted mt-3">Calories</p>
                <p className="font-bold text-text text-lg mt-1">
                  {recipe.caloriesPerServing} kcal
                </p>
              </div>

            </div>

            {/* Meal Type and Tags */}
            <div className="border-t border-border mt-7 pt-6 space-y-5">

              <div>
                <p className="text-xs font-bold text-muted uppercase tracking-wider mb-3">
                  Meal Type
                </p>

                <div className="flex flex-wrap gap-2">
                  {recipe?.mealType?.map((item, index) => (
                    <span
                      key={index}
                      className="px-3 py-1.5 bg-accent/10 text-accent rounded-full text-xs font-semibold"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-bold text-muted uppercase tracking-wider mb-3">
                  Tags
                </p>

                <div className="flex flex-wrap gap-2">
                  {recipe?.tags?.map((item, index) => (
                    <span
                      key={index}
                      className="px-3 py-1.5 bg-card border border-border text-muted rounded-full text-xs font-medium"
                    >
                      #{item}
                    </span>
                  ))}
                </div>
              </div>

            </div>

          </div>
        </div>
      </section>

      {/* Ingredients and Instructions */}
      <section className="bg-card border-t border-border">
        <div className="max-w-7xl mx-auto px-5 md:px-10 py-14 md:py-20">

          <div className="text-center mb-12">
            <span className="text-accent text-xs font-bold tracking-[0.2em] uppercase">
              Let's Get Cooking
            </span>

            <h2 className="font-serif text-3xl md:text-4xl font-bold text-text mt-3">
              Everything You Need
            </h2>

            <p className="text-muted mt-3 text-sm">
              Gather your ingredients and follow the steps below.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-10">

            {/* Ingredients */}
            <div className="bg-background border border-border rounded-3xl p-6 md:p-9">

              <div className="flex items-center gap-4 mb-8">
                <div className="w-12 h-12 rounded-2xl bg-accent/10 flex items-center justify-center text-2xl">
                  🥕
                </div>

                <div>
                  <h2 className="font-serif text-2xl font-bold text-text">
                    Ingredients
                  </h2>
                  <p className="text-muted text-sm mt-1">
                    Everything you'll need
                  </p>
                </div>
              </div>

              <ul className="space-y-4">
                {recipe.ingredients?.map((item, index) => (
                  <li
                    key={index}
                    className="flex items-start gap-3 text-text text-sm md:text-base"
                  >
                    <span className="w-6 h-6 shrink-0 rounded-full bg-accent/10 text-accent flex items-center justify-center text-xs font-bold mt-0.5">
                      {index + 1}
                    </span>

                    <span className="leading-relaxed">
                      {item}
                    </span>
                  </li>
                ))}
              </ul>

            </div>

            {/* Instructions */}
            <div className="bg-background border border-border rounded-3xl p-6 md:p-9">

              <div className="flex items-center gap-4 mb-8">
                <div className="w-12 h-12 rounded-2xl bg-accent/10 flex items-center justify-center text-2xl">
                  👨‍🍳
                </div>

                <div>
                  <h2 className="font-serif text-2xl font-bold text-text">
                    Instructions
                  </h2>
                  <p className="text-muted text-sm mt-1">
                    Follow these steps
                  </p>
                </div>
              </div>

              <ol className="space-y-6">
                {recipe.instructions?.map((step, index) => (
                  <li
                    key={index}
                    className="flex items-start gap-4"
                  >
                    <span className="w-9 h-9 shrink-0 rounded-xl bg-accent text-white flex items-center justify-center text-sm font-bold shadow-sm">
                      {index + 1}
                    </span>

                    <p className="text-text text-sm md:text-base leading-relaxed pt-1.5">
                      {step}
                    </p>
                  </li>
                ))}
              </ol>

            </div>

          </div>

          {/* Bottom Navigation */}
          <div className="flex justify-center mt-14">
            <Link
              to="/"
              className="inline-flex items-center gap-3 bg-accent hover:bg-accent-hover text-white px-8 py-3.5 rounded-xl font-semibold transition-all duration-300 hover:shadow-lg hover:-translate-y-1"
            >
              <svg
                className="w-5 h-5 stroke-current fill-none"
                strokeWidth="2"
                viewBox="0 0 24 24"
              >
                <line x1="19" y1="12" x2="5" y2="12" />
                <polyline points="12 19 5 12 12 5" />
              </svg>
              Explore More Recipes
            </Link>
          </div>

        </div>
      </section>

    </main>
  );

}

export default RecipeDetail;
