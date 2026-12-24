// Emscripten uses this monotonic clock for std::chrono::steady_clock and sf::Clock.
// The host subtracts time spent paused without changing the browser's wall clock.
addToLibrary({
  emscripten_get_now: () => Module['gameTime'](),
})
