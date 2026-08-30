#include "LpEngine.h"
#include "ParameterSchema.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdlib>
#include <vector>

namespace {

void expect(bool condition) {
    if (!condition) std::abort();
}

float renderTone(float frequency, float cutoff, double sampleRate) {
    gridline::lp::LpEngine engine;
    engine.prepare(sampleRate, 113, 1);
    engine.setCutoff(cutoff);
    engine.setResonance(0.707f);

    std::vector<float> block(113);
    float* channels[] { block.data() };
    double sumSquares = 0.0;
    int rendered = 0;
    for (int start = 0; start < static_cast<int>(sampleRate); start += static_cast<int>(block.size())) {
        const auto count = std::min(static_cast<int>(block.size()), static_cast<int>(sampleRate) - start);
        for (int index = 0; index < count; ++index) {
            block[static_cast<std::size_t>(index)] = static_cast<float>(std::sin(2.0 * 3.14159265358979323846 * frequency * (start + index) / sampleRate));
        }
        engine.process(channels, 1, count);
        if (start > sampleRate * 0.5) {
            for (int index = 0; index < count; ++index) sumSquares += block[static_cast<std::size_t>(index)] * block[static_cast<std::size_t>(index)];
            rendered += count;
        }
    }
    return static_cast<float>(std::sqrt(sumSquares / rendered));
}

std::array<std::vector<float>, 2> renderPartitioned(double sampleRate, int blockSize) {
    constexpr auto frameCount = 4096;
    gridline::lp::LpEngine engine;
    engine.prepare(sampleRate, blockSize, 2);
    engine.setCutoff(2400.0f);
    engine.setResonance(0.82f);
    std::array<std::vector<float>, 2> channels {
        std::vector<float>(frameCount),
        std::vector<float>(frameCount),
    };
    for (int frame = 0; frame < frameCount; ++frame) {
        channels[0][static_cast<std::size_t>(frame)] =
            static_cast<float>(std::sin(frame * 0.041) * 0.6 + std::sin(frame * 0.009) * 0.2);
        channels[1][static_cast<std::size_t>(frame)] =
            static_cast<float>(std::cos(frame * 0.027) * 0.5 - std::sin(frame * 0.013) * 0.25);
    }
    for (int start = 0; start < frameCount; start += blockSize) {
        const auto count = std::min(blockSize, frameCount - start);
        float* block[] {
            channels[0].data() + start,
            channels[1].data() + start,
        };
        engine.process(block, 2, count);
    }
    return channels;
}

} // namespace

int main() {
    static_assert(gridline::lp::parameters.size() == 2);
    static_assert(gridline::lp::parameters[0].id == "cutoff");
    static_assert(gridline::lp::stateSchemaVersion == 1);

    for (const auto sampleRate : std::array { 44100.0, 48000.0, 96000.0 }) {
        gridline::lp::LpEngine silenceEngine;
        silenceEngine.prepare(sampleRate, 37, 2);
        std::array<float, 37> left {};
        std::array<float, 37> right {};
        float* silence[] { left.data(), right.data() };
        silenceEngine.process(silence, 2, static_cast<int>(left.size()));
        expect(std::all_of(left.begin(), left.end(), [](float value) { return value == 0.0f; }));

        const auto low = renderTone(200.0f, 1000.0f, sampleRate);
        const auto high = renderTone(8000.0f, 1000.0f, sampleRate);
        expect(low > high * 8.0f);

        const auto reference = renderPartitioned(sampleRate, 32);
        for (const auto blockSize : std::array { 64, 128, 256, 512, 1024 }) {
            const auto candidate = renderPartitioned(sampleRate, blockSize);
            expect(candidate == reference);
        }
    }
}
