#include "PluginProcessor.h"
#include "PluginEditor.h"

#include <cmath>

namespace {
using PresetValues = std::initializer_list<std::pair<const char*, float>>;

void setValues(juce::AudioProcessorValueTreeState& parameters, PresetValues values) {
    for (const auto& [id, value] : values)
        if (auto* parameter = parameters.getParameter(id))
            parameter->setValueNotifyingHost(parameter->convertTo0to1(value));
}
} // namespace

WeblerAudioProcessor::WeblerAudioProcessor()
    : AudioProcessor(BusesProperties().withOutput("Output", juce::AudioChannelSet::stereo(), true)),
      parameters(*this, nullptr, "WEBLER_STATE", createParameterLayout()) {
    for (std::size_t index = 0; index < webler::kParameterCount; ++index)
        lastParameterValues_[index] = webler::kParameterDefinitions[index].defaultValue;
}

juce::AudioProcessorValueTreeState::ParameterLayout WeblerAudioProcessor::createParameterLayout() {
    juce::AudioProcessorValueTreeState::ParameterLayout layout;
    for (const auto& definition : webler::kParameterDefinitions) {
        const auto id = juce::ParameterID { juce::String(definition.id.data(), definition.id.size()), 1 };
        const auto name = juce::String(definition.name.data(), definition.name.size());
        if (definition.type == "boolean" || definition.type == "trigger") {
            layout.add(std::make_unique<juce::AudioParameterBool>(id, name, definition.defaultValue >= 0.5f));
        } else if (definition.type == "enum") {
            layout.add(std::make_unique<juce::AudioParameterFloat>(id, name,
                juce::NormalisableRange<float>(definition.minimum, definition.maximum, definition.step),
                definition.defaultValue));
        } else {
            juce::NormalisableRange<float> range(definition.minimum, definition.maximum, definition.step);
            if (definition.minimum > 0.0f && definition.maximum / definition.minimum > 20.0f)
                range.setSkewForCentre(std::sqrt(definition.minimum * definition.maximum));
            layout.add(std::make_unique<juce::AudioParameterFloat>(id, name, range, definition.defaultValue,
                juce::String(definition.unit.data(), definition.unit.size())));
        }
    }
    return layout;
}

void WeblerAudioProcessor::prepareToPlay(double sampleRate, int samplesPerBlock) {
    engine_.prepare(sampleRate, samplesPerBlock, getTotalNumOutputChannels());
    noteIds_ = {};
    noteCounter_ = 0;
}

bool WeblerAudioProcessor::isBusesLayoutSupported(const BusesLayout& layouts) const {
    const auto output = layouts.getMainOutputChannelSet();
    return layouts.getMainInputChannelSet().isDisabled()
        && (output == juce::AudioChannelSet::mono() || output == juce::AudioChannelSet::stereo());
}

webler::TransportState WeblerAudioProcessor::transportState() const {
    webler::TransportState result;
    if (const auto* currentPlayHead = getPlayHead()) {
        if (const auto position = currentPlayHead->getPosition()) {
            if (const auto bpm = position->getBpm()) result.bpm = *bpm;
            if (const auto beat = position->getPpqPosition()) result.beatPosition = *beat;
            result.playing = position->getIsPlaying();
        }
    }
    return result;
}

std::uint64_t WeblerAudioProcessor::nextNoteId(int channel, int pitch) {
    auto& ids = noteIds_[static_cast<std::size_t>(std::clamp(channel - 1, 0, 15))][static_cast<std::size_t>(std::clamp(pitch, 0, 127))];
    const auto id = ++noteCounter_;
    if (ids.count < static_cast<int>(ids.values.size())) ids.values[static_cast<std::size_t>(ids.count++)] = id;
    else {
        std::move(ids.values.begin() + 1, ids.values.end(), ids.values.begin());
        ids.values.back() = id;
    }
    return id;
}

std::uint64_t WeblerAudioProcessor::removeNoteId(int channel, int pitch) {
    auto& ids = noteIds_[static_cast<std::size_t>(std::clamp(channel - 1, 0, 15))][static_cast<std::size_t>(std::clamp(pitch, 0, 127))];
    if (ids.count == 0) return 0;
    const auto id = ids.values[0];
    std::move(ids.values.begin() + 1, ids.values.begin() + ids.count, ids.values.begin());
    --ids.count;
    return id;
}

void WeblerAudioProcessor::processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midi) {
    juce::ScopedNoDenormals noDenormals;
    buffer.clear();
    int noteCount = 0;
    for (const auto metadata : midi) {
        if (noteCount >= maximumEventsPerBlock) break;
        const auto message = metadata.getMessage();
        if (message.isNoteOn()) {
            noteEvents_[static_cast<std::size_t>(noteCount++)] = { webler::NoteEventType::noteOn,
                nextNoteId(message.getChannel(), message.getNoteNumber()), message.getNoteNumber(),
                message.getFloatVelocity(), metadata.samplePosition };
        } else if (message.isNoteOff()) {
            const auto id = removeNoteId(message.getChannel(), message.getNoteNumber());
            if (id != 0) noteEvents_[static_cast<std::size_t>(noteCount++)] = {
                webler::NoteEventType::noteOff, id, message.getNoteNumber(), 0.0f, metadata.samplePosition };
        } else if (message.isAllNotesOff() || message.isAllSoundOff()) {
            noteEvents_[static_cast<std::size_t>(noteCount++)] = {
                webler::NoteEventType::allNotesOff, 0, 0, 0.0f, metadata.samplePosition };
            noteIds_ = {};
        }
    }

    int parameterCount = 0;
    for (std::size_t index = 0; index < webler::kParameterCount; ++index) {
        const auto value = parameters.getRawParameterValue(
            juce::String(webler::kParameterDefinitions[index].id.data(), webler::kParameterDefinitions[index].id.size()))->load();
        if (value != lastParameterValues_[index]) {
            parameterEvents_[static_cast<std::size_t>(parameterCount++)] = {
                static_cast<std::uint16_t>(index), value, 0 };
            lastParameterValues_[index] = value;
        }
    }

    std::array<float*, 2> outputs { buffer.getWritePointer(0),
        buffer.getNumChannels() > 1 ? buffer.getWritePointer(1) : nullptr };
    engine_.process(outputs.data(), buffer.getNumChannels(), buffer.getNumSamples(),
        std::span(noteEvents_.data(), static_cast<std::size_t>(noteCount)),
        std::span(parameterEvents_.data(), static_cast<std::size_t>(parameterCount)), transportState());
}

double WeblerAudioProcessor::getTailLengthSeconds() const {
    return parameters.getRawParameterValue("env.release")->load();
}

juce::AudioProcessorEditor* WeblerAudioProcessor::createEditor() { return new WeblerAudioProcessorEditor(*this); }

const juce::String WeblerAudioProcessor::getProgramName(int index) {
    static const juce::StringArray names { "Init", "Warm Pad", "PWM Strings", "Copper Pluck", "Sub Bass", "Chorus Lead" };
    return juce::isPositiveAndBelow(index, names.size()) ? names[index] : juce::String {};
}

void WeblerAudioProcessor::setCurrentProgram(int index) { applyPreset(index); }

void WeblerAudioProcessor::applyPreset(int index) {
    for (const auto& definition : webler::kParameterDefinitions)
        if (definition.persisted)
            if (auto* parameter = parameters.getParameter(juce::String(definition.id.data(), definition.id.size())))
                parameter->setValueNotifyingHost(parameter->convertTo0to1(definition.defaultValue));
    switch (index) {
    case 1: setValues(parameters, { { "env.attack", 0.8f }, { "env.decay", 1.4f }, { "env.sustain", 0.76f }, { "env.release", 3.8f }, { "vcf.cutoff", 4200.0f }, { "vcf.resonance", 0.22f }, { "dco.pwmSource", 1.0f }, { "dco.pwmAmount", 0.16f }, { "chorus.mode", 1.0f } }); break;
    case 2: setValues(parameters, { { "dco.sawEnabled", 0.0f }, { "dco.pwmSource", 1.0f }, { "dco.pwmAmount", 0.32f }, { "lfo.rate", 0.42f }, { "env.attack", 0.35f }, { "env.release", 2.2f }, { "chorus.mode", 3.0f } }); break;
    case 3: setValues(parameters, { { "env.attack", 0.002f }, { "env.decay", 0.22f }, { "env.sustain", 0.05f }, { "env.release", 0.18f }, { "vcf.cutoff", 2400.0f }, { "vcf.envelopeAmount", 0.75f }, { "chorus.mode", 0.0f } }); break;
    case 4: setValues(parameters, { { "master.octave", -1.0f }, { "dco.pulseEnabled", 0.0f }, { "dco.subLevel", 0.75f }, { "vcf.cutoff", 950.0f }, { "env.attack", 0.004f }, { "env.release", 0.14f }, { "chorus.mode", 0.0f } }); break;
    case 5: setValues(parameters, { { "dco.pitchMod", 0.18f }, { "lfo.rate", 5.2f }, { "vcf.cutoff", 7600.0f }, { "vcf.resonance", 0.28f }, { "env.release", 0.7f }, { "chorus.mode", 2.0f } }); break;
    default: break;
    }
    currentProgram_ = std::clamp(index, 0, getNumPrograms() - 1);
}

void WeblerAudioProcessor::getStateInformation(juce::MemoryBlock& destination) {
    auto parameterObject = new juce::DynamicObject();
    if (const auto* unknown = unknownParameters_.getDynamicObject()) {
        const auto& properties = unknown->getProperties();
        for (int index = 0; index < properties.size(); ++index)
            parameterObject->setProperty(properties.getName(index), properties.getValueAt(index));
    }
    for (const auto& definition : webler::kParameterDefinitions) {
        if (!definition.persisted) continue;
        const auto id = juce::String(definition.id.data(), definition.id.size());
        parameterObject->setProperty(id, parameters.getRawParameterValue(id)->load());
    }
    auto root = new juce::DynamicObject();
    root->setProperty("schemaVersion", 1);
    root->setProperty("parameters", juce::var(parameterObject));
    root->setProperty("presetId", getProgramName(currentProgram_));
    const auto json = juce::JSON::toString(juce::var(root), true);
    destination.replaceAll(json.toRawUTF8(), static_cast<std::size_t>(json.getNumBytesAsUTF8()));
}

void WeblerAudioProcessor::setStateInformation(const void* data, int size) {
    const auto parsed = juce::JSON::parse(juce::String::fromUTF8(static_cast<const char*>(data), size));
    const auto* root = parsed.getDynamicObject();
    const auto* values = root != nullptr ? root->getProperty("parameters").getDynamicObject() : nullptr;
    if (values == nullptr) return;

    for (const auto& definition : webler::kParameterDefinitions) {
        if (!definition.persisted) continue;
        const auto id = juce::String(definition.id.data(), definition.id.size());
        auto value = definition.defaultValue;
        if (values->hasProperty(id)) {
            const auto candidate = static_cast<float>(values->getProperty(id));
            if (std::isfinite(candidate)) value = std::clamp(candidate, definition.minimum, definition.maximum);
        }
        if (auto* parameter = parameters.getParameter(id))
            parameter->setValueNotifyingHost(parameter->convertTo0to1(value));
    }

    auto unknown = new juce::DynamicObject();
    const auto& properties = values->getProperties();
    for (int index = 0; index < properties.size(); ++index) {
        const auto name = properties.getName(index);
        const auto nameText = name.toString().toStdString();
        if (webler::parameterIndex(nameText) >= webler::kParameterCount)
            unknown->setProperty(name, properties.getValueAt(index));
    }
    unknownParameters_ = juce::var(unknown);

    if (root->hasProperty("presetId")) {
        const auto preset = root->getProperty("presetId").toString();
        for (int index = 0; index < getNumPrograms(); ++index)
            if (getProgramName(index) == preset) currentProgram_ = index;
    }
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new WeblerAudioProcessor(); }
