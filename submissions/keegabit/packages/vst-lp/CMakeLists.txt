cmake_minimum_required(VERSION 3.22)

project(GridlineLp VERSION 0.1.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(GridlineLpCore INTERFACE)
target_include_directories(GridlineLpCore INTERFACE ${CMAKE_CURRENT_SOURCE_DIR}/core)

enable_testing()
add_executable(GridlineLpCoreTests tests/LpEngineTests.cpp)
target_link_libraries(GridlineLpCoreTests PRIVATE GridlineLpCore)

if(MSVC)
    target_compile_options(GridlineLpCoreTests PRIVATE /W4 /permissive-)
else()
    target_compile_options(GridlineLpCoreTests PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_test(NAME GridlineLpCoreTests COMMAND GridlineLpCoreTests)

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

    juce_add_plugin(GridlineLp
        COMPANY_NAME "Gridline Audio"
        BUNDLE_ID "audio.gridline.lp"
        PLUGIN_MANUFACTURER_CODE GrLn
        PLUGIN_CODE GlLp
        FORMATS VST3
        PRODUCT_NAME "Gridline LP"
        DESCRIPTION "A compact resonant low-pass filter"
        VST3_CATEGORIES Fx Filter
        IS_SYNTH FALSE
        NEEDS_MIDI_INPUT FALSE
        NEEDS_MIDI_OUTPUT FALSE
        IS_MIDI_EFFECT FALSE
        COPY_PLUGIN_AFTER_BUILD FALSE
    )
    juce_generate_juce_header(GridlineLp)
    target_sources(GridlineLp PRIVATE native/PluginProcessor.cpp native/PluginProcessor.h)
    target_include_directories(GridlineLp PRIVATE core)
    target_compile_definitions(GridlineLp PUBLIC JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0)
    target_link_libraries(GridlineLp PRIVATE GridlineLpCore juce::juce_audio_utils PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)
endif()
