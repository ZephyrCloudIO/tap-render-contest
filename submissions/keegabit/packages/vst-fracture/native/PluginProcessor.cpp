#include "PluginProcessor.h"

namespace {
using Layout = juce::AudioProcessorValueTreeState::ParameterLayout;

void addDefinition(Layout& layout, const gridline::fracture::ParameterDefinition& parameter) {
    const auto id = juce::ParameterID { juce::String(parameter.id.data()), 1 };
    const auto name = juce::String(parameter.name.data());
    if (parameter.discrete) {
        layout.add(std::make_unique<juce::AudioParameterInt>(id, name,
            static_cast<int>(parameter.minimum), static_cast<int>(parameter.maximum), static_cast<int>(parameter.defaultValue)));
        return;
    }
    auto range = juce::NormalisableRange<float> { parameter.minimum, parameter.maximum, parameter.step };
    if (parameter.curve == gridline::fracture::ParameterCurve::logarithmic) {
        range.setSkewForCentre(std::sqrt(parameter.minimum * parameter.maximum));
    }
    layout.add(std::make_unique<juce::AudioParameterFloat>(id, name, range, parameter.defaultValue,
        juce::AudioParameterFloatAttributes().withLabel(juce::String(parameter.unit.data()))));
}
}

GridlineFractureProcessor::GridlineFractureProcessor()
    : AudioProcessor(BusesProperties().withInput("Input", juce::AudioChannelSet::stereo(), true)
                                      .withOutput("Output", juce::AudioChannelSet::stereo(), true)),
      parameters_(*this, nullptr, "GridlineFractureState", createParameterLayout()) {
    cacheParameterPointers();
}

juce::AudioProcessorValueTreeState::ParameterLayout GridlineFractureProcessor::createParameterLayout() {
    Layout layout;
    for (const auto& parameter : gridline::fracture::globalParameters) addDefinition(layout, parameter);
    for (int crossover = 1; crossover <= 7; ++crossover) {
        const auto id = gridline::fracture::crossoverParameterId(crossover);
        auto range = juce::NormalisableRange<float> { 60.0f, 20000.0f, 1.0f };
        range.setSkewForCentre(1100.0f);
        layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { id, 1 },
            "Crossover " + juce::String(crossover), range,
            gridline::fracture::crossoverDefaults[static_cast<std::size_t>(crossover - 1)],
            juce::AudioParameterFloatAttributes().withLabel("Hz")));
    }
    for (int band = 1; band <= 8; ++band) {
        const auto prefix = "Band " + juce::String(band) + " ";
        layout.add(std::make_unique<juce::AudioParameterInt>(juce::ParameterID { gridline::fracture::bandParameterId(band, "algorithm"), 1 }, prefix + "Algorithm", 0, 37, static_cast<int>(gridline::fracture::algorithmDefaults[static_cast<std::size_t>(band - 1)])));
        for (const auto suffix : { "control_a", "control_b", "control_c" }) {
            layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { gridline::fracture::bandParameterId(band, suffix), 1 }, prefix + juce::String(suffix), juce::NormalisableRange<float> { 0, 100, .1f }, suffix == std::string_view("control_a") ? 42.0f : 50.0f));
        }
        layout.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID { gridline::fracture::bandParameterId(band, "gain"), 1 }, prefix + "Gain", juce::NormalisableRange<float> { -80, 12, .1f }, 0.0f, juce::AudioParameterFloatAttributes().withLabel("dB")));
        layout.add(std::make_unique<juce::AudioParameterBool>(juce::ParameterID { gridline::fracture::bandParameterId(band, "mute"), 1 }, prefix + "Mute", false));
        layout.add(std::make_unique<juce::AudioParameterBool>(juce::ParameterID { gridline::fracture::bandParameterId(band, "solo"), 1 }, prefix + "Solo", false));
    }
    return layout;
}

void GridlineFractureProcessor::cacheParameterPointers() {
    std::size_t index = 0;
    for (const auto& parameter : gridline::fracture::globalParameters) parameterIds_[index++] = parameter.id;
    for (int crossover = 1; crossover <= 7; ++crossover) parameterIds_[index++] = gridline::fracture::crossoverParameterId(crossover);
    for (int band = 1; band <= 8; ++band) {
        for (const auto suffix : gridline::fracture::bandParameterSuffixes) parameterIds_[index++] = gridline::fracture::bandParameterId(band, suffix);
    }
    for (std::size_t parameter = 0; parameter < parameterIds_.size(); ++parameter) {
        parameterPointers_[parameter] = parameters_.getRawParameterValue(parameterIds_[parameter]);
    }
}

void GridlineFractureProcessor::prepareToPlay(double sampleRate, int maximumExpectedSamplesPerBlock) {
    setLatencySamples(0);
    engine_.prepare(sampleRate, maximumExpectedSamplesPerBlock, getTotalNumOutputChannels());
}

void GridlineFractureProcessor::releaseResources() { engine_.reset(); }

bool GridlineFractureProcessor::isBusesLayoutSupported(const BusesLayout& layouts) const {
    const auto output = layouts.getMainOutputChannelSet();
    return (output == juce::AudioChannelSet::mono() || output == juce::AudioChannelSet::stereo())
        && output == layouts.getMainInputChannelSet();
}

void GridlineFractureProcessor::processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer&) {
    juce::ScopedNoDenormals noDenormals;
    for (std::size_t index = 0; index < parameterPointers_.size(); ++index) {
        if (parameterPointers_[index] != nullptr) engine_.setParameter(parameterIds_[index], parameterPointers_[index]->load());
    }
    engine_.process(buffer.getArrayOfWritePointers(), buffer.getNumChannels(), buffer.getNumSamples());
}

juce::AudioProcessorEditor* GridlineFractureProcessor::createEditor() {
    return new juce::GenericAudioProcessorEditor(*this);
}

void GridlineFractureProcessor::getStateInformation(juce::MemoryBlock& destinationData) {
    auto state = parameters_.copyState();
    state.setProperty("schemaVersion", gridline::fracture::stateSchemaVersion, nullptr);
    if (const auto xml = state.createXml()) copyXmlToBinary(*xml, destinationData);
}

void GridlineFractureProcessor::setStateInformation(const void* data, int sizeInBytes) {
    if (const auto xml = getXmlFromBinary(data, sizeInBytes)) {
        const auto state = juce::ValueTree::fromXml(*xml);
        if (state.isValid() && state.hasType(parameters_.state.getType())) parameters_.replaceState(state);
    }
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new GridlineFractureProcessor(); }
