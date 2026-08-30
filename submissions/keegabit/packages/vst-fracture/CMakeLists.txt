cmake_minimum_required(VERSION 3.22)
project(GridlineFracture VERSION 0.1.0 LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(GridlineFractureCore INTERFACE)
target_include_directories(GridlineFractureCore INTERFACE ${CMAKE_CURRENT_SOURCE_DIR}/core)
enable_testing()
add_executable(GridlineFractureCoreTests tests/FractureEngineTests.cpp)
target_link_libraries(GridlineFractureCoreTests PRIVATE GridlineFractureCore)
if(MSVC)
  target_compile_options(GridlineFractureCoreTests PRIVATE /W4 /permissive-)
else()
  target_compile_options(GridlineFractureCoreTests PRIVATE -Wall -Wextra -Wpedantic)
endif()
add_test(NAME GridlineFractureCoreTests COMMAND GridlineFractureCoreTests)

option(GRIDLINE_BUILD_VST3 "Build the JUCE VST3 adapter" OFF)
if(GRIDLINE_BUILD_VST3)
  include(FetchContent)
  FetchContent_Declare(JUCE GIT_REPOSITORY https://github.com/juce-framework/JUCE.git GIT_TAG 9.0.0 GIT_SHALLOW TRUE)
  FetchContent_MakeAvailable(JUCE)
  juce_add_plugin(GridlineFracture
    COMPANY_NAME "Gridline Audio"
    BUNDLE_ID "audio.gridline.fracture"
    PLUGIN_MANUFACTURER_CODE Grid
    PLUGIN_CODE GFrx
    FORMATS VST3
    PRODUCT_NAME "Gridline Fracture"
    DESCRIPTION "Multiband and serial distortion laboratory"
    VST3_CATEGORIES Fx Distortion
    IS_SYNTH FALSE NEEDS_MIDI_INPUT FALSE NEEDS_MIDI_OUTPUT FALSE IS_MIDI_EFFECT FALSE COPY_PLUGIN_AFTER_BUILD FALSE)
  juce_generate_juce_header(GridlineFracture)
  target_sources(GridlineFracture PRIVATE native/PluginProcessor.cpp native/PluginProcessor.h)
  target_include_directories(GridlineFracture PRIVATE core)
  target_compile_definitions(GridlineFracture PUBLIC JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0)
  target_link_libraries(GridlineFracture PRIVATE GridlineFractureCore juce::juce_audio_utils PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)
endif()
