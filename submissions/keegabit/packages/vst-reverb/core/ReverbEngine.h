#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <vector>

namespace gridline::reverb
{
struct Parameters
{
    bool sideMode = false;
    float highCutHz = 12000.0f;
    float lowCutHz = 150.0f;
    float predelayMs = 20.0f;
    bool tempoSync = false;
    float tempoBpm = 120.0f;
    float roomSize = 0.62f;
    float diffusion = 0.78f;
    float modulationDepth = 0.12f;
    float modulationRateHz = 0.45f;
    float bassMultiplier = 1.15f;
    float bassCrossoverHz = 250.0f;
    float decaySeconds = 3.0f;
    float highDamping = 0.54f;
    float dryLevel = 1.0f;
    float earlyLevel = 0.52f;
    float wetLevel = 0.48f;
    float stereoSeparation = 0.3f;
};

class ReverbEngine
{
public:
    void prepare(double newSampleRate, std::size_t /*maxBlockSize*/, std::size_t newChannels)
    {
        sampleRate = std::max(8000.0, newSampleRate);
        channels = std::clamp<std::size_t>(newChannels, 1, 2);
        predelay.assign(static_cast<std::size_t>(std::ceil(sampleRate * 2.25)), 0.0f);
        for (auto& comb : combs)
            comb.assign(static_cast<std::size_t>(std::ceil(sampleRate * 0.13)), 0.0f);
        allpassA.assign(static_cast<std::size_t>(std::ceil(sampleRate * 0.021)), 0.0f);
        allpassB.assign(static_cast<std::size_t>(std::ceil(sampleRate * 0.013)), 0.0f);
        reset();
    }

    void reset() noexcept
    {
        std::fill(predelay.begin(), predelay.end(), 0.0f);
        for (auto& comb : combs) std::fill(comb.begin(), comb.end(), 0.0f);
        std::fill(allpassA.begin(), allpassA.end(), 0.0f);
        std::fill(allpassB.begin(), allpassB.end(), 0.0f);
        combWrites.fill(0);
        dampingStates.fill(0.0);
        bassStates.fill(0.0);
        predelayWrite = allpassAWrite = allpassBWrite = 0;
        preLowpass = preHighpassLow = modulationPhase = 0.0;
    }

    void setParameters(const Parameters& next) noexcept { parameters = next; }
    [[nodiscard]] const Parameters& getParameters() const noexcept { return parameters; }

    void process(const float* const* inputs, float* const* outputs, std::size_t samples) noexcept
    {
        if (predelay.empty() || inputs == nullptr || outputs == nullptr || outputs[0] == nullptr) return;
        constexpr std::array baseDelays { 29.7, 37.1, 41.1, 43.7, 31.3, 38.9, 42.7, 45.1 };
        constexpr std::array earlyTaps { 7.1, 11.3, 17.9, 26.7, 35.9, 47.3 };
        const auto pi = 3.14159265358979323846;

        for (std::size_t sample = 0; sample < samples; ++sample)
        {
            const auto left = inputs[0] != nullptr ? inputs[0][sample] : 0.0f;
            const auto right = channels > 1 && inputs[1] != nullptr ? inputs[1][sample] : left;
            const auto selected = parameters.sideMode ? (left - right) * 0.5 : (left + right) * 0.5;
            const auto lowCut = std::clamp<double>(parameters.lowCutHz, 20.0, sampleRate * 0.42);
            const auto highCut = std::clamp<double>(parameters.highCutHz, lowCut + 20.0, sampleRate * 0.46);
            const auto lowCoefficient = 1.0 - std::exp(-pi * 2.0 * lowCut / sampleRate);
            const auto highCoefficient = 1.0 - std::exp(-pi * 2.0 * highCut / sampleRate);
            preHighpassLow += lowCoefficient * (selected - preHighpassLow);
            const auto highPassed = selected - preHighpassLow;
            preLowpass += highCoefficient * (highPassed - preLowpass);

            const auto predelayMilliseconds = parameters.tempoSync
                ? synchronizedPredelay(parameters.predelayMs, parameters.tempoBpm)
                : parameters.predelayMs;
            const auto predelaySamples = std::min(
                static_cast<double>(predelay.size() - 2),
                predelayMilliseconds * sampleRate / 1000.0);
            predelay[predelayWrite] = static_cast<float>(preLowpass);
            const auto lateInput = readDelay(predelay, predelayWrite, predelaySamples);
            const auto roomSize = std::clamp<double>(parameters.roomSize, 0.0, 1.0);
            const auto diffusion = std::clamp<double>(parameters.diffusion, 0.0, 1.0);
            const auto sizeScale = 0.48 + roomSize * 1.52;
            const auto diffusionCoefficient = 0.12 + diffusion * 0.7;
            const auto diffuseA = allpass(lateInput, allpassA, allpassAWrite,
                (3.1 + roomSize * 8.7) * sampleRate / 1000.0, diffusionCoefficient);
            const auto diffuseB = allpass(diffuseA, allpassB, allpassBWrite,
                (1.7 + roomSize * 5.1) * sampleRate / 1000.0, diffusionCoefficient * 0.86);
            allpassAWrite = (allpassAWrite + 1) % allpassA.size();
            allpassBWrite = (allpassBWrite + 1) % allpassB.size();

            const auto decay = std::max(0.2, static_cast<double>(parameters.decaySeconds));
            const auto damping = std::clamp<double>(parameters.highDamping, 0.0, 1.0);
            const auto dampingCutoff = damping >= 0.995 ? sampleRate * 0.46 : 900.0 * std::pow(22.0, damping);
            const auto dampingCoefficient = 1.0 - std::exp(-pi * 2.0 * dampingCutoff / sampleRate);
            const auto crossover = std::max(80.0, static_cast<double>(parameters.bassCrossoverHz));
            const auto crossoverCoefficient = 1.0 - std::exp(-pi * 2.0 * crossover / sampleRate);
            const auto bassMultiplier = std::clamp<double>(parameters.bassMultiplier, 0.25, 2.0);
            modulationPhase += pi * 2.0 * std::max(0.05f, parameters.modulationRateHz) / sampleRate;
            if (modulationPhase >= pi * 2.0) modulationPhase -= pi * 2.0;

            double lateLeft = 0.0;
            double lateRight = 0.0;
            for (std::size_t index = 0; index < combs.size(); ++index)
            {
                auto& buffer = combs[index];
                const auto write = combWrites[index];
                const auto delayMs = baseDelays[index] * sizeScale;
                const auto modulation = std::sin(modulationPhase + index * 0.83)
                    * std::clamp<double>(parameters.modulationDepth, 0.0, 1.0) * 1.8;
                const auto delayed = readDelay(buffer, write, (delayMs + modulation) * sampleRate / 1000.0);
                dampingStates[index] += dampingCoefficient * (delayed - dampingStates[index]);
                const auto damped = dampingStates[index];
                bassStates[index] += crossoverCoefficient * (damped - bassStates[index]);
                const auto low = bassStates[index];
                const auto high = damped - low;
                const auto feedbackHigh = feedbackGain(delayMs, decay);
                const auto feedbackLow = feedbackGain(delayMs, decay * bassMultiplier);
                const auto feedback = std::clamp(high * feedbackHigh + low * feedbackLow, -0.995, 0.995);
                buffer[write] = static_cast<float>(diffuseB * (0.22 + diffusion * 0.12) + feedback);
                combWrites[index] = (write + 1) % buffer.size();
                const auto density = index < 2 ? 1.0 : 0.2 + diffusion * 0.8;
                const auto polarity = index % 4 < 2 ? 1.0 : -1.0;
                (index % 2 == 0 ? lateLeft : lateRight) += delayed * density * polarity;
            }
            lateLeft *= 0.28;
            lateRight *= 0.28;

            double earlyLeft = 0.0;
            double earlyRight = 0.0;
            for (std::size_t index = 0; index < earlyTaps.size(); ++index)
            {
                const auto tap = predelaySamples + earlyTaps[index] * sizeScale * sampleRate / 1000.0;
                const auto reflection = readDelay(predelay, predelayWrite, tap) * std::pow(0.72, static_cast<double>(index));
                (index % 2 == 0 ? earlyLeft : earlyRight) += reflection;
            }
            predelayWrite = (predelayWrite + 1) % predelay.size();

            auto wetLeft = earlyLeft * std::clamp<double>(parameters.earlyLevel, 0.0, 1.0) * 0.42
                + lateLeft * std::clamp<double>(parameters.wetLevel, 0.0, 1.0);
            auto wetRight = earlyRight * std::clamp<double>(parameters.earlyLevel, 0.0, 1.0) * 0.42
                + lateRight * std::clamp<double>(parameters.wetLevel, 0.0, 1.0);
            if (parameters.sideMode)
            {
                const auto side = (wetLeft - wetRight) * 0.5;
                wetLeft = side;
                wetRight = -side;
            }
            const auto wetMid = (wetLeft + wetRight) * 0.5;
            const auto wetSide = (wetLeft - wetRight) * 0.5;
            const auto width = std::pow(2.0, std::clamp<double>(parameters.stereoSeparation, -1.0, 1.0));
            const auto dry = std::clamp<double>(parameters.dryLevel, 0.0, 1.0);
            outputs[0][sample] = static_cast<float>(left * dry + wetMid + wetSide * width);
            if (channels > 1 && outputs[1] != nullptr)
                outputs[1][sample] = static_cast<float>(right * dry + wetMid - wetSide * width);
        }
    }

private:
    static double feedbackGain(double delayMs, double decaySeconds) noexcept
    {
        constexpr auto negativeThreeDbLog = -3.0 * 2.30258509299404568402 * 0.001;
        constexpr auto inverseLn2 = 1.44269504088896340736;
        constexpr auto ln2 = 0.69314718055994530942;
        const auto exponentInput = negativeThreeDbLog * delayMs / decaySeconds;
        const auto power = static_cast<int>(std::floor(exponentInput * inverseLn2));
        if (power <= -32) return 0.0;
        const auto remainder = exponentInput - static_cast<double>(power) * ln2;
        const auto polynomial = 1.0 + remainder * (1.0 + remainder * (0.5
            + remainder * (1.0 / 6.0 + remainder * (1.0 / 24.0 + remainder * (1.0 / 120.0)))));
        return std::ldexp(polynomial, power);
    }

    static double synchronizedPredelay(double milliseconds, double bpm) noexcept
    {
        constexpr std::array divisions { 0.0, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 4.0 };
        const auto index = std::clamp(static_cast<int>(std::lround(milliseconds / 500.0 * 7.0)), 0, 7);
        return divisions[static_cast<std::size_t>(index)] * 60.0 * 1000.0 / std::max(30.0, bpm);
    }

    static double readDelay(const std::vector<float>& buffer, std::size_t write, double delaySamples) noexcept
    {
        auto position = static_cast<double>(write) - std::clamp(delaySamples, 1.0, static_cast<double>(buffer.size() - 2));
        while (position < 0.0) position += static_cast<double>(buffer.size());
        if (position >= static_cast<double>(buffer.size())) position -= static_cast<double>(buffer.size());
        const auto first = static_cast<std::size_t>(std::floor(position));
        const auto second = first + 1 == buffer.size() ? 0 : first + 1;
        const auto fraction = position - std::floor(position);
        return buffer[first] + (buffer[second] - buffer[first]) * fraction;
    }

    static double allpass(double input, std::vector<float>& buffer, std::size_t write,
        double delaySamples, double coefficient) noexcept
    {
        const auto delayed = readDelay(buffer, write, delaySamples);
        buffer[write] = static_cast<float>(input + delayed * coefficient);
        return delayed - input * coefficient;
    }

    Parameters parameters;
    double sampleRate = 48000.0;
    std::size_t channels = 2;
    std::vector<float> predelay;
    std::array<std::vector<float>, 8> combs;
    std::array<std::size_t, 8> combWrites {};
    std::array<double, 8> dampingStates {};
    std::array<double, 8> bassStates {};
    std::vector<float> allpassA;
    std::vector<float> allpassB;
    std::size_t predelayWrite = 0;
    std::size_t allpassAWrite = 0;
    std::size_t allpassBWrite = 0;
    double preLowpass = 0.0;
    double preHighpassLow = 0.0;
    double modulationPhase = 0.0;
};
} // namespace gridline::reverb
