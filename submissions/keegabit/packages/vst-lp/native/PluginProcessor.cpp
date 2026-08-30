#include "PluginProcessor.h"

#include "ParameterSchema.h"

GridlineLpProcessor::GridlineLpProcessor()
    : AudioProcessor(BusesProperties().withInput("Input", juce::AudioChannelSet::stereo(), true).withOutput("Output", juce::AudioChannelSet::stereo(), true)),
      parameters_(*this, nullptr, "GridlineLpState", createParameterLayout()) {}

juce::AudioProcessorValueTreeState::ParameterLayout GridlineLpProcessor::createParameterLayout() {
    juce::AudioProcessorValueTreeState::ParameterLayout layout;
    layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { "cutoff", 1 }, "Cutoff", juce::NormalisableRange<float> { 20.0f, 20000.0f, 1.0f, 0.25f }, 8000.0f, juce::AudioParameterFloatAttributes().withLabel("Hz")));
    layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { "resonance", 1 }, "Resonance", juce::NormalisableRange<float> { 0.1f, 20.0f, 0.001f, 0.4f }, 0.70710678f, juce::AudioParameterFloatAttributes().withLabel("Q")));
    return layout;
}

void GridlineLpProcessor::prepareToPlay(double sampleRate, int maximumExpectedSamplesPerBlock) {
    engine_.prepare(sampleRate, maximumExpectedSamplesPerBlock, getTotalNumOutputChannels());
}

void GridlineLpProcessor::releaseResources() { engine_.reset(); }

bool GridlineLpProcessor::isBusesLayoutSupported(const BusesLayout& layouts) const {
    const auto output = layouts.getMainOutputChannelSet();
    return (output == juce::AudioChannelSet::mono() || output == juce::AudioChannelSet::stereo()) && output == layouts.getMainInputChannelSet();
}

void GridlineLpProcessor::processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer&) {
    juce::ScopedNoDenormals noDenormals;
    engine_.setCutoff(parameters_.getRawParameterValue("cutoff")->load());
    engine_.setResonance(parameters_.getRawParameterValue("resonance")->load());
    engine_.process(buffer.getArrayOfWritePointers(), buffer.getNumChannels(), buffer.getNumSamples());
}

juce::AudioProcessorEditor* GridlineLpProcessor::createEditor() {
    return new juce::GenericAudioProcessorEditor(*this);
}

void GridlineLpProcessor::getStateInformation(juce::MemoryBlock& destinationData) {
    auto state = parameters_.copyState();
    state.setProperty("schemaVersion", gridline::lp::stateSchemaVersion, nullptr);
    if (const auto xml = state.createXml()) copyXmlToBinary(*xml, destinationData);
}

void GridlineLpProcessor::setStateInformation(const void* data, int sizeInBytes) {
    if (const auto xml = getXmlFromBinary(data, sizeInBytes)) {
        const auto state = juce::ValueTree::fromXml(*xml);
        if (state.isValid() && state.hasType(parameters_.state.getType())) parameters_.replaceState(state);
    }
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new GridlineLpProcessor(); }
