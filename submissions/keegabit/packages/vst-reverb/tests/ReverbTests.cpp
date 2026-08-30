#include "ParameterSchema.h"
#include "ReverbEngine.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <iostream>
#include <set>
#include <string_view>
#include <vector>

namespace
{
int failures = 0;
void expect(bool condition, std::string_view message)
{
    if (!condition) { std::cerr << "FAIL: " << message << '\n'; ++failures; }
}

void schemaIsStable()
{
    std::set<std::string_view> identifiers;
    for (const auto& parameter : gridline::reverb::parameterDefinitions)
    {
        expect(identifiers.insert(parameter.id).second, "parameter IDs must be unique");
        expect(parameter.minimum <= parameter.defaultValue && parameter.defaultValue <= parameter.maximum,
            "defaults must remain in range");
        expect(gridline::reverb::findParameter(parameter.id) == &parameter, "schema lookup must round-trip");
    }
}

void silenceAndTail(double sampleRate, std::size_t blockSize)
{
    gridline::reverb::ReverbEngine engine;
    engine.prepare(sampleRate, blockSize, 2);
    std::vector<float> left(blockSize, 0.0f), right(blockSize, 0.0f);
    std::vector<float> outLeft(blockSize, 0.0f), outRight(blockSize, 0.0f);
    const float* inputs[] { left.data(), right.data() };
    float* outputs[] { outLeft.data(), outRight.data() };
    engine.process(inputs, outputs, blockSize);
    for (const auto sample : outLeft) expect(sample == 0.0f, "silence must remain silent");
    left[0] = right[0] = 1.0f;
    engine.process(inputs, outputs, blockSize);
    left[0] = right[0] = 0.0f;
    double tailEnergy = 0.0;
    const auto tailBlocks = static_cast<int>(std::ceil(sampleRate * 1.5 / static_cast<double>(blockSize)));
    for (int block = 0; block < tailBlocks; ++block)
    {
        engine.process(inputs, outputs, blockSize);
        for (const auto sample : outLeft) tailEnergy += std::abs(sample);
    }
    expect(tailEnergy > 0.001, "an impulse must create a reverb tail");
}

void sideModeRejectsMono()
{
    gridline::reverb::ReverbEngine engine;
    engine.prepare(48000.0, 256, 2);
    auto parameters = engine.getParameters();
    parameters.sideMode = true;
    parameters.dryLevel = 0.0f;
    engine.setParameters(parameters);
    std::array<float, 256> left {}, right {}, outLeft {}, outRight {};
    left[0] = right[0] = 1.0f;
    const float* inputs[] { left.data(), right.data() };
    float* outputs[] { outLeft.data(), outRight.data() };
    double energy = 0.0;
    for (int block = 0; block < 100; ++block)
    {
        engine.process(inputs, outputs, left.size());
        left[0] = right[0] = 0.0f;
        for (const auto sample : outLeft) energy += std::abs(sample);
    }
    expect(energy < 1.0e-7, "Side mode must reject a mono signal");
}

std::array<std::vector<float>, 2> renderPartitioned(double sampleRate, std::size_t blockSize)
{
    gridline::reverb::ReverbEngine engine;
    engine.prepare(sampleRate, blockSize, 2);
    auto parameters = engine.getParameters();
    parameters.dryLevel = 0.25f;
    parameters.predelayMs = 12.0f;
    engine.setParameters(parameters);

    constexpr std::size_t length = 8192;
    std::array<std::vector<float>, 2> input { std::vector<float>(length), std::vector<float>(length) };
    std::array<std::vector<float>, 2> output { std::vector<float>(length), std::vector<float>(length) };
    input[0][0] = 0.8f;
    input[1][0] = -0.55f;
    for (std::size_t frame = 1; frame < length; ++frame)
    {
        input[0][frame] = static_cast<float>(std::sin(static_cast<double>(frame) * 0.041) * 0.24
            + std::sin(static_cast<double>(frame) * 0.009) * 0.09);
        input[1][frame] = static_cast<float>(std::cos(static_cast<double>(frame) * 0.027) * 0.22
            - std::sin(static_cast<double>(frame) * 0.013) * 0.1);
    }
    for (std::size_t start = 0; start < length; start += blockSize)
    {
        const auto count = std::min(blockSize, length - start);
        const float* inputs[] { input[0].data() + start, input[1].data() + start };
        float* outputs[] { output[0].data() + start, output[1].data() + start };
        engine.process(inputs, outputs, count);
    }
    return output;
}

void blockPartitionsAreEquivalent(double sampleRate)
{
    constexpr std::array<std::size_t, 6> blockSizes { 32, 64, 128, 256, 512, 1024 };
    const auto reference = renderPartitioned(sampleRate, blockSizes[0]);
    for (const auto blockSize : blockSizes)
    {
        const auto candidate = renderPartitioned(sampleRate, blockSize);
        for (std::size_t channel = 0; channel < candidate.size(); ++channel)
            for (std::size_t frame = 0; frame < candidate[channel].size(); ++frame)
            {
                expect(std::isfinite(candidate[channel][frame]), "partitioned output must stay finite");
                expect(std::abs(candidate[channel][frame] - reference[channel][frame]) < 1.0e-6f,
                    "partitioned output must remain exact");
            }
    }
}

void resetClearsEveryTail()
{
    gridline::reverb::ReverbEngine engine;
    engine.prepare(48000.0, 8192, 2);
    auto parameters = engine.getParameters();
    parameters.dryLevel = 0.25f;
    parameters.predelayMs = 12.0f;
    engine.setParameters(parameters);

    std::array<float, 8192> impulseLeft {};
    std::array<float, 8192> impulseRight {};
    std::array<float, 8192> tailLeft {};
    std::array<float, 8192> tailRight {};
    impulseLeft[0] = impulseRight[0] = 1.0f;
    const float* impulse[] { impulseLeft.data(), impulseRight.data() };
    float* tail[] { tailLeft.data(), tailRight.data() };
    engine.process(impulse, tail, impulseLeft.size());
    expect(std::any_of(tailLeft.begin() + 2000, tailLeft.end(), [](float value) {
        return std::abs(value) > 1.0e-6f;
    }), "an impulse must populate the tail before reset");

    engine.reset();
    std::array<float, 4096> silenceLeft {};
    std::array<float, 4096> silenceRight {};
    std::array<float, 4096> outputLeft {};
    std::array<float, 4096> outputRight {};
    const float* silence[] { silenceLeft.data(), silenceRight.data() };
    float* output[] { outputLeft.data(), outputRight.data() };
    engine.process(silence, output, silenceLeft.size());
    expect(std::all_of(outputLeft.begin(), outputLeft.end(), [](float value) { return value == 0.0f; }),
        "reset must clear the left tail");
    expect(std::all_of(outputRight.begin(), outputRight.end(), [](float value) { return value == 0.0f; }),
        "reset must clear the right tail");
}
}

int main()
{
    schemaIsStable();
    for (const auto sampleRate : { 44100.0, 48000.0, 96000.0 })
    {
        for (const auto blockSize : { std::size_t { 1 }, std::size_t { 64 }, std::size_t { 511 } })
            silenceAndTail(sampleRate, blockSize);
        blockPartitionsAreEquivalent(sampleRate);
    }
    sideModeRejectsMono();
    resetClearsEveryTail();
    return failures == 0 ? 0 : 1;
}
