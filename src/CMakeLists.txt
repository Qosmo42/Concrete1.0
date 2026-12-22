cmake_minimum_required(VERSION 3.16)
project(wayland-switcher-gui LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_AUTOMOC ON)
set(CMAKE_AUTORCC ON)

find_package(Qt6 REQUIRED COMPONENTS Quick Gui Qml)

add_executable(wayland-switcher-gui main.cpp resources.qrc)
target_link_libraries(wayland-switcher-gui PRIVATE Qt6::Quick Qt6::Gui Qt6::Qml)
