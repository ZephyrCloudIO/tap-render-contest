#include "BusCompressorEngine.h"
#include "ParameterSchema.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>

namespace {

void expect(bool condition, int line) {
    if (!condition) {
        std::fprintf(stderr, "Expectation failed at line %d\n", line);
        std::abort();
    }
}

#define EXPECT(condition) expect((condition), __LINE__)

float renderSteady(float amplitude, float ratio, int type = 0) {
    gridline::compressor::BusCompressorEngine engine;
    engine.prepare(48000.0, 113, 1);
    engine.setThreshold(-30.0f);
    engine.setRatio(ratio);
    engine.setAttack(0.0f);
    engine.setRelease(100.0f);
    engine.setType(static_cast<float>(type));
    std::array<float, 113> samples {};
    float* channels[] { samples.data() };
    for (int block = 0; block < 20; ++block) {
        samples.fill(amplitude);
        engine.process(channels, 1, static_cast<int>(samples.size()));
    }
    return samples.back();
}

} // namespace

int main() {
    static_assert(gridline::compressor::parameters.size() == 8);
    static_assert(gridline::compressor::parameters[0].id == "threshold");
    static_assert(gridline::compressor::parameters[2].id == "makeup");
    static_assert(gridline::compressor::stateSchemaVersion == 2);

    for (const auto sampleRate : std::array { 44100.0, 48000.0, 96000.0 }) {
        gridline::compressor::BusCompressorEngine engine;
        engine.prepare(sampleRate, 37, 2);
        std::array<float, 37> left {};
        std::array<float, 37> right {};
        float* channels[] { left.data(), right.data() };
        engine.process(channels, 2, static_cast<int>(left.size()));
        EXPECT(std::all_of(left.begin(), left.end(), [](float value) { return value == 0.0f; }));
        EXPECT(std::all_of(right.begin(), right.end(), [](float value) { return value == 0.0f; }));
    }

    const auto compressed = renderSteady(0.5f, 4.0f);
    EXPECT(compressed < 0.09f && compressed > 0.04f);
    const auto expanded = renderSteady(0.1f, 0.5f);
    EXPECT(expanded > 0.2f);
    EXPECT(renderSteady(0.5f, 4.0f, 2) > compressed); // Vintage passes the largest peaks.
    const auto vintageBelowBoundary = renderSteady(std::pow(10.0f, -26.51f / 20.0f), 4.0f, 2);
    const auto vintageAboveBoundary = renderSteady(std::pow(10.0f, -26.49f / 20.0f), 4.0f, 2);
    EXPECT(vintageAboveBoundary / vintageBelowBoundary < 1.02f);

    gridline::compressor::BusCompressorEngine sidechainEngine;
    sidechainEngine.prepare(48000.0, 79, 2);
    sidechainEngine.setThreshold(-24.0f);
    sidechainEngine.setRatio(10.0f);
    sidechainEngine.setAttack(0.0f);
    sidechainEngine.setSidechain(1.0f);
    std::array<float, 79> left;
    std::array<float, 79> right;
    std::array<float, 79> key;
    left.fill(0.1f);
    right.fill(0.1f);
    key.fill(0.9f);
    float* program[] { left.data(), right.data() };
    float* sidechain[] { key.data() };
    sidechainEngine.process(program, 2, sidechain, 1, static_cast<int>(left.size()));
    EXPECT(left.back() < 0.03f);
    EXPECT(std::abs(left.back() - right.back()) < 1.0e-6f);

    sidechainEngine.reset();
    sidechainEngine.setSidechain(0.0f);
    sidechainEngine.setMakeup(30.0f);
    left.fill(0.9f);
    right.fill(-0.45f);
    sidechainEngine.process(program, 2, 53); // Irregular partial block.
    for (int index = 0; index < 53; ++index) {
        EXPECT(std::isfinite(left[static_cast<std::size_t>(index)]));
        EXPECT(std::abs(left[static_cast<std::size_t>(index)]) <= 1.0f);
        EXPECT(std::abs(right[static_cast<std::size_t>(index)]) <= 1.0f);
    }
    EXPECT(sidechainEngine.latencySamples() == 0);
}
