#include "SynthEngine.h"

#include <algorithm>
#include <cassert>
#include <cmath>
#include <iostream>
#include <numeric>
#include <stdexcept>
#include <string>
#include <vector>

#undef assert
#define assert(condition) do { if (!(condition)) throw std::runtime_error("Check failed: " #condition); } while (false)

namespace {
constexpr double sampleRate = 48000.0;

std::size_t parameter(std::string_view id) {
    const auto result = webler::parameterIndex(id);
    assert(result < webler::kParameterCount);
    return result;
}

struct RenderResult {
    std::vector<float> left;
    std::vector<float> right;
};

RenderResult render(
    webler::SynthEngine& engine,
    int samples,
    std::span<const webler::NoteEvent> notes = {},
    std::span<const webler::ParameterEvent> parameters = {}) {
    RenderResult result { std::vector<float>(static_cast<std::size_t>(samples)), std::vector<float>(static_cast<std::size_t>(samples)) };
    float* outputs[] { result.left.data(), result.right.data() };
    engine.process(outputs, 2, samples, notes, parameters, { 120.0, 0.0, true });
    return result;
}

void makeDryAndOpen(webler::SynthEngine& engine) {
    engine.setParameter(parameter("chorus.mode"), 0.0f);
    engine.setParameter(parameter("vcf.cutoff"), 18000.0f);
    engine.setParameter(parameter("vcf.resonance"), 0.0f);
    engine.setParameter(parameter("vcf.envelopeAmount"), 0.0f);
    engine.setParameter(parameter("hpf.cutoff"), 20.0f);
    engine.setParameter(parameter("env.attack"), 0.001f);
    engine.setParameter(parameter("env.decay"), 0.005f);
    engine.setParameter(parameter("env.sustain"), 1.0f);
    engine.setParameter(parameter("master.volume"), -12.0f);
}

int positiveCrossings(const std::vector<float>& samples, int begin) {
    int crossings = 0;
    for (auto index = std::max(1, begin); index < static_cast<int>(samples.size()); ++index)
        if (samples[static_cast<std::size_t>(index - 1)] <= 0.0f && samples[static_cast<std::size_t>(index)] > 0.0f) ++crossings;
    return crossings;
}

void requireFinite(const RenderResult& result) {
    for (const auto value : result.left) assert(std::isfinite(value));
    for (const auto value : result.right) assert(std::isfinite(value));
}

double absoluteEnergy(const std::vector<float>& samples) {
    return std::accumulate(samples.begin(), samples.end(), 0.0,
        [](double total, float value) { return total + std::abs(value); });
}
} // namespace

int main() {
    try {
    assert(std::abs(webler::SynthEngine::midiNoteToFrequency(69) - 440.0f) < 0.001f);
    assert(std::abs(webler::SynthEngine::midiNoteToFrequency(57) - 220.0f) < 0.001f);

    webler::SynthEngine engine;
    engine.prepare(sampleRate, 512, 2);
    makeDryAndOpen(engine);

    const webler::NoteEvent noteOn { webler::NoteEventType::noteOn, 1, 69, 1.0f, 0 };
    engine.setParameter(parameter("dco.sawEnabled"), 1.0f);
    engine.setParameter(parameter("dco.pulseEnabled"), 0.0f);
    engine.setParameter(parameter("dco.subEnabled"), 0.0f);
    auto saw = render(engine, 48000, std::span(&noteOn, 1));
    requireFinite(saw);
    const auto sawCrossings = positiveCrossings(saw.left, 2400);
    assert(sawCrossings > 400 && sawCrossings < 460);

    engine.reset();
    makeDryAndOpen(engine);
    engine.setParameter(parameter("dco.sawEnabled"), 0.0f);
    engine.setParameter(parameter("dco.pulseEnabled"), 0.0f);
    engine.setParameter(parameter("dco.subEnabled"), 1.0f);
    engine.setParameter(parameter("dco.subLevel"), 1.0f);
    auto sub = render(engine, 48000, std::span(&noteOn, 1));
    const auto subCrossings = positiveCrossings(sub.left, 2400);
    assert(subCrossings > 195 && subCrossings < 235);

    engine.reset();
    makeDryAndOpen(engine);
    engine.setParameter(parameter("dco.sawEnabled"), 0.0f);
    engine.setParameter(parameter("dco.pulseEnabled"), 1.0f);
    engine.setParameter(parameter("dco.subEnabled"), 0.0f);
    engine.setParameter(parameter("dco.pulseWidth"), 0.25f);
    auto pulse = render(engine, 48000, std::span(&noteOn, 1));
    const auto positive = std::count_if(pulse.left.begin() + 2400, pulse.left.end(), [](float value) { return value > 0.0f; });
    const auto ratio = static_cast<double>(positive) / static_cast<double>(pulse.left.size() - 2400);
    assert(ratio > 0.15 && ratio < 0.38);

    engine.reset();
    makeDryAndOpen(engine);
    engine.setParameter(parameter("dco.sawEnabled"), 0.0f);
    engine.setParameter(parameter("dco.pulseEnabled"), 0.0f);
    engine.setParameter(parameter("dco.subEnabled"), 0.0f);
    engine.setParameter(parameter("dco.noiseLevel"), 0.0f);
    auto noiseOff = render(engine, 8192, std::span(&noteOn, 1));
    assert(absoluteEnergy(noiseOff.left) < 0.0001);

    engine.reset();
    makeDryAndOpen(engine);
    engine.setParameter(parameter("dco.sawEnabled"), 0.0f);
    engine.setParameter(parameter("dco.pulseEnabled"), 0.0f);
    engine.setParameter(parameter("dco.subEnabled"), 0.0f);
    engine.setParameter(parameter("dco.noiseLevel"), 1.0f);
    auto noiseOn = render(engine, 8192, std::span(&noteOn, 1));
    assert(absoluteEnergy(noiseOn.left) > 25.0);

    engine.reset();
    makeDryAndOpen(engine);
    engine.setParameter(parameter("chorus.mode"), 1.0f);
    engine.setParameter(parameter("chorus.noise"), 1.0f);
    engine.setParameter(parameter("chorus.noiseGate"), 1.0f);
    auto gatedChorusNoise = render(engine, 8192);
    assert(absoluteEnergy(gatedChorusNoise.left) < 0.0001);

    engine.reset();
    makeDryAndOpen(engine);
    engine.setParameter(parameter("chorus.mode"), 1.0f);
    engine.setParameter(parameter("chorus.noise"), 1.0f);
    engine.setParameter(parameter("chorus.noiseGate"), 0.0f);
    auto openChorusNoise = render(engine, 8192);
    assert(absoluteEnergy(openChorusNoise.left) > 1.0);

    engine.reset();
    makeDryAndOpen(engine);
    std::array<webler::NoteEvent, 33> many {};
    for (int index = 0; index < 33; ++index)
        many[static_cast<std::size_t>(index)] = { webler::NoteEventType::noteOn, static_cast<std::uint64_t>(100 + index), 36 + index, 0.8f, index };
    render(engine, 128, many);
    assert(engine.activeVoiceCount() == 16);

    engine.reset();
    makeDryAndOpen(engine);
    const std::array repeated {
        webler::NoteEvent { webler::NoteEventType::noteOn, 501, 60, 0.8f, 0 },
        webler::NoteEvent { webler::NoteEventType::noteOn, 502, 60, 0.8f, 1 },
        webler::NoteEvent { webler::NoteEventType::noteOff, 501, 60, 0.0f, 2 },
    };
    render(engine, 16, repeated);
    assert(engine.activeVoiceCount() == 2);

    engine.setParameter(parameter("master.hold"), 1.0f);
    const webler::NoteEvent heldOff { webler::NoteEventType::noteOff, 502, 60, 0.0f, 0 };
    render(engine, 16, std::span(&heldOff, 1));
    assert(engine.activeVoiceCount() >= 1);
    engine.setParameter(parameter("master.hold"), 0.0f);
    render(engine, 96000);
    assert(engine.activeVoiceCount() == 0);

    webler::SynthEngine portamentoEngine;
    portamentoEngine.prepare(sampleRate, 512, 2);
    makeDryAndOpen(portamentoEngine);
    portamentoEngine.setParameter(parameter("dco.sawEnabled"), 1.0f);
    portamentoEngine.setParameter(parameter("dco.pulseEnabled"), 0.0f);
    portamentoEngine.setParameter(parameter("dco.subEnabled"), 0.0f);
    portamentoEngine.setParameter(parameter("dco.noiseLevel"), 0.0f);
    portamentoEngine.setPortamento(57.0f, 0.1f);
    const webler::NoteEvent portamentoNote { webler::NoteEventType::noteOn, 601, 69, 1.0f, 0 };
    const auto portamento = render(portamentoEngine, 7200, std::span(&portamentoNote, 1));
    const auto earlyCrossings = positiveCrossings(portamento.left, 1200)
        - positiveCrossings(portamento.left, 2400);
    const auto lateCrossings = positiveCrossings(portamento.left, 6000)
        - positiveCrossings(portamento.left, 7199);
    if (lateCrossings <= earlyCrossings) {
        throw std::runtime_error("Portamento crossing rate did not rise: early="
            + std::to_string(earlyCrossings) + " late=" + std::to_string(lateCrossings));
    }

    engine.reset();
    makeDryAndOpen(engine);
    engine.setParameter(parameter("vcf.cutoff"), 20.0f);
    engine.setParameter(parameter("vcf.resonance"), 1.0f);
    engine.setParameter(parameter("vcf.envelopePolarity"), -1.0f);
    engine.setParameter(parameter("vcf.envelopeAmount"), 1.0f);
    engine.setParameter(parameter("dco.noiseLevel"), 1.0f);
    auto stress = render(engine, 48000 * 8, std::span(&noteOn, 1));
    requireFinite(stress);
    assert(*std::max_element(stress.left.begin(), stress.left.end()) <= 1.0f);

    engine.reset();
    makeDryAndOpen(engine);
    engine.setParameter(parameter("chorus.mode"), 3.0f);
    auto chorus = render(engine, 24000, std::span(&noteOn, 1));
    double stereoDifference = 0.0;
    for (std::size_t index = 0; index < chorus.left.size(); ++index)
        stereoDifference += std::abs(chorus.left[index] - chorus.right[index]);
    assert(stereoDifference > 0.1);

    engine.reset();
    makeDryAndOpen(engine);
    auto first = render(engine, 4096, std::span(&noteOn, 1));
    engine.reset();
    makeDryAndOpen(engine);
    auto second = render(engine, 4096, std::span(&noteOn, 1));
    assert(first.left == second.left);
    assert(first.right == second.right);

    const webler::NoteEvent panic { webler::NoteEventType::allNotesOff, 0, 0, 0.0f, 0 };
    render(engine, 96000, std::span(&panic, 1));
    assert(engine.activeVoiceCount() == 0);

    engine.reset();
    makeDryAndOpen(engine);
    engine.setParameter(parameter("arp.enabled"), 1.0f);
    engine.setParameter(parameter("arp.range"), 3.0f);
    const std::array held {
        webler::NoteEvent { webler::NoteEventType::noteOn, 701, 60, 0.8f, 0 },
        webler::NoteEvent { webler::NoteEventType::noteOn, 702, 64, 0.8f, 0 },
        webler::NoteEvent { webler::NoteEventType::noteOn, 703, 67, 0.8f, 0 },
    };
    auto arpeggio = render(engine, 48000, held);
    requireFinite(arpeggio);
    const auto energy = std::accumulate(arpeggio.left.begin(), arpeggio.left.end(), 0.0, [](double total, float value) { return total + std::abs(value); });
    assert(energy > 1.0);

    constexpr std::array rates { 44100, 48000, 88200, 96000 };
    constexpr std::array blocks { 64, 128, 512 };
    constexpr std::array channels { 1, 2 };
    for (const auto rate : rates) {
        for (const auto block : blocks) {
            for (const auto channelCount : channels) {
                engine.prepare(static_cast<double>(rate), block, channelCount);
                makeDryAndOpen(engine);
                engine.setParameter(parameter("dco.noiseLevel"), 1.0f);
                engine.setParameter(parameter("vcf.cutoff"), 20000.0f);
                engine.setParameter(parameter("vcf.resonance"), 1.0f);
                engine.setParameter(parameter("vcf.envelopePolarity"), -1.0f);
                engine.setParameter(parameter("vcf.envelopeAmount"), 1.0f);
                engine.setParameter(parameter("vcf.keyboardTracking"), 1.0f);
                engine.setParameter(parameter("chorus.mode"), 3.0f);
                std::vector<float> matrixLeft(static_cast<std::size_t>(block));
                std::vector<float> matrixRight(static_cast<std::size_t>(block));
                float* matrixOutputs[] { matrixLeft.data(), channelCount > 1 ? matrixRight.data() : nullptr };
                const webler::NoteEvent matrixNote { webler::NoteEventType::noteOn, 9001, 120, 1.0f, 0 };
                const auto total = rate * 8;
                for (int frame = 0; frame < total; frame += block) {
                    const auto count = std::min(block, total - frame);
                    const auto matrixEvents = frame == 0 ? std::span(&matrixNote, 1) : std::span<const webler::NoteEvent> {};
                    engine.process(matrixOutputs, channelCount, count, matrixEvents, {},
                        { 320.0, static_cast<double>(frame) / rate * (320.0 / 60.0), true });
                    for (int sample = 0; sample < count; ++sample) {
                        assert(std::isfinite(matrixLeft[static_cast<std::size_t>(sample)]));
                        assert(std::abs(matrixLeft[static_cast<std::size_t>(sample)]) <= 1.0f);
                        if (channelCount > 1) {
                            assert(std::isfinite(matrixRight[static_cast<std::size_t>(sample)]));
                            assert(std::abs(matrixRight[static_cast<std::size_t>(sample)]) <= 1.0f);
                        }
                    }
                }
            }
        }
    }

        std::cout << "Webler core tests passed\n";
        return 0;
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
