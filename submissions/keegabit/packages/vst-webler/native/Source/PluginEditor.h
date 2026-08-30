#pragma once

#include <JuceHeader.h>
#include "PluginProcessor.h"

#include <memory>
#include <vector>

class WeblerLookAndFeel final : public juce::LookAndFeel_V4 {
public:
    WeblerLookAndFeel();
    void drawRotarySlider(juce::Graphics&, int x, int y, int width, int height,
        float sliderPosition, float rotaryStartAngle, float rotaryEndAngle, juce::Slider&) override;
    void drawToggleButton(juce::Graphics&, juce::ToggleButton&, bool, bool) override;
};
class WeblerParameterControl final : public juce::Component {
public:
    WeblerParameterControl(
        juce::AudioProcessorValueTreeState& state,
        const webler::ParameterDefinition& definition);
    void resized() override;

private:
    juce::Label label_;
    std::unique_ptr<juce::Slider> slider_;
    std::unique_ptr<juce::ToggleButton> toggle_;
    std::unique_ptr<juce::ComboBox> choice_;
    std::unique_ptr<juce::AudioProcessorValueTreeState::SliderAttachment> sliderAttachment_;
    std::unique_ptr<juce::AudioProcessorValueTreeState::ButtonAttachment> buttonAttachment_;
    std::unique_ptr<juce::AudioProcessorValueTreeState::ComboBoxAttachment> comboAttachment_;
};

class WeblerSection final : public juce::Component {
public:
    WeblerSection(juce::String title, juce::Colour accent);
    void addControl(std::unique_ptr<WeblerParameterControl> control);
    void paint(juce::Graphics&) override;
    void resized() override;

private:
    juce::String title_;
    juce::Colour accent_;
    std::vector<std::unique_ptr<WeblerParameterControl>> controls_;
};

class WeblerAudioProcessorEditor final : public juce::AudioProcessorEditor {
public:
    explicit WeblerAudioProcessorEditor(WeblerAudioProcessor& processor);
    ~WeblerAudioProcessorEditor() override;
    void paint(juce::Graphics&) override;
    void resized() override;

private:
    WeblerAudioProcessor& processor_;
    WeblerLookAndFeel lookAndFeel_;
    juce::Label title_;
    juce::Label subtitle_;
    juce::ComboBox presets_;
    juce::TextButton panic_ { "PANIC" };
    std::vector<std::unique_ptr<WeblerSection>> sections_;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(WeblerAudioProcessorEditor)
};
