#pragma once

#include <JuceHeader.h>
#include "SynthEngine.h"

#include <array>

class WeblerAudioProcessor final : public juce::AudioProcessor {
public:
    WeblerAudioProcessor();
    ~WeblerAudioProcessor() override = default;

    void prepareToPlay(double sampleRate, int samplesPerBlock) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported(const BusesLayout& layouts) const override;
    void processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midi) override;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return JucePlugin_Name; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    bool isMidiEffect() const override { return false; }
    double getTailLengthSeconds() const override;

    int getNumPrograms() override { return 6; }
    int getCurrentProgram() override { return currentProgram_; }
    void setCurrentProgram(int index) override;
    const juce::String getProgramName(int index) override;
    void changeProgramName(int, const juce::String&) override {}

    void getStateInformation(juce::MemoryBlock& destination) override;
    void setStateInformation(const void* data, int size) override;

    static juce::AudioProcessorValueTreeState::ParameterLayout createParameterLayout();
    void applyPreset(int index);

    juce::AudioProcessorValueTreeState parameters;

private:
    static constexpr int maximumEventsPerBlock = 1024;
    struct NoteIdsForPitch {
        std::array<std::uint64_t, 16> values {};
        int count = 0;
    };

    webler::TransportState transportState() const;
    std::uint64_t nextNoteId(int channel, int pitch);
    std::uint64_t removeNoteId(int channel, int pitch);

    webler::SynthEngine engine_;
    std::array<webler::NoteEvent, maximumEventsPerBlock> noteEvents_ {};
    std::array<webler::ParameterEvent, webler::kParameterCount> parameterEvents_ {};
    std::array<float, webler::kParameterCount> lastParameterValues_ {};
    std::array<std::array<NoteIdsForPitch, 128>, 16> noteIds_ {};
    std::uint64_t noteCounter_ = 0;
    int currentProgram_ = 0;
    juce::var unknownParameters_ { new juce::DynamicObject() };

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(WeblerAudioProcessor)
};
