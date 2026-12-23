import { Link } from "react-router-dom";

function RecipeCard({ recipe }) {
  const {
    id,
    prepTimeMinutes,
    cookTimeMinutes,
    image,
    name,
    cuisine,
    difficulty,
    rating,
  } = recipe;
  const totalTime = prepTimeMinutes + cookTimeMinutes;

  return (
    <Link
      to={`/recipe/${id}`}
      className="group bg-card border border-border rounded-2xl overflow-hidden flex flex-col transition-all duration-300 hover:-translate-y-2 hover:shadow-xl hover:shadow-black/10 hover:border-accent/50"
    >
      {/* Recipe Image */}
      <div className="relative h-56 overflow-hidden bg-background">

        <img
          src={image}
          alt={name}
          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-110"
        />

        {/* Image Overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent opacity-70" />

        {/* Difficulty Badge */}
        <span className="absolute top-4 left-4 px-3 py-1.5 rounded-full bg-white/90 backdrop-blur-md text-gray-800 text-xs font-bold shadow-sm">
          {difficulty}
        </span>

        {/* Rating Badge */}
        <span className="absolute top-4 right-4 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/90 backdrop-blur-md text-gray-900 text-sm font-bold shadow-sm">
          <svg
            className="w-4 h-4 fill-amber-400"
            viewBox="0 0 24 24"
          >
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
          </svg>
          {rating}
        </span>

        {/* Cuisine */}
        <span className="absolute bottom-4 left-4 text-white text-xs font-semibold tracking-wide uppercase">
          {cuisine}
        </span>

      </div>

      {/* Recipe Details */}
      <div className="p-5 flex flex-col flex-1">

        <h3 className="font-serif font-bold text-xl text-text leading-snug line-clamp-2 group-hover:text-accent transition-colors duration-300">
          {name}
        </h3>

        <p className="text-sm text-muted mt-2">
          Discover the flavours of this delicious recipe.
        </p>

        {/* Divider */}
        <div className="border-t border-border mt-5 pt-4" />

        {/* Footer Information */}
        <div className="mt-auto flex justify-between items-center gap-3 text-sm">

          <span className="flex items-center gap-2 text-muted">
            <svg
              className="w-4 h-4 stroke-current fill-none"
              strokeWidth="1.8"
              viewBox="0 0 24 24"
            >
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>

            <span className="font-medium">
              {totalTime} mins
            </span>
          </span>

          <span className="flex items-center gap-2 text-accent font-semibold group-hover:gap-3 transition-all duration-300">
            View Recipe
            <svg
              className="w-4 h-4 stroke-current fill-none transition-transform duration-300 group-hover:translate-x-1"
              strokeWidth="2"
              viewBox="0 0 24 24"
            >
              <path d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </span>

        </div>

      </div>
    </Link>
  );
}

export default RecipeCard;
