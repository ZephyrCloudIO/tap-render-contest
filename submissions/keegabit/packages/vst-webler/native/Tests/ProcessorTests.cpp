#include "PluginProcessor.h"

#include <cassert>
#include <cmath>
#include <iostream>
#include <memory>

#undef assert
#define assert(condition) do { if (!(condition)) return __LINE__; } while (false)

bool hasDescendantWithId(const juce::Component& component, const juce::String& id) {
    for (int index = 0; index < component.getNumChildComponents(); ++index) {
        const auto* child = component.getChildComponent(index);
        if (child->getComponentID() == id || hasDescendantWithId(*child, id)) return true;
    }
    return false;
}

int main() {
    juce::ScopedJuceInitialiser_GUI juceInitialiser;
    auto processor = std::make_unique<WeblerAudioProcessor>();
    assert(processor->acceptsMidi());
    assert(!processor->producesMidi());
    assert(!processor->isMidiEffect());
    assert(processor->getNumPrograms() == 6);
    assert(processor->getProgramName(0) == "Init");
    assert(processor->getProgramName(5) == "Chorus Lead");
    assert(processor->getParameters().size() == static_cast<int>(webler::kParameterCount));
    auto editor = std::unique_ptr<juce::AudioProcessorEditor>(processor->createEditor());
    assert(editor != nullptr);
    for (const auto& definition : webler::kParameterDefinitions) {
        const auto id = juce::String(definition.id.data(), definition.id.size());
        assert(processor->parameters.getParameter(id) != nullptr);
        assert(hasDescendantWithId(*editor, id));
    }

    juce::AudioProcessor::BusesLayout monoLayout;
    monoLayout.inputBuses.add(juce::AudioChannelSet::disabled());
    monoLayout.outputBuses.add(juce::AudioChannelSet::mono());
    assert(processor->isBusesLayoutSupported(monoLayout));
    juce::AudioProcessor::BusesLayout stereoLayout;
    stereoLayout.inputBuses.add(juce::AudioChannelSet::disabled());
    stereoLayout.outputBuses.add(juce::AudioChannelSet::stereo());
    assert(processor->isBusesLayoutSupported(stereoLayout));

    processor->setPlayConfigDetails(0, 2, 48000.0, 512);
    processor->prepareToPlay(48000.0, 512);
    juce::AudioBuffer<float> audio(2, 512);
    juce::MidiBuffer midi;
    midi.addEvent(juce::MidiMessage::noteOn(1, 60, 0.9f), 0);
    processor->processBlock(audio, midi);
    assert(audio.getMagnitude(0, 0, audio.getNumSamples()) > 0.0001f);
    for (int channel = 0; channel < audio.getNumChannels(); ++channel)
        for (int sample = 0; sample < audio.getNumSamples(); ++sample)
            assert(std::isfinite(audio.getSample(channel, sample)));

    if (auto* release = processor->parameters.getParameter("env.release"))
        release->setValueNotifyingHost(release->convertTo0to1(4.25f));
    assert(std::abs(processor->getTailLengthSeconds() - 4.25) < 0.001);

    constexpr auto state = R"({"schemaVersion":1,"parameters":{"env.attack":0.125,"vcf.cutoff":999999,"future.dimension":0.75},"presetId":"Warm Pad"})";
    processor->setStateInformation(state, static_cast<int>(std::char_traits<char>::length(state)));
    assert(std::abs(processor->parameters.getRawParameterValue("env.attack")->load() - 0.125f) < 0.0001f);
    assert(processor->parameters.getRawParameterValue("vcf.cutoff")->load() <= 20000.0f);
    assert(processor->getCurrentProgram() == 1);

    juce::MemoryBlock saved;
    processor->getStateInformation(saved);
    const auto parsed = juce::JSON::parse(juce::String::fromUTF8(
        static_cast<const char*>(saved.getData()), static_cast<int>(saved.getSize())));
    const auto* root = parsed.getDynamicObject();
    assert(root != nullptr && static_cast<int>(root->getProperty("schemaVersion")) == 1);
    const auto* values = root->getProperty("parameters").getDynamicObject();
    assert(values != nullptr);
    assert(std::abs(static_cast<double>(values->getProperty("future.dimension")) - 0.75) < 0.0001);

    auto restored = std::make_unique<WeblerAudioProcessor>();
    restored->setStateInformation(saved.getData(), static_cast<int>(saved.getSize()));
    assert(std::abs(restored->parameters.getRawParameterValue("env.attack")->load() - 0.125f) < 0.0001f);
    assert(restored->getCurrentProgram() == 1);
    std::cout << "Webler processor tests passed\n";
    return 0;
}
