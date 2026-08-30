cmake_minimum_required(VERSION 3.22)

project(Siren VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(SirenCore INTERFACE)
target_include_directories(SirenCore INTERFACE ${CMAKE_CURRENT_SOURCE_DIR}/core)

enable_testing()

add_executable(SirenCoreTests tests/ParameterSchemaTests.cpp)
target_link_libraries(SirenCoreTests PRIVATE SirenCore)

if(MSVC)
    target_compile_options(SirenCoreTests PRIVATE /W4 /permissive-)
else()
    target_compile_options(SirenCoreTests PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_test(NAME SirenCoreTests COMMAND SirenCoreTests)

add_executable(SirenEngineTests tests/SirenEngineTests.cpp)
target_link_libraries(SirenEngineTests PRIVATE SirenCore)

if(MSVC)
    target_compile_options(SirenEngineTests PRIVATE /W4 /permissive-)
else()
    target_compile_options(SirenEngineTests PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_test(NAME SirenEngineTests COMMAND SirenEngineTests)
