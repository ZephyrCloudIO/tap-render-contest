#include "MonoliteEngine.h"

#include <algorithm>
#include <array>
#include <cassert>
#include <cmath>
#include <iostream>
#include <limits>
#include <numeric>
#include <stdexcept>
#include <vector>

#undef assert
#define assert(condition) do { if (!(condition)) throw std::runtime_error("Check failed: " #condition); } while (false)

namespace {
struct RenderResult {
    std::vector<float> left;
    std::vector<float> right;
};

RenderResult render(
    monolite::MonoliteEngine& engine,
    int samples,
    std::span<const monolite::NoteEvent> events = {}) {
    RenderResult result {
        std::vector<float>(static_cast<std::size_t>(samples)),
        std::vector<float>(static_cast<std::size_t>(samples)),
    };
    float* outputs[] { result.left.data(), result.right.data() };
    engine.process(outputs, 2, samples, events);
    return result;
}

double energy(const std::vector<float>& samples) {
    return std::accumulate(samples.begin(), samples.end(), 0.0,
        [](double total, float sample) { return total + std::abs(sample); });
}

void requireFinite(const RenderResult& result) {
    for (const auto sample : result.left) assert(std::isfinite(sample));
    for (const auto sample : result.right) assert(std::isfinite(sample));
}
} // namespace

int main() {
    try {
        assert(std::abs(monolite::MonoliteEngine::midiNoteToFrequency(69) - 440.0f) < 0.001f);
        assert(std::abs(monolite::MonoliteEngine::midiNoteToFrequency(57) - 220.0f) < 0.001f);

        monolite::MonoliteEngine engine;
        engine.prepare(48000.0, 128, 2);
        auto silent = render(engine, 512);
        assert(energy(silent.left) == 0.0);

        const monolite::NoteEvent delayed { monolite::NoteEventType::noteOn, 1, 69, 1.0f, 64 };
        auto delayedRender = render(engine, 256, std::span(&delayed, 1));
        assert(energy(std::vector<float>(delayedRender.left.begin(), delayedRender.left.begin() + 64)) == 0.0);
        assert(energy(std::vector<float>(delayedRender.left.begin() + 64, delayedRender.left.end())) > 0.1);
        assert(engine.isNoteActive(1));

        engine.reset();
        const std::array repeated {
            monolite::NoteEvent { monolite::NoteEventType::noteOn, 101, 60, 0.8f, 0 },
            monolite::NoteEvent { monolite::NoteEventType::noteOn, 102, 60, 0.8f, 1 },
            monolite::NoteEvent { monolite::NoteEventType::noteOff, 101, 60, 0.0f, 2 },
        };
        render(engine, 16, repeated);
        assert(engine.activeVoiceCount() == 2);
        assert(engine.isNoteActive(101));
        assert(engine.isNoteActive(102));

        engine.reset();
        std::array<monolite::NoteEvent, monolite::MonoliteEngine::maximumVoices + 1> overload {};
        for (std::size_t index = 0; index < overload.size(); ++index) {
            overload[index] = {
                monolite::NoteEventType::noteOn,
                static_cast<std::uint64_t>(1000 + index),
                36 + static_cast<int>(index),
                0.7f,
                static_cast<int>(index),
            };
        }
        render(engine, 64, overload);
        assert(engine.activeVoiceCount() == monolite::MonoliteEngine::maximumVoices);
        assert(!engine.isNoteActive(1000));
        assert(engine.isNoteActive(1000 + monolite::MonoliteEngine::maximumVoices));

        engine.reset();
        auto parameters = engine.parameters();
        parameters.attackSeconds = 0.002f;
        parameters.decaySeconds = 0.01f;
        parameters.sustain = 1.0f;
        parameters.releaseSeconds = 0.01f;
        parameters.cutoffHz = 18000.0f;
        engine.setParameters(parameters);
        const std::array shortNote {
            monolite::NoteEvent { monolite::NoteEventType::noteOn, 2001, 72, 1.0f, 0 },
            monolite::NoteEvent { monolite::NoteEventType::noteOff, 2001, 72, 0.0f, 256 },
        };
        render(engine, 512, shortNote);
        render(engine, 1024);
        assert(engine.activeVoiceCount() == 0);

        engine.reset();
        const monolite::NoteEvent deterministicNote { monolite::NoteEventType::noteOn, 3001, 64, 0.9f, 0 };
        auto first = render(engine, 4096, std::span(&deterministicNote, 1));
        engine.reset();
        auto second = render(engine, 4096, std::span(&deterministicNote, 1));
        assert(first.left == second.left);
        assert(first.right == second.right);

        auto invalid = engine.parameters();
        invalid.attackSeconds = std::numeric_limits<float>::quiet_NaN();
        invalid.cutoffHz = std::numeric_limits<float>::infinity();
        invalid.resonanceQ = -100.0f;
        invalid.outputGain = 100.0f;
        engine.setParameters(invalid);
        assert(std::isfinite(engine.parameters().attackSeconds));
        assert(std::isfinite(engine.parameters().cutoffHz));
        assert(engine.parameters().resonanceQ == 0.1f);
        assert(engine.parameters().outputGain == 1.0f);
        assert(engine.getState().schemaVersion == monolite::State::currentSchemaVersion);

        constexpr std::array rates { 44100, 48000, 96000 };
        constexpr std::array blocks { 32, 64, 128, 256, 512, 1024 };
        constexpr std::array channels { 1, 2 };
        for (const auto rate : rates) {
            for (const auto block : blocks) {
                for (const auto channelCount : channels) {
                    engine.prepare(static_cast<double>(rate), block, channelCount);
                    parameters = {};
                    parameters.waveform = monolite::Waveform::square;
                    parameters.cutoffHz = 40000.0f;
                    parameters.resonanceQ = 24.0f;
                    engine.setParameters(parameters);
                    std::vector<float> left(static_cast<std::size_t>(block));
                    std::vector<float> right(static_cast<std::size_t>(block));
                    float* outputs[] { left.data(), channelCount > 1 ? right.data() : nullptr };
                    const monolite::NoteEvent note { monolite::NoteEventType::noteOn, 4001, 127, 1.0f, 0 };
                    for (int frame = 0; frame < rate * 2; frame += block) {
                        const auto sampleCount = std::min(block, rate * 2 - frame);
                        const auto events = frame == 0
                            ? std::span(&note, 1)
                            : std::span<const monolite::NoteEvent> {};
                        engine.process(outputs, channelCount, sampleCount, events);
                        for (auto index = 0; index < sampleCount; ++index) {
                            assert(std::isfinite(left[static_cast<std::size_t>(index)]));
                            if (channelCount > 1) assert(std::isfinite(right[static_cast<std::size_t>(index)]));
                        }
                    }
                }
            }
        }

        std::cout << "Monolite core tests passed\n";
        return 0;
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
