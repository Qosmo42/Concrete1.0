include_guard(GLOBAL)
if(NOT EMSCRIPTEN)
    message(FATAL_ERROR "Configure with emcmake cmake to build for WebAssembly.")
endif()

include(FetchContent)
find_program(PATCH_EXECUTABLE patch REQUIRED)
set(BUILD_SHARED_LIBS OFF)
set(SFML_BUILD_AUDIO OFF)
set(SFML_BUILD_NETWORK OFF)
# SFML 3.1 with the community Emscripten / OpenGL ES backend.
FetchContent_Declare(SFML
    URL https://codeload.github.com/Zombieschannel/SFML/tar.gz/e6411bb48741e93045a2b1c3adc8e6783fcd6f70
    URL_HASH SHA256=2e484d857c7c5083e77c1c9c1e315c4a260287711f2ff3397a20e086cf97cd47
    PATCH_COMMAND "${PATCH_EXECUTABLE}" -p1 -i "${CMAKE_CURRENT_LIST_DIR}/sfml-web.patch"
    EXCLUDE_FROM_ALL
)
FetchContent_MakeAvailable(SFML)

function(sfml_web_assets target directory)
    get_filename_component(assets "${directory}" ABSOLUTE)
    if(NOT IS_DIRECTORY "${assets}")
        message(FATAL_ERROR "Game asset directory does not exist: ${assets}")
    endif()
    file(GLOB_RECURSE files CONFIGURE_DEPENDS "${assets}/*")
    # Also repackage on a removal or rename, when no remaining file is newer.
    set(asset_list "${CMAKE_CURRENT_BINARY_DIR}/${target}-assets.txt")
    file(GENERATE OUTPUT "${asset_list}" CONTENT "${files}\n")
    set_property(TARGET ${target} APPEND PROPERTY LINK_DEPENDS "${asset_list}" ${files})
    target_link_options(${target} PRIVATE "--preload-file" "${assets}@/assets")
endfunction()

function(sfml_web_outputs target)
    # Link inside the build tree. Emscripten embeds the link output path in
    # its asset loader, so linking directly into public would expose local paths.
    set(output "${CMAKE_CURRENT_BINARY_DIR}/games")
    set(public "${CMAKE_CURRENT_SOURCE_DIR}/public/games")
    set_target_properties(${target} PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${output}")
    set(artifacts "${target}.js" ${ARGN})
    list(TRANSFORM ARGN PREPEND "${output}/" OUTPUT_VARIABLE generated)
    list(TRANSFORM artifacts PREPEND "${public}/" OUTPUT_VARIABLE published)
    add_custom_command(TARGET ${target} POST_BUILD
        WORKING_DIRECTORY "${output}"
        COMMAND "${CMAKE_COMMAND}" -E make_directory "${public}"
        COMMAND "${CMAKE_COMMAND}" -E copy_if_different ${artifacts} "${public}"
        BYPRODUCTS ${generated} ${published}
        VERBATIM)

    # Each deployable page receives only the selected game and its runtime files.
    set(stage "${CMAKE_BINARY_DIR}/bundles/${target}")
    add_custom_target(${target}-bundle
        DEPENDS ${target}
        WORKING_DIRECTORY "${output}"
        COMMAND "${CMAKE_COMMAND}" -E rm -rf "${stage}"
        COMMAND "${CMAKE_COMMAND}" -E make_directory "${stage}/games"
        COMMAND "${CMAKE_COMMAND}" -E copy ${artifacts} "${stage}/games"
        COMMAND "${CMAKE_COMMAND}" -E copy "${CMAKE_SOURCE_DIR}/LICENSE" "${stage}/sfml-web-player-license.txt"
        COMMAND "${CMAKE_COMMAND}" -E copy "${CMAKE_SOURCE_DIR}/public/third-party-notices.txt" "${stage}"
        VERBATIM)
endfunction()

function(sfml_web_game target)
    cmake_parse_arguments(GAME "" "ASSETS" "SOURCES" ${ARGN})
    if(NOT GAME_SOURCES OR GAME_UNPARSED_ARGUMENTS OR GAME_KEYWORDS_MISSING_VALUES)
        message(FATAL_ERROR "Usage: sfml_web_game(name SOURCES main.cpp ... [ASSETS directory])")
    endif()
    set_property(GLOBAL APPEND PROPERTY SFML_WEB_GAMES "${target}")
    add_executable(${target} ${GAME_SOURCES})
    target_compile_features(${target} PRIVATE cxx_std_20)
    target_link_libraries(${target} PRIVATE SFML::Graphics)
    set(clock "${CMAKE_CURRENT_FUNCTION_LIST_DIR}/game-clock.js")
    set_property(TARGET ${target} APPEND PROPERTY LINK_DEPENDS "${clock}")
    target_link_options(${target} PRIVATE
        "--js-library" "${clock}"
        -sMODULARIZE -sEXPORT_NAME=createSfmlGame -sENVIRONMENT=web
        -sINVOKE_RUN=0 -sEXPORTED_FUNCTIONS=_main -sEXPORTED_RUNTIME_METHODS=ccall
        -sASYNCIFY -sALLOW_MEMORY_GROWTH -sSTACK_SIZE=4mb -sEXIT_RUNTIME
        -sUSE_SDL=0 -sFULL_ES2 -sGL_EXPLICIT_UNIFORM_LOCATION -sGL_EXPLICIT_UNIFORM_BINDING
    )
    set(extra_files "${target}.wasm")
    if(GAME_ASSETS)
        sfml_web_assets(${target} "${GAME_ASSETS}")
        list(APPEND extra_files "${target}.data")
    endif()
    sfml_web_outputs(${target} ${extra_files})
endfunction()
