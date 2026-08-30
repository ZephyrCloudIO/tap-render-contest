#include "DelayEngine.h"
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

struct RenderOptions {
    double sampleRate = 48000.0;
    double bpm = 120.0;
    float timeSteps = 1.0f;
    float offsetMs = 0.0f;
    float feedback = 1.0f;
    float cutoff = 20000.0f;
    float inputPan = 1.0f;
    gridline::delay::FeedbackMode mode = gridline::delay::FeedbackMode::normal;
    std::size_t length = 25000;
};

std::array<std::vector<float>, 2> renderImpulse(const RenderOptions& options) {
    gridline::delay::DelayEngine engine;
    engine.prepare(options.sampleRate, 17, 2);
    engine.setTempo(options.bpm);
    engine.setTimeSteps(options.timeSteps);
    engine.setOffsetMs(options.offsetMs);
    engine.setDryVolume(0.0f);
    engine.setFeedbackVolume(options.feedback);
    engine.setFeedbackCutoff(options.cutoff);
    engine.setInputPan(options.inputPan);
    engine.setFeedbackMode(options.mode);

    std::array<std::vector<float>, 2> output {
        std::vector<float>(options.length),
        std::vector<float>(options.length),
    };
    output[0][0] = 1.0f;
    output[1][0] = 1.0f;
    for (std::size_t start = 0; start < options.length; start += 17) {
        const auto count = std::min<std::size_t>(17, options.length - start);
        float* channels[] { output[0].data() + start, output[1].data() + start };
        engine.process(channels, 2, static_cast<int>(count));
    }
    return output;
}

std::array<std::vector<float>, 2> renderPartitioned(double sampleRate, std::size_t blockSize) {
    gridline::delay::DelayEngine engine;
    engine.prepare(sampleRate, static_cast<int>(blockSize), 2);
    engine.setTempo(120.0);
    engine.setInputPan(-0.15f);
    engine.setInputVolume(0.8f);
    engine.setFeedbackMode(gridline::delay::FeedbackMode::pingPong);
    engine.setFeedbackVolume(0.68f);
    engine.setFeedbackCutoff(5400.0f);
    engine.setTimeSteps(1.0f / 48.0f);
    engine.setOffsetMs(1.5f);
    engine.setDryVolume(0.3f);

    constexpr std::size_t length = 4096;
    std::array<std::vector<float>, 2> output { std::vector<float>(length), std::vector<float>(length) };
    output[0][0] = 0.8f;
    output[1][0] = -0.55f;
    for (std::size_t frame = 1; frame < length; ++frame) {
        output[0][frame] = static_cast<float>(std::sin(static_cast<double>(frame) * 0.041) * 0.32
            + std::sin(static_cast<double>(frame) * 0.009) * 0.11);
        output[1][frame] = static_cast<float>(std::cos(static_cast<double>(frame) * 0.027) * 0.28
            - std::sin(static_cast<double>(frame) * 0.013) * 0.14);
    }
    for (std::size_t start = 0; start < length; start += blockSize) {
        const auto count = std::min(blockSize, length - start);
        float* channels[] { output[0].data() + start, output[1].data() + start };
        engine.process(channels, 2, static_cast<int>(count));
    }
    return output;
}

void blockPartitionsAreEquivalent(double sampleRate) {
    constexpr std::array<std::size_t, 6> blockSizes { 32, 64, 128, 256, 512, 1024 };
    const auto reference = renderPartitioned(sampleRate, blockSizes[0]);
    for (const auto blockSize : blockSizes) {
        const auto candidate = renderPartitioned(sampleRate, blockSize);
        for (std::size_t channel = 0; channel < candidate.size(); ++channel) {
            for (std::size_t frame = 0; frame < candidate[channel].size(); ++frame) {
                expect(std::isfinite(candidate[channel][frame]));
                expect(std::abs(candidate[channel][frame] - reference[channel][frame]) < 1.0e-6f);
            }
        }
    }
}

void resetClearsEveryTail() {
    gridline::delay::DelayEngine engine;
    engine.prepare(48000.0, 2048, 2);
    engine.setTempo(120.0);
    engine.setTimeSteps(1.0f / 48.0f);
    engine.setDryVolume(0.3f);
    engine.setFeedbackVolume(0.68f);
    engine.setFeedbackCutoff(5400.0f);

    std::array<std::vector<float>, 2> beforeReset {
        std::vector<float>(2048),
        std::vector<float>(2048),
    };
    beforeReset[0][0] = 1.0f;
    beforeReset[1][0] = 1.0f;
    float* impulse[] { beforeReset[0].data(), beforeReset[1].data() };
    engine.process(impulse, 2, static_cast<int>(beforeReset[0].size()));
    expect(std::any_of(beforeReset[0].begin() + 125, beforeReset[0].end(), [](float value) {
        return std::abs(value) > 1.0e-5f;
    }));

    engine.reset();
    std::array<float, 2048> left {};
    std::array<float, 2048> right {};
    float* silence[] { left.data(), right.data() };
    engine.process(silence, 2, static_cast<int>(left.size()));
    expect(std::all_of(left.begin(), left.end(), [](float value) { return value == 0.0f; }));
    expect(std::all_of(right.begin(), right.end(), [](float value) { return value == 0.0f; }));
}

void maximumDelayRangeUsesCompactStorage() {
    constexpr auto sampleRate = 48000.0;
    gridline::delay::DelayEngine engine;
    engine.prepare(sampleRate, 257, 2);
    expect(engine.allocatedDelayBytes() < 3'300'000);
    engine.setTempo(30.0);
    engine.setTimeSteps(16.0f);
    engine.setDryVolume(0.0f);
    engine.setFeedbackVolume(0.8f);
    engine.setFeedbackCutoff(20000.0f);

    const auto firstRepeat = static_cast<std::size_t>(sampleRate * 8.0);
    const auto length = firstRepeat + 1024;
    std::array<std::vector<float>, 2> output {
        std::vector<float>(length),
        std::vector<float>(length),
    };
    output[0][0] = 1.0f;
    output[1][0] = 1.0f;
    for (std::size_t start = 0; start < length; start += 257) {
        const auto count = std::min<std::size_t>(257, length - start);
        float* channels[] { output[0].data() + start, output[1].data() + start };
        engine.process(channels, 2, static_cast<int>(count));
    }
    expect(output[0][firstRepeat] > 0.2f);
}

} // namespace

int main() {
    static_assert(gridline::delay::parameters.size() == 8);
    static_assert(gridline::delay::parameters[5].id == "time");
    static_assert(gridline::delay::parameters[5].unit == "steps");
    static_assert(gridline::delay::stateSchemaVersion == 1);
    static_assert(gridline::delay::DelayEngine::recentFloatDelaySeconds == 4.25);

    for (const auto sampleRate : std::array { 44100.0, 48000.0, 96000.0 }) {
        gridline::delay::DelayEngine silenceEngine;
        silenceEngine.prepare(sampleRate, 31, 2);
        std::array<float, 31> left {};
        std::array<float, 31> right {};
        float* silence[] { left.data(), right.data() };
        silenceEngine.process(silence, 2, static_cast<int>(left.size()));
        expect(std::all_of(left.begin(), left.end(), [](float value) { return value == 0.0f; }));
        expect(std::all_of(right.begin(), right.end(), [](float value) { return value == 0.0f; }));

        const auto firstRepeat = static_cast<std::size_t>(std::floor(sampleRate * 0.125));
        const auto audible = renderImpulse(RenderOptions {
            .sampleRate = sampleRate,
            .length = firstRepeat * 2 + 2,
        });
        expect(audible[1][firstRepeat] + audible[1][firstRepeat + 1] > 0.99f);
        blockPartitionsAreEquivalent(sampleRate);
    }

    // Four 16th-note steps are one quarter note: 500 ms at 120 BPM.
    const auto quarterNote = renderImpulse(RenderOptions { .timeSteps = 4.0f, .length = 25000 });
    expect(quarterNote[1][24000] > 0.99f);
    expect(quarterNote[1][23999] == 0.0f);

    // Negative OFS delays only the left channel; positive OFS delays only the right.
    const auto leftOffset = renderImpulse(RenderOptions {
        .timeSteps = 1.0f,
        .offsetMs = -100.0f,
        .inputPan = 0.0f,
        .length = 18000,
    });
    expect(leftOffset[1][6000] > 0.99f);
    expect(leftOffset[0][10800] > 0.99f);
    expect(leftOffset[0][6000] == 0.0f);

    const auto rightOffset = renderImpulse(RenderOptions {
        .timeSteps = 1.0f,
        .offsetMs = 100.0f,
        .inputPan = 0.0f,
        .length = 18000,
    });
    expect(rightOffset[0][6000] > 0.99f);
    expect(rightOffset[1][10800] > 0.99f);
    expect(rightOffset[1][6000] == 0.0f);

    const auto normal = renderImpulse(RenderOptions {
        .timeSteps = 1.0f,
        .mode = gridline::delay::FeedbackMode::normal,
        .length = 19000,
    });
    const auto inverted = renderImpulse(RenderOptions {
        .timeSteps = 1.0f,
        .mode = gridline::delay::FeedbackMode::invert,
        .length = 19000,
    });
    const auto pingPong = renderImpulse(RenderOptions {
        .timeSteps = 1.0f,
        .mode = gridline::delay::FeedbackMode::pingPong,
        .length = 19000,
    });

    // A right-panned input stays right in Normal, stays left in Inverted,
    // and alternates left/right for Ping Pong.
    expect(normal[1][6000] > 0.99f && normal[1][12000] > 0.99f);
    expect(normal[0][6000] == 0.0f && normal[0][12000] == 0.0f);
    expect(inverted[0][6000] > 0.99f && inverted[0][12000] > 0.99f);
    expect(inverted[1][6000] == 0.0f && inverted[1][12000] == 0.0f);
    expect(pingPong[0][6000] > 0.99f && pingPong[1][12000] > 0.99f);
    expect(pingPong[1][6000] == 0.0f && pingPong[0][12000] == 0.0f);

    // Unity feedback repeats without attenuation when the cutoff is fully open.
    expect(normal[1][18000] > 0.99f);
    expect(std::isfinite(normal[1].back()));

    // A mono buffer is processed safely and receives the delayed mono input.
    gridline::delay::DelayEngine monoEngine;
    monoEngine.prepare(48000.0, 7000, 1);
    monoEngine.setTempo(120.0);
    monoEngine.setTimeSteps(1.0f);
    monoEngine.setFeedbackCutoff(20000.0f);
    std::vector<float> mono(7000);
    mono[0] = 1.0f;
    float* monoChannel[] { mono.data() };
    monoEngine.process(monoChannel, 1, static_cast<int>(mono.size()));
    expect(mono[6000] > 0.3f);

    // Reset clears both delay memory and filter state.
    gridline::delay::DelayEngine resetEngine;
    resetEngine.prepare(48000.0, 64, 2);
    resetEngine.setTempo(120.0);
    resetEngine.setTimeSteps(1.0f / 48.0f);
    std::array<float, 64> resetLeft {};
    std::array<float, 64> resetRight {};
    resetLeft[0] = 1.0f;
    float* resetChannels[] { resetLeft.data(), resetRight.data() };
    resetEngine.process(resetChannels, 2, 64);
    resetEngine.reset();
    std::array<float, 256> clearedLeft {};
    std::array<float, 256> clearedRight {};
    float* clearedChannels[] { clearedLeft.data(), clearedRight.data() };
    resetEngine.process(clearedChannels, 2, static_cast<int>(clearedLeft.size()));
    expect(std::all_of(clearedLeft.begin(), clearedLeft.end(), [](float value) { return value == 0.0f; }));
    expect(std::all_of(clearedRight.begin(), clearedRight.end(), [](float value) { return value == 0.0f; }));

    maximumDelayRangeUsesCompactStorage();
    resetClearsEveryTail();
}
