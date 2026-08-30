cmake_minimum_required(VERSION 3.22)

project(GridlineDelay VERSION 0.1.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(GridlineDelayCore INTERFACE)
target_include_directories(GridlineDelayCore INTERFACE ${CMAKE_CURRENT_SOURCE_DIR}/core)

enable_testing()
add_executable(GridlineDelayCoreTests tests/DelayEngineTests.cpp)
target_link_libraries(GridlineDelayCoreTests PRIVATE GridlineDelayCore)

if(MSVC)
    target_compile_options(GridlineDelayCoreTests PRIVATE /W4 /permissive-)
else()
    target_compile_options(GridlineDelayCoreTests PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_test(NAME GridlineDelayCoreTests COMMAND GridlineDelayCoreTests)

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

    juce_add_plugin(GridlineDelay
        COMPANY_NAME "Gridline Audio"
        BUNDLE_ID "audio.gridline.delay"
        PLUGIN_MANUFACTURER_CODE GrLn
        PLUGIN_CODE GlDy
        FORMATS VST3
        PRODUCT_NAME "Gridline Delay"
        DESCRIPTION "A compact tempo-aware stereo feedback delay"
        VST3_CATEGORIES Fx Delay
        IS_SYNTH FALSE
        NEEDS_MIDI_INPUT FALSE
        NEEDS_MIDI_OUTPUT FALSE
        IS_MIDI_EFFECT FALSE
        COPY_PLUGIN_AFTER_BUILD FALSE
    )
    juce_generate_juce_header(GridlineDelay)
    target_sources(GridlineDelay PRIVATE native/PluginProcessor.cpp native/PluginProcessor.h)
    target_include_directories(GridlineDelay PRIVATE core)
    target_compile_definitions(GridlineDelay PUBLIC JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0)
    target_link_libraries(GridlineDelay PRIVATE GridlineDelayCore juce::juce_audio_utils PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)
endif()
