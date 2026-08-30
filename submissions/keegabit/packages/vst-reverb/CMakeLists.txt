cmake_minimum_required(VERSION 3.22)
project(GridlineReverb VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

option(GRIDLINE_REVERB_BUILD_PLUGIN "Build the JUCE VST3 and standalone targets" OFF)

add_library(GridlineReverbCore INTERFACE)
target_include_directories(GridlineReverbCore INTERFACE ${CMAKE_CURRENT_SOURCE_DIR}/core)

enable_testing()
add_executable(GridlineReverbTests tests/ReverbTests.cpp)
target_link_libraries(GridlineReverbTests PRIVATE GridlineReverbCore)
if(MSVC)
    target_compile_options(GridlineReverbTests PRIVATE /W4 /permissive-)
else()
    target_compile_options(GridlineReverbTests PRIVATE -Wall -Wextra -Wpedantic)
endif()
add_test(NAME GridlineReverbTests COMMAND GridlineReverbTests)

if(GRIDLINE_REVERB_BUILD_PLUGIN)
    include(FetchContent)
    FetchContent_Declare(
        JUCE
        GIT_REPOSITORY https://github.com/juce-framework/JUCE.git
        GIT_TAG 9.0.0
        GIT_SHALLOW TRUE
    )
    FetchContent_MakeAvailable(JUCE)

    juce_add_plugin(GridlineReverb
        COMPANY_NAME "Gridline Audio"
        BUNDLE_ID "audio.gridline.reverb"
        PLUGIN_MANUFACTURER_CODE GrLn
        PLUGIN_CODE GlRv
        FORMATS VST3 Standalone
        PRODUCT_NAME "Gridline Reverb"
        DESCRIPTION "A spatial Mid/Side algorithmic reverb"
        VST3_CATEGORIES Fx Reverb
        IS_SYNTH FALSE
        NEEDS_MIDI_INPUT FALSE
        NEEDS_MIDI_OUTPUT FALSE
        IS_MIDI_EFFECT FALSE
        EDITOR_WANTS_KEYBOARD_FOCUS FALSE
        COPY_PLUGIN_AFTER_BUILD FALSE
    )
    juce_generate_juce_header(GridlineReverb)
    target_sources(GridlineReverb PRIVATE native/PluginProcessor.cpp native/PluginProcessor.h)
    target_link_libraries(GridlineReverb PRIVATE GridlineReverbCore juce::juce_audio_utils PUBLIC
        juce::juce_recommended_config_flags juce::juce_recommended_lto_flags juce::juce_recommended_warning_flags)
    target_compile_definitions(GridlineReverb PUBLIC JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0)
endif()
