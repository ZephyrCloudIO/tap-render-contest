cmake_minimum_required(VERSION 3.22)

project(GridlineBusCompressor VERSION 0.2.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(GridlineBusCompressorCore INTERFACE)
target_include_directories(GridlineBusCompressorCore INTERFACE ${CMAKE_CURRENT_SOURCE_DIR}/core)

enable_testing()
add_executable(GridlineBusCompressorCoreTests tests/BusCompressorEngineTests.cpp)
target_link_libraries(GridlineBusCompressorCoreTests PRIVATE GridlineBusCompressorCore)

if(MSVC)
    target_compile_options(GridlineBusCompressorCoreTests PRIVATE /W4 /permissive-)
else()
    target_compile_options(GridlineBusCompressorCoreTests PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_test(NAME GridlineBusCompressorCoreTests COMMAND GridlineBusCompressorCoreTests)

option(GRIDLINE_BUILD_VST3 "Build the JUCE VST3 adapter" OFF)
if(GRIDLINE_BUILD_VST3)
    include(FetchContent)
    FetchContent_Declare(
        JUCE
        GIT_REPOSITORY https://github.com/juce-framework/JUCE.git
        GIT_TAG 9.0.0
        GIT_SHALLOW TRUE
    )
    FetchContent_MakeAvailable(JUCE)

    juce_add_plugin(GridlineBusCompressor
        COMPANY_NAME "Gridline Audio"
        BUNDLE_ID "audio.gridline.bus-compressor"
        PLUGIN_MANUFACTURER_CODE GrLn
        PLUGIN_CODE GlBc
        FORMATS VST3
        PRODUCT_NAME "Gridline Bus Compressor"
        DESCRIPTION "Variable-knee compressor with TCR, sidechain, and peak limiting"
        VST3_CATEGORIES Fx Dynamics
        IS_SYNTH FALSE
        NEEDS_MIDI_INPUT FALSE
        NEEDS_MIDI_OUTPUT FALSE
        IS_MIDI_EFFECT FALSE
        COPY_PLUGIN_AFTER_BUILD FALSE
    )
    juce_generate_juce_header(GridlineBusCompressor)
    target_sources(GridlineBusCompressor PRIVATE native/PluginProcessor.cpp native/PluginProcessor.h)
    target_include_directories(GridlineBusCompressor PRIVATE core)
    target_compile_definitions(GridlineBusCompressor PUBLIC JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0)
    target_link_libraries(GridlineBusCompressor PRIVATE GridlineBusCompressorCore juce::juce_audio_utils PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)
endif()
