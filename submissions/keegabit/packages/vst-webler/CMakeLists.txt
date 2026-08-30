cmake_minimum_required(VERSION 3.22)

project(WeblerCore VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(WeblerCore STATIC
    core/Source/SynthEngine.cpp
    core/Source/SynthEngine.h
)
target_include_directories(WeblerCore PUBLIC
    core/Source
    contract/cpp
)
target_compile_definitions(WeblerCore PUBLIC WEBLER_VERSION="${PROJECT_VERSION}")

if(MSVC)
    target_compile_options(WeblerCore PRIVATE /W4 /permissive- /fp:precise)
else()
    target_compile_options(WeblerCore PRIVATE -Wall -Wextra -Wpedantic)
endif()

enable_testing()
add_executable(WeblerCoreTests tests/CoreTests.cpp)
target_link_libraries(WeblerCoreTests PRIVATE WeblerCore)
add_test(NAME WeblerCoreTests COMMAND WeblerCoreTests)

add_executable(WeblerRender tests/RenderFixture.cpp)
target_link_libraries(WeblerRender PRIVATE WeblerCore)

add_executable(WeblerPerformance tests/PerformanceFixture.cpp)
target_link_libraries(WeblerPerformance PRIVATE WeblerCore)
