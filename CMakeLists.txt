cmake_minimum_required(VERSION 3.28)
project(sfml_web LANGUAGES C CXX)

include(cmake/SfmlWeb.cmake)
sfml_web_game(orbit
    SOURCES
        examples/orbit-breaker/main.cpp
        examples/orbit-breaker/game.cpp
)

# Local integrations can register targets without modifying this repository.
include("${CMAKE_CURRENT_SOURCE_DIR}/games.local.cmake" OPTIONAL)
get_property(games GLOBAL PROPERTY SFML_WEB_GAMES)
file(GENERATE OUTPUT "${CMAKE_BINARY_DIR}/games.txt" CONTENT "$<JOIN:${games},\n>")

# Built only when the standalone packaging test requests it.
sfml_web_game(asset-check
    SOURCES tests/fixtures/asset-check/main.cpp
    ASSETS tests/fixtures/asset-check/assets
)
set_target_properties(asset-check PROPERTIES EXCLUDE_FROM_ALL ON)
