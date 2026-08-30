#include "PluginProcessor.h"

#include "ParameterSchema.h"

GridlineBusCompressorProcessor::GridlineBusCompressorProcessor()
    : AudioProcessor(
          BusesProperties()
              .withInput("Input", juce::AudioChannelSet::stereo(), true)
              .withInput("Sidechain", juce::AudioChannelSet::stereo(), false)
              .withOutput("Output", juce::AudioChannelSet::stereo(), true)),
      parameters_(*this, nullptr, "GridlineBusCompressorState", createParameterLayout()) {}

juce::AudioProcessorValueTreeState::ParameterLayout GridlineBusCompressorProcessor::createParameterLayout() {
    juce::AudioProcessorValueTreeState::ParameterLayout layout;
    layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { "threshold", 1 }, "Threshold", juce::NormalisableRange<float> { -60.0f, 0.0f, 0.1f }, -18.0f, juce::AudioParameterFloatAttributes().withLabel("dB")));
    layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { "ratio", 1 }, "Ratio", juce::NormalisableRange<float> { 0.4f, 30.0f, 0.1f, 0.4f }, 4.0f, juce::AudioParameterFloatAttributes().withLabel(":1")));
    layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { "makeup", 1 }, "Gain", juce::NormalisableRange<float> { -30.0f, 30.0f, 0.1f }, 0.0f, juce::AudioParameterFloatAttributes().withLabel("dB")));
    layout.add(std::make_unique<juce::AudioParameterChoice>(juce::ParameterID { "sidechain", 1 }, "Sidechain Input", juce::StringArray { "Internal", "External" }, 0));
    layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { "attack", 1 }, "Attack", juce::NormalisableRange<float> { 0.0f, 400.0f, 0.1f, 0.45f }, 10.0f, juce::AudioParameterFloatAttributes().withLabel("ms")));
    layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { "release", 1 }, "Release", juce::NormalisableRange<float> { 1.0f, 4000.0f, 1.0f, 0.35f }, 250.0f, juce::AudioParameterFloatAttributes().withLabel("ms")));
    layout.add(std::make_unique<juce::AudioParameterChoice>(
        juce::ParameterID { "type", 1 },
        "Knee Type",
        juce::StringArray { "Hard", "Medium", "Vintage", "Soft", "Hard / TCR", "Medium / TCR", "Vintage / TCR", "Soft / TCR" },
        1));
    layout.add(std::make_unique<juce::AudioParameterBool>(juce::ParameterID { "report_latency", 1 }, "Report Latency", true));
    return layout;
}

void GridlineBusCompressorProcessor::prepareToPlay(double sampleRate, int maximumExpectedSamplesPerBlock) {
    engine_.prepare(sampleRate, maximumExpectedSamplesPerBlock, getMainBusNumOutputChannels());
    setLatencySamples(0);
}

void GridlineBusCompressorProcessor::releaseResources() { engine_.reset(); }

bool GridlineBusCompressorProcessor::isBusesLayoutSupported(const BusesLayout& layouts) const {
    const auto mainInput = layouts.getChannelSet(true, 0);
    const auto output = layouts.getMainOutputChannelSet();
    if ((output != juce::AudioChannelSet::mono() && output != juce::AudioChannelSet::stereo()) || mainInput != output)
        return false;
    const auto sidechain = layouts.getChannelSet(true, 1);
    return sidechain.isDisabled() || sidechain == juce::AudioChannelSet::mono() || sidechain == juce::AudioChannelSet::stereo();
}

void GridlineBusCompressorProcessor::processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer&) {
    juce::ScopedNoDenormals noDenormals;
    engine_.setThreshold(parameters_.getRawParameterValue("threshold")->load());
    engine_.setRatio(parameters_.getRawParameterValue("ratio")->load());
    engine_.setMakeup(parameters_.getRawParameterValue("makeup")->load());
    engine_.setSidechain(parameters_.getRawParameterValue("sidechain")->load());
    engine_.setAttack(parameters_.getRawParameterValue("attack")->load());
    engine_.setRelease(parameters_.getRawParameterValue("release")->load());
    engine_.setType(parameters_.getRawParameterValue("type")->load());
    engine_.setReportLatency(parameters_.getRawParameterValue("report_latency")->load());

    auto main = getBusBuffer(buffer, true, 0);
    if (getBusCount(true) > 1 && !getChannelLayoutOfBus(true, 1).isDisabled()) {
        auto sidechain = getBusBuffer(buffer, true, 1);
        engine_.process(main.getArrayOfWritePointers(), main.getNumChannels(), sidechain.getArrayOfWritePointers(), sidechain.getNumChannels(), main.getNumSamples());
    } else {
        engine_.process(main.getArrayOfWritePointers(), main.getNumChannels(), main.getNumSamples());
    }
}

juce::AudioProcessorEditor* GridlineBusCompressorProcessor::createEditor() {
    return new juce::GenericAudioProcessorEditor(*this);
}

void GridlineBusCompressorProcessor::getStateInformation(juce::MemoryBlock& destinationData) {
    auto state = parameters_.copyState();
    state.setProperty("schemaVersion", gridline::compressor::stateSchemaVersion, nullptr);
    if (const auto xml = state.createXml()) copyXmlToBinary(*xml, destinationData);
}

void GridlineBusCompressorProcessor::setStateInformation(const void* data, int sizeInBytes) {
    if (const auto xml = getXmlFromBinary(data, sizeInBytes)) {
        const auto state = juce::ValueTree::fromXml(*xml);
        if (!state.isValid() || !state.hasType(parameters_.state.getType())) return;
        const auto version = static_cast<int>(state.getProperty("schemaVersion", 1));
        parameters_.replaceState(state);
        if (version < 2) {
            for (const auto id : { "attack", "release" }) {
                if (auto* parameter = parameters_.getParameter(id)) {
                    const auto milliseconds = parameter->convertFrom0to1(parameter->getValue()) * 1000.0f;
                    parameter->setValueNotifyingHost(parameter->convertTo0to1(milliseconds));
                }
            }
        }
    }
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() {
    return new GridlineBusCompressorProcessor();
}
