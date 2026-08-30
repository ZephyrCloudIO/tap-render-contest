cmake_minimum_required(VERSION 3.22)

project(MonoliteCore VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(MonoliteCore STATIC
    core/Source/MonoliteEngine.cpp
    core/Source/MonoliteEngine.h
)
target_include_directories(MonoliteCore PUBLIC core/Source)

if(MSVC)
    target_compile_options(MonoliteCore PRIVATE /W4 /permissive- /fp:precise)
else()
    target_compile_options(MonoliteCore PRIVATE -Wall -Wextra -Wpedantic)
endif()

enable_testing()
add_executable(MonoliteCoreTests tests/CoreTests.cpp)
target_link_libraries(MonoliteCoreTests PRIVATE MonoliteCore)
add_test(NAME MonoliteCoreTests COMMAND MonoliteCoreTests)

add_executable(MonoliteRender tests/RenderFixture.cpp)
target_link_libraries(MonoliteRender PRIVATE MonoliteCore)

add_executable(MonoliteBenchmark tests/Benchmark.cpp)
target_link_libraries(MonoliteBenchmark PRIVATE MonoliteCore)
