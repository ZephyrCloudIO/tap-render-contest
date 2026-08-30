#pragma once

#include <JuceHeader.h>

#include "FractureEngine.h"
#include "ParameterSchema.h"

class GridlineFractureProcessor final : public juce::AudioProcessor {
public:
    GridlineFractureProcessor();
    void prepareToPlay(double sampleRate, int maximumExpectedSamplesPerBlock) override;
    void releaseResources() override;
    bool isBusesLayoutSupported(const BusesLayout& layouts) const override;
    void processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer&) override;
    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return JucePlugin_Name; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    bool isMidiEffect() const override { return false; }
    double getTailLengthSeconds() const override { return 3.0; }
    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram(int) override {}
    const juce::String getProgramName(int) override { return {}; }
    void changeProgramName(int, const juce::String&) override {}
    void getStateInformation(juce::MemoryBlock& destinationData) override;
    void setStateInformation(const void* data, int sizeInBytes) override;

private:
    static juce::AudioProcessorValueTreeState::ParameterLayout createParameterLayout();
    void cacheParameterPointers();

    gridline::fracture::FractureEngine engine_;
    juce::AudioProcessorValueTreeState parameters_;
    std::array<std::string, gridline::fracture::parameterCount> parameterIds_ {};
    std::array<std::atomic<float>*, gridline::fracture::parameterCount> parameterPointers_ {};

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(GridlineFractureProcessor)
};
