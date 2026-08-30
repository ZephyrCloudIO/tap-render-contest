#include "FractureEngine.h"
#include "ParameterSchema.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdlib>

namespace {
void expect(bool condition) { if (!condition) std::abort(); }

float renderAlgorithm(int algorithm, double sampleRate, bool serial) {
    gridline::fracture::FractureEngine engine;
    engine.prepare(sampleRate, 127, 1);
    engine.setParameter("band_count", 1);
    engine.setParameter("mode", serial ? 1.0f : 0.0f);
    engine.setParameter("compressor_enabled", 0);
    engine.setParameter("output_gain", 0);
    engine.setParameter("band_1_algorithm", static_cast<float>(algorithm));
    engine.setParameter("band_1_control_a", 67);
    engine.setParameter("band_1_control_b", 41);
    engine.setParameter("band_1_control_c", 73);
    std::array<float, 127> block {};
    float* channels[] { block.data() };
    double energy = 0;
    for (int start = 0; start < 2032; start += static_cast<int>(block.size())) {
        const auto count = std::min(static_cast<int>(block.size()), 2032 - start);
        for (int index = 0; index < count; ++index) block[index] = .31f * std::sin(6.28318530718 * 997 * (start + index) / sampleRate);
        engine.process(channels, 1, count);
        for (int index = 0; index < count; ++index) {
            expect(std::isfinite(block[index]));
            energy += block[index] * block[index];
        }
    }
    return static_cast<float>(energy);
}
}
int main() {
    static_assert(gridline::fracture::stateSchemaVersion == 1);
    static_assert(gridline::fracture::parameterCount == 85);
    expect(gridline::fracture::bandParameterId(8, "solo") == "band_8_solo");
    for (const auto sampleRate : std::array { 44100.0, 48000.0, 96000.0 }) {
        gridline::fracture::FractureEngine silence;
        silence.prepare(sampleRate, 37, 2);
        silence.setParameter("compressor_enabled", 0);
        std::array<float, 37> left {}, right {};
        float* channels[] { left.data(), right.data() };
        silence.process(channels, 2, 37);
        expect(std::all_of(left.begin(), left.end(), [](float value) { return value == 0; }));
        for (int algorithm = 0; algorithm < 38; ++algorithm) {
            expect(renderAlgorithm(algorithm, sampleRate, false) >= 0);
            expect(renderAlgorithm(algorithm, sampleRate, true) >= 0);
        }
    }
    gridline::fracture::FractureEngine reset;
    reset.prepare(48000, 17, 1);
    reset.setParameter("feedback_amount", 95);
    std::array<float, 17> impulse {};
    impulse[0] = 1;
    float* channel[] { impulse.data() };
    reset.process(channel, 1, 17);
    reset.reset();
    std::fill(impulse.begin(), impulse.end(), 0);
    reset.process(channel, 1, 17);
    expect(std::all_of(impulse.begin(), impulse.end(), [](float value) { return std::isfinite(value); }));
}
