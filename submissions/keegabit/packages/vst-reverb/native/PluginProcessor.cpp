#include "PluginProcessor.h"
#include "ParameterSchema.h"

namespace
{
float value(juce::AudioProcessorValueTreeState& state, const char* id)
{
    return state.getRawParameterValue(id)->load();
}
}

GridlineReverbAudioProcessor::GridlineReverbAudioProcessor()
    : AudioProcessor(BusesProperties().withInput("Input", juce::AudioChannelSet::stereo(), true)
          .withOutput("Output", juce::AudioChannelSet::stereo(), true)),
      state(*this, nullptr, "GRIDLINE_REVERB_STATE_V1", createParameterLayout())
{
}

juce::AudioProcessorValueTreeState::ParameterLayout GridlineReverbAudioProcessor::createParameterLayout()
{
    using Parameter = juce::AudioParameterFloat;
    using Range = juce::NormalisableRange<float>;
    std::vector<std::unique_ptr<juce::RangedAudioParameter>> result;
    for (const auto& definition : gridline::reverb::parameterDefinitions)
    {
        const auto skew = definition.curve == gridline::reverb::ParameterCurve::logarithmic ? 0.35f : 1.0f;
        result.push_back(std::make_unique<Parameter>(
            juce::ParameterID { juce::String(definition.id.data()), 1 },
            juce::String(definition.name.data()),
            Range(definition.minimum, definition.maximum, definition.step, skew),
            definition.defaultValue,
            juce::AudioParameterFloatAttributes().withLabel(juce::String(definition.unit.data()))));
    }
    return { result.begin(), result.end() };
}

void GridlineReverbAudioProcessor::prepareToPlay(double sampleRate, int samplesPerBlock)
{
    engine.prepare(sampleRate, static_cast<std::size_t>(samplesPerBlock),
        static_cast<std::size_t>(getTotalNumOutputChannels()));
}

bool GridlineReverbAudioProcessor::isBusesLayoutSupported(const BusesLayout& layouts) const
{
    const auto input = layouts.getMainInputChannelSet();
    const auto output = layouts.getMainOutputChannelSet();
    return input == output && (output == juce::AudioChannelSet::mono() || output == juce::AudioChannelSet::stereo());
}

void GridlineReverbAudioProcessor::processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer&)
{
    juce::ScopedNoDenormals noDenormals;
    gridline::reverb::Parameters parameters;
    parameters.sideMode = value(state, "mode") >= 0.5f;
    parameters.highCutHz = value(state, "high_cut");
    parameters.lowCutHz = value(state, "low_cut");
    parameters.predelayMs = value(state, "predelay_ms");
    parameters.tempoSync = value(state, "tempo_sync") >= 0.5f;
    if (const auto* playHead = getPlayHead())
        if (const auto position = playHead->getPosition())
            parameters.tempoBpm = static_cast<float>(position->getBpm().orFallback(120.0));
    parameters.roomSize = value(state, "room_size");
    parameters.diffusion = value(state, "diffusion");
    parameters.modulationDepth = value(state, "mod_depth");
    parameters.modulationRateHz = value(state, "mod_rate");
    parameters.bassMultiplier = value(state, "bass_multiplier");
    parameters.bassCrossoverHz = value(state, "bass_crossover");
    parameters.decaySeconds = value(state, "decay_s");
    parameters.highDamping = value(state, "high_damping");
    parameters.dryLevel = value(state, "dry_level");
    parameters.earlyLevel = value(state, "early_level");
    parameters.wetLevel = value(state, "wet_level");
    parameters.stereoSeparation = value(state, "stereo_separation");
    engine.setParameters(parameters);
    std::array<const float*, 2> inputs { buffer.getReadPointer(0), buffer.getNumChannels() > 1 ? buffer.getReadPointer(1) : nullptr };
    std::array<float*, 2> outputs { buffer.getWritePointer(0), buffer.getNumChannels() > 1 ? buffer.getWritePointer(1) : nullptr };
    engine.process(inputs.data(), outputs.data(), static_cast<std::size_t>(buffer.getNumSamples()));
}

juce::AudioProcessorEditor* GridlineReverbAudioProcessor::createEditor()
{
    return new juce::GenericAudioProcessorEditor(*this);
}

double GridlineReverbAudioProcessor::getTailLengthSeconds() const
{
    return static_cast<double>(value(const_cast<juce::AudioProcessorValueTreeState&>(state), "decay_s"))
        * std::max(1.0f, value(const_cast<juce::AudioProcessorValueTreeState&>(state), "bass_multiplier"));
}

void GridlineReverbAudioProcessor::getStateInformation(juce::MemoryBlock& destination)
{
    if (const auto xml = state.copyState().createXml()) copyXmlToBinary(*xml, destination);
}

void GridlineReverbAudioProcessor::setStateInformation(const void* data, int size)
{
    if (const auto xml = getXmlFromBinary(data, size))
        if (xml->hasTagName(state.state.getType())) state.replaceState(juce::ValueTree::fromXml(*xml));
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new GridlineReverbAudioProcessor(); }
