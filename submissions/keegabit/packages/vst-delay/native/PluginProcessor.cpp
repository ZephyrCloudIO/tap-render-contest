#include "PluginProcessor.h"

#include "ParameterSchema.h"

GridlineDelayProcessor::GridlineDelayProcessor()
    : AudioProcessor(BusesProperties().withInput("Input", juce::AudioChannelSet::stereo(), true).withOutput("Output", juce::AudioChannelSet::stereo(), true)),
      parameters_(*this, nullptr, "GridlineDelayState", createParameterLayout()) {}

juce::AudioProcessorValueTreeState::ParameterLayout GridlineDelayProcessor::createParameterLayout() {
    juce::AudioProcessorValueTreeState::ParameterLayout layout;
    layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { "input_pan", 1 }, "Input Pan", -1.0f, 1.0f, 0.0f));
    layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { "input_vol", 1 }, "Input Volume", 0.0f, 1.0f, 1.0f));
    layout.add(std::make_unique<juce::AudioParameterChoice>(juce::ParameterID { "feedback_mode", 1 }, "Feedback Mode", juce::StringArray { "Normal", "Inverted", "Ping Pong" }, 0));
    layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { "feedback_vol", 1 }, "Feedback Volume", 0.0f, 1.0f, 0.35f));
    layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { "feedback_cut", 1 }, "Feedback Cutoff", juce::NormalisableRange<float> { 20.0f, 20000.0f, 1.0f, 0.25f }, 6500.0f, juce::AudioParameterFloatAttributes().withLabel("Hz")));
    layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { "time", 1 }, "Time", juce::NormalisableRange<float> { 1.0f / 48.0f, 16.0f, 1.0f / 48.0f }, 4.0f, juce::AudioParameterFloatAttributes().withLabel("steps")));
    layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { "offset", 1 }, "Stereo Offset", juce::NormalisableRange<float> { -500.0f, 500.0f, 1.0f }, 0.0f, juce::AudioParameterFloatAttributes().withLabel("ms")));
    layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { "dry_vol", 1 }, "Dry Volume", 0.0f, 1.0f, 1.0f));
    return layout;
}

void GridlineDelayProcessor::prepareToPlay(double sampleRate, int maximumExpectedSamplesPerBlock) {
    engine_.prepare(sampleRate, maximumExpectedSamplesPerBlock, getTotalNumOutputChannels());
}

void GridlineDelayProcessor::releaseResources() { engine_.reset(); }

bool GridlineDelayProcessor::isBusesLayoutSupported(const BusesLayout& layouts) const {
    return layouts.getMainInputChannelSet() == juce::AudioChannelSet::stereo() && layouts.getMainOutputChannelSet() == juce::AudioChannelSet::stereo();
}

void GridlineDelayProcessor::processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer&) {
    juce::ScopedNoDenormals noDenormals;
    if (const auto position = getPlayHead() != nullptr ? getPlayHead()->getPosition() : juce::Optional<juce::AudioPlayHead::PositionInfo> {}) {
        if (const auto bpm = position->getBpm()) engine_.setTempo(*bpm);
    }
    engine_.setInputPan(parameters_.getRawParameterValue("input_pan")->load());
    engine_.setInputVolume(parameters_.getRawParameterValue("input_vol")->load());
    engine_.setFeedbackMode(static_cast<gridline::delay::FeedbackMode>(juce::jlimit(0, 2, static_cast<int>(std::lround(parameters_.getRawParameterValue("feedback_mode")->load())))));
    engine_.setFeedbackVolume(parameters_.getRawParameterValue("feedback_vol")->load());
    engine_.setFeedbackCutoff(parameters_.getRawParameterValue("feedback_cut")->load());
    engine_.setTimeSteps(parameters_.getRawParameterValue("time")->load());
    engine_.setOffsetMs(parameters_.getRawParameterValue("offset")->load());
    engine_.setDryVolume(parameters_.getRawParameterValue("dry_vol")->load());
    engine_.process(buffer.getArrayOfWritePointers(), buffer.getNumChannels(), buffer.getNumSamples());
}

juce::AudioProcessorEditor* GridlineDelayProcessor::createEditor() {
    return new juce::GenericAudioProcessorEditor(*this);
}

void GridlineDelayProcessor::getStateInformation(juce::MemoryBlock& destinationData) {
    auto state = parameters_.copyState();
    state.setProperty("schemaVersion", gridline::delay::stateSchemaVersion, nullptr);
    if (const auto xml = state.createXml()) copyXmlToBinary(*xml, destinationData);
}

void GridlineDelayProcessor::setStateInformation(const void* data, int sizeInBytes) {
    if (const auto xml = getXmlFromBinary(data, sizeInBytes)) {
        const auto state = juce::ValueTree::fromXml(*xml);
        if (state.isValid() && state.hasType(parameters_.state.getType())) parameters_.replaceState(state);
    }
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new GridlineDelayProcessor(); }
