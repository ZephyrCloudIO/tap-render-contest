cmake_minimum_required(VERSION 3.22)
project(WeblerPlugin VERSION 0.1.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

include(FetchContent)
FetchContent_Declare(
    JUCE
    GIT_REPOSITORY https://github.com/juce-framework/JUCE.git
    GIT_TAG 9.0.0
    GIT_SHALLOW TRUE
)
FetchContent_MakeAvailable(JUCE)
enable_testing()
add_subdirectory(.. ${CMAKE_CURRENT_BINARY_DIR}/webler-core)

juce_add_plugin(Webler
    COMPANY_NAME "Webler Audio"
    BUNDLE_ID "audio.webler.synth"
    PLUGIN_MANUFACTURER_CODE Wblr
    PLUGIN_CODE WbS1
    FORMATS VST3 Standalone
    PRODUCT_NAME "Webler"
    DESCRIPTION "Polyphonic subtractive synthesizer"
    VST3_CATEGORIES Instrument Synth
    IS_SYNTH TRUE
    NEEDS_MIDI_INPUT TRUE
    NEEDS_MIDI_OUTPUT FALSE
    IS_MIDI_EFFECT FALSE
    EDITOR_WANTS_KEYBOARD_FOCUS TRUE
    COPY_PLUGIN_AFTER_BUILD FALSE
)

juce_generate_juce_header(Webler)
target_sources(Webler PRIVATE
    Source/PluginEditor.cpp
    Source/PluginEditor.h
    Source/PluginProcessor.cpp
    Source/PluginProcessor.h
)
target_include_directories(Webler PRIVATE ../contract/cpp)
target_compile_definitions(Webler PUBLIC
    JUCE_WEB_BROWSER=0
    JUCE_USE_CURL=0
    JUCE_VST3_CAN_REPLACE_VST2=0
)
target_link_libraries(Webler
    PRIVATE WeblerCore juce::juce_audio_utils juce::juce_dsp
    PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_lto_flags juce::juce_recommended_warning_flags
)
if(MSVC)
    target_compile_options(Webler PRIVATE /W4 /permissive- /fp:precise)
endif()

add_executable(WeblerProcessorTests Tests/ProcessorTests.cpp)
target_include_directories(WeblerProcessorTests PRIVATE
    Source
    ../core/Source
    ../contract/cpp
    ${CMAKE_CURRENT_BINARY_DIR}/Webler_artefacts/JuceLibraryCode
)
target_link_libraries(WeblerProcessorTests PRIVATE Webler WeblerCore juce::juce_audio_plugin_client juce::juce_audio_utils juce::juce_dsp)
add_test(NAME WeblerProcessorTests COMMAND WeblerProcessorTests)
