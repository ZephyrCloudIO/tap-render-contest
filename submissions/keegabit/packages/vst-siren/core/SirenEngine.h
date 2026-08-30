#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <span>

namespace siren
{
inline constexpr std::size_t wavetableSize = 2048;
inline constexpr std::size_t wavetableCount = 12;
inline constexpr std::size_t noiseTextureSize = 65536;
inline constexpr std::size_t maximumVoiceCount = 16;
inline constexpr std::size_t maximumUnisonVoiceCount = 16;

enum class NoteEventType
{
    noteOn,
    noteOff,
};

struct NoteEvent
{
    NoteEventType type;
    std::uint32_t sampleOffset;
    std::uint8_t note;
    float velocity;
};

struct SynthParameters
{
    float oscillatorAEnabled = 1.0f;
    float oscillatorBEnabled = 0.0f;
    float oscillatorAWavetable = 2.0f;
    float oscillatorBWavetable = 2.0f;
    float oscillatorAPosition = 1.0f;
    float oscillatorBPosition = 1.0f;
    float oscillatorALevel = 0.8f;
    float oscillatorBLevel = 0.0f;
    float oscillatorAOctave = 0.0f;
    float oscillatorBOctave = 0.0f;
    float oscillatorASemitone = 0.0f;
    float oscillatorBSemitone = 0.0f;
    float oscillatorAUnison = 1.0f;
    float oscillatorBUnison = 1.0f;
    float oscillatorADetune = 0.18f;
    float oscillatorBDetune = 0.27f;
    float subEnabled = 0.0f;
    float subWaveform = 0.0f;
    float subOctave = -1.0f;
    float subPan = 0.0f;
    float subLevel = 0.2f;
    float noiseEnabled = 0.0f;
    float noiseType = 0.0f;
    float noisePhase = 0.42f;
    float noiseRandom = 0.56f;
    float noisePitch = 0.0f;
    float noisePan = 0.0f;
    float noiseLevel = 0.08f;
    float filterEnabled = 0.0f;
    float filterType = 0.0f;
    float filterCutoff = 12400.0f;
    float filterResonance = 0.24f;
    float filterPan = 0.0f;
    float filterDrive = 0.08f;
    float filterBody = 0.12f;
    float filterMix = 1.0f;
    float filterRouteA = 1.0f;
    float filterRouteB = 1.0f;
    float filterRouteNoise = 0.0f;
    float filterRouteSub = 1.0f;
    float attackSeconds = 0.0005f;
    float decaySeconds = 1.0f;
    float sustainLevel = 1.0f;
    float releaseSeconds = 0.015f;
    float outputGainDecibels = -6.0f;
};

class WavetableBank
{
public:
    void initialise()
    {
        for (std::size_t table = 0; table < wavetableCount; ++table)
        {
            for (std::size_t index = 0; index < wavetableSize; ++index)
            {
                const auto phase = static_cast<double>(index) / static_cast<double>(wavetableSize);
                starts[table][index] = static_cast<float>(algorithmicSample(table, phase, 0.0));
                ends[table][index] = static_cast<float>(algorithmicSample(table, phase, 1.0));
            }
        }
    }

    [[nodiscard]] float sample(float phase, float position, float wavetable) const
    {
        const auto wrappedPhase = phase - std::floor(phase);
        const auto tablePosition = wrappedPhase * static_cast<float>(wavetableSize);
        const auto first = static_cast<std::size_t>(tablePosition) % wavetableSize;
        const auto second = (first + 1) % wavetableSize;
        const auto fraction = tablePosition - static_cast<float>(first);
        const auto selection = static_cast<std::size_t>(std::clamp(
            std::lround(wavetable), 0l, static_cast<long>(wavetableCount - 1)));
        const auto start = starts[selection][first]
            + ((starts[selection][second] - starts[selection][first]) * fraction);
        const auto end = ends[selection][first]
            + ((ends[selection][second] - ends[selection][first]) * fraction);
        return start + ((end - start) * std::clamp(position, 0.0f, 1.0f));
    }

private:
    [[nodiscard]] static double pulse(double phase, double width)
    {
        return phase < width ? 2.0 * (1.0 - width) : -2.0 * width;
    }

    [[nodiscard]] static double algorithmicSample(std::size_t table, double phase, double morph)
    {
        constexpr auto twoPi = 6.28318530717958647692;
        constexpr auto twoOverPi = 0.63661977236758134308;
        const auto sine = std::sin(twoPi * phase);
        const auto saw = std::fmod(phase + 0.5, 1.0) * 2.0 - 1.0;
        const auto triangle = twoOverPi * std::asin(sine);
        const auto square = phase < 0.5 ? 1.0 : -1.0;
        auto value = sine;
        switch (table)
        {
            case 0:
                value = sine + (saw - sine) * morph;
                break;
            case 1:
                value = (sine + std::sin(twoPi * phase * 2.0) * morph * 0.35)
                    / (1.0 + morph * 0.35);
                break;
            case 2:
            {
                const auto softSaw = sine * 0.65 + saw * 0.35;
                value = softSaw + (saw - softSaw) * morph;
                break;
            }
            case 3:
                value = triangle + (saw - triangle) * morph;
                break;
            case 4:
                value = pulse(phase, 0.5 - morph * 0.4);
                break;
            case 5:
            {
                const auto steps = 4.0 + std::round(morph * 20.0);
                value = std::round(sine * steps) / steps;
                break;
            }
            case 6:
                value = twoOverPi
                    * std::asin(std::sin(twoPi * phase * (1.0 + std::round(morph * 3.0))));
                break;
            case 7:
                value = square * (0.72 - morph * 0.24)
                    + std::sin(twoPi * phase * 3.0) * (0.28 + morph * 0.24);
                break;
            case 8:
                value = (sine + std::sin(twoPi * phase * 3.0) * (0.2 + morph * 0.22)
                             + std::sin(twoPi * phase * 5.0) * 0.14)
                    / (1.34 + morph * 0.22);
                break;
            case 9:
                value = (sine + std::sin(twoPi * phase * 4.0) * (0.2 + morph * 0.35)
                             + std::sin(twoPi * phase * 7.0) * 0.18)
                    / (1.38 + morph * 0.35);
                break;
            case 10:
                value = (sine + std::sin(twoPi * phase * 5.0) * (0.18 + morph * 0.42)
                             + std::sin(twoPi * phase * 8.0) * morph * 0.24)
                    / (1.18 + morph * 0.66);
                break;
            case 11:
            {
                const auto warpedPhase = phase + std::sin(twoPi * phase) * morph * 0.18;
                value = std::sin(twoPi * warpedPhase);
                break;
            }
            default:
                break;
        }
        return std::clamp(value, -1.0, 1.0);
    }

    std::array<std::array<float, wavetableSize>, wavetableCount> starts {};
    std::array<std::array<float, wavetableSize>, wavetableCount> ends {};
};

class NoiseTexture
{
public:
    NoiseTexture()
    {
        auto state = std::uint32_t { 0x9e3779b9u };
        auto slow = 0.0f;
        auto fast = 0.0f;
        for (auto& sample : samples)
        {
            state ^= state << 13u;
            state ^= state >> 17u;
            state ^= state << 5u;
            const auto white = static_cast<float>(state) / 2147483647.5f - 1.0f;
            slow += 0.012f * (white - slow);
            fast += 0.24f * (white - fast);
            sample = std::clamp((white - slow) * 0.72f + (fast - slow) * 0.38f, -1.0f, 1.0f);
        }
    }

    [[nodiscard]] float sample(float phase) const
    {
        const auto wrappedPhase = phase - std::floor(phase);
        const auto position = wrappedPhase * static_cast<float>(noiseTextureSize);
        const auto first = static_cast<std::size_t>(position) % noiseTextureSize;
        const auto second = (first + 1) % noiseTextureSize;
        const auto fraction = position - static_cast<float>(first);
        return samples[first] + (samples[second] - samples[first]) * fraction;
    }

private:
    std::array<float, noiseTextureSize> samples {};
};

class Envelope
{
public:
    void prepare(double newSampleRate) { sampleRate = newSampleRate; }

    void noteOn()
    {
        stage = Stage::attack;
        releaseStep = 0.0f;
    }

    void noteOff(float releaseSeconds)
    {
        if (stage == Stage::idle)
            return;
        stage = Stage::release;
        releaseStep = level / secondsToSamples(releaseSeconds);
    }

    [[nodiscard]] float next(const SynthParameters& parameters)
    {
        switch (stage)
        {
            case Stage::idle:
                return 0.0f;
            case Stage::attack:
                level += 1.0f / secondsToSamples(parameters.attackSeconds);
                if (level >= 1.0f)
                {
                    level = 1.0f;
                    stage = Stage::decay;
                }
                break;
            case Stage::decay:
            {
                const auto sustain = std::clamp(parameters.sustainLevel, 0.0f, 1.0f);
                level -= (1.0f - sustain) / secondsToSamples(parameters.decaySeconds);
                if (level <= sustain)
                {
                    level = sustain;
                    stage = Stage::sustain;
                }
                break;
            }
            case Stage::sustain:
                level = std::clamp(parameters.sustainLevel, 0.0f, 1.0f);
                break;
            case Stage::release:
                level -= releaseStep;
                if (level <= 0.0f)
                {
                    level = 0.0f;
                    stage = Stage::idle;
                }
                break;
        }
        return level;
    }

    [[nodiscard]] bool isActive() const { return stage != Stage::idle; }

    void reset()
    {
        stage = Stage::idle;
        level = 0.0f;
        releaseStep = 0.0f;
    }

private:
    enum class Stage
    {
        idle,
        attack,
        decay,
        sustain,
        release,
    };

    [[nodiscard]] float secondsToSamples(float seconds) const
    {
        return std::max(1.0f, seconds * static_cast<float>(sampleRate));
    }

    Stage stage = Stage::idle;
    double sampleRate = 48000.0;
    float level = 0.0f;
    float releaseStep = 0.0f;
};

struct OscillatorSample
{
    float oscillatorA = 0.0f;
    float oscillatorB = 0.0f;
    float sub = 0.0f;
    float noise = 0.0f;
};

class FourPoleLowPass
{
public:
    void prepare(double newSampleRate)
    {
        sampleRate = std::max(1.0, newSampleRate);
        reset();
    }

    void reset() { stages.fill(0.0f); }

    [[nodiscard]] float process(float input, const SynthParameters& parameters)
    {
        constexpr auto twoPi = 6.28318530717958647692;
        const auto maximumCutoff = static_cast<float>(sampleRate * 0.45);
        const auto cutoff = std::clamp(parameters.filterCutoff, 20.0f, maximumCutoff);
        const auto coefficient = static_cast<float>(
            1.0 - std::exp(-twoPi * static_cast<double>(cutoff) / sampleRate));
        const auto resonance = std::clamp(parameters.filterResonance, 0.0f, 1.0f) * 3.72f;
        const auto drive = 1.0f + std::clamp(parameters.filterDrive, 0.0f, 1.0f) * 8.0f;
        const auto driven = std::tanh((input - resonance * stages[3]) * drive)
            / std::tanh(drive);
        stages[0] += coefficient * (driven - stages[0]);
        stages[1] += coefficient * (stages[0] - stages[1]);
        stages[2] += coefficient * (stages[1] - stages[2]);
        stages[3] += coefficient * (stages[2] - stages[3]);
        const auto body = std::clamp(parameters.filterBody, 0.0f, 1.0f);
        const auto lowPass12 = stages[1];
        const auto lowPass24 = stages[3] + body * 0.24f * (stages[2] - stages[3]);
        const auto highPass12 = driven - lowPass12;
        const auto highPass24 = driven - lowPass24;
        const auto bandPass12 = (stages[1] - stages[3]) * (1.0f + body);
        const auto notch12 = driven - bandPass12;
        switch (std::clamp(static_cast<int>(std::round(parameters.filterType)), 0, 5))
        {
            case 0:
                return lowPass12;
            case 2:
                return highPass12;
            case 3:
                return highPass24;
            case 4:
                return bandPass12;
            case 5:
                return notch12;
            default:
                return lowPass24;
        }
    }

private:
    double sampleRate = 48000.0;
    std::array<float, 4> stages {};
};

class Voice
{
public:
    void prepare(double newSampleRate)
    {
        sampleRate = newSampleRate;
        envelope.prepare(newSampleRate);
        reset();
    }

    void start(
        std::uint8_t newNote,
        float newVelocity,
        std::uint64_t newAge,
        const SynthParameters& parameters)
    {
        note = newNote;
        velocity = std::clamp(newVelocity, 0.0f, 1.0f);
        age = newAge;
        baseFrequency = 440.0 * std::pow(2.0, (static_cast<double>(note) - 69.0) / 12.0);
        phasesA.fill(0.0f);
        phasesB.fill(0.0f);
        phaseSub = 0.0f;
        auto phaseSeed = (static_cast<std::uint32_t>(newNote) + 1u) * 0x9e3779b9u
            ^ static_cast<std::uint32_t>(newAge) * 0x7f4a7c15u;
        phaseSeed ^= phaseSeed << 13u;
        phaseSeed ^= phaseSeed >> 17u;
        phaseSeed ^= phaseSeed << 5u;
        const auto randomOffset = static_cast<float>(phaseSeed) / 4294967296.0f;
        phaseNoise = wrapPhase(
            std::clamp(parameters.noisePhase, 0.0f, 1.0f)
            + std::clamp(parameters.noiseRandom, 0.0f, 1.0f) * randomOffset);
        envelope.reset();
        envelope.noteOn();
    }

    void release(float releaseSeconds) { envelope.noteOff(releaseSeconds); }

    [[nodiscard]] OscillatorSample render(
        const WavetableBank& bank,
        const NoiseTexture& noiseTexture,
        const SynthParameters& parameters,
        const std::array<double, maximumUnisonVoiceCount>& oscillatorAPitchRatios,
        const std::array<double, maximumUnisonVoiceCount>& oscillatorBPitchRatios,
        std::size_t oscillatorAUnison,
        std::size_t oscillatorBUnison)
    {
        if (!envelope.isActive())
            return {};

        const auto oscillatorA = parameters.oscillatorAEnabled >= 0.5f
            ? renderOscillator(
                  bank,
                  phasesA,
                  oscillatorAPitchRatios,
                  oscillatorAUnison,
                  parameters.oscillatorAPosition,
                  parameters.oscillatorAWavetable,
                  parameters.oscillatorALevel)
            : 0.0f;
        const auto oscillatorB = parameters.oscillatorBEnabled >= 0.5f
            ? renderOscillator(
                  bank,
                  phasesB,
                  oscillatorBPitchRatios,
                  oscillatorBUnison,
                  parameters.oscillatorBPosition,
                  parameters.oscillatorBWavetable,
                  parameters.oscillatorBLevel)
            : 0.0f;
        const auto sub = parameters.subEnabled >= 0.5f
            ? renderSub(parameters.subWaveform, parameters.subOctave, parameters.subLevel)
            : 0.0f;
        const auto noise = parameters.noiseEnabled >= 0.5f
            ? renderNoise(noiseTexture, parameters.noiseType, parameters.noisePitch, parameters.noiseLevel)
            : 0.0f;

        const auto amplitude = velocity * envelope.next(parameters) * 0.5f;
        return {
            oscillatorA * amplitude,
            oscillatorB * amplitude,
            sub * amplitude,
            noise * amplitude,
        };
    }

    [[nodiscard]] bool isActive() const { return envelope.isActive(); }
    [[nodiscard]] std::uint8_t currentNote() const { return note; }
    [[nodiscard]] std::uint64_t startAge() const { return age; }

private:
    static float wrapPhase(float phase) { return phase - std::floor(phase); }

    [[nodiscard]] float renderOscillator(
        const WavetableBank& bank,
        std::array<float, maximumUnisonVoiceCount>& phases,
        const std::array<double, maximumUnisonVoiceCount>& pitchRatios,
        std::size_t unisonVoiceCount,
        float wavetablePosition,
        float wavetableSelection,
        float level)
    {
        auto summedSample = 0.0f;
        for (std::size_t index = 0; index < unisonVoiceCount; ++index)
        {
            summedSample += bank.sample(phases[index], wavetablePosition, wavetableSelection);
            const auto frequency = baseFrequency * pitchRatios[index];
            phases[index] = wrapPhase(
                phases[index] + static_cast<float>(frequency / sampleRate));
        }
        const auto normalization = 1.0f / std::sqrt(static_cast<float>(unisonVoiceCount));
        return summedSample * normalization * std::clamp(level, 0.0f, 1.0f);
    }

    [[nodiscard]] float renderSub(float waveform, float octave, float level)
    {
        constexpr auto twoPi = 6.28318530717958647692;
        const auto sine = static_cast<float>(std::sin(twoPi * static_cast<double>(phaseSub)));
        const auto selection = std::clamp(static_cast<int>(std::round(waveform)), 0, 5);
        auto sample = sine;
        switch (selection)
        {
            case 1:
            {
                const auto triangle = static_cast<float>((2.0 / 3.14159265358979323846) * std::asin(sine));
                sample = std::tanh(triangle * 1.8f) / std::tanh(1.8f);
                break;
            }
            case 2:
                sample = static_cast<float>((2.0 / 3.14159265358979323846) * std::asin(sine));
                break;
            case 3:
                sample = 1.0f - phaseSub * 2.0f;
                break;
            case 4:
                sample = phaseSub < 0.5f ? 1.0f : -1.0f;
                break;
            case 5:
                sample = phaseSub < 0.28f ? 1.0f : -1.0f;
                break;
            default:
                break;
        }
        const auto frequency = baseFrequency * std::pow(2.0, static_cast<double>(octave));
        phaseSub = wrapPhase(phaseSub + static_cast<float>(frequency / sampleRate));
        return sample * std::clamp(level, 0.0f, 1.0f);
    }

    [[nodiscard]] float renderNoise(const NoiseTexture& texture, float type, float pitch, float level)
    {
        constexpr auto twoPi = 6.28318530717958647692;
        const auto base = texture.sample(phaseNoise);
        const auto selection = std::clamp(static_cast<int>(std::round(type)), 0, 7);
        auto sample = base;
        const auto adjacent = 1.0f / static_cast<float>(noiseTextureSize);
        switch (selection)
        {
            case 1:
                sample = base * 0.62f + texture.sample(phaseNoise + adjacent) * 0.25f
                    + texture.sample(phaseNoise + adjacent * 2.0f) * 0.13f;
                break;
            case 2:
                sample = base * 0.68f + texture.sample(phaseNoise * 0.083f) * 0.32f;
                break;
            case 3:
                sample = std::tanh(base * 2.5f);
                break;
            case 4:
                sample = (base + texture.sample(phaseNoise + adjacent)
                              + texture.sample(phaseNoise + adjacent * 2.0f)
                              + texture.sample(phaseNoise + adjacent * 3.0f))
                    * 0.25f;
                break;
            case 5:
                sample = base * (std::sin(twoPi * static_cast<double>(phaseNoise) * 997.0) >= 0.0 ? 1.0f : -1.0f);
                break;
            case 6:
                sample = std::round(base * 6.0f) / 6.0f;
                break;
            case 7:
                sample = base * (0.7f + 0.3f * static_cast<float>(std::sin(twoPi * static_cast<double>(phaseNoise) * 137.0)));
                break;
            default:
                break;
        }
        const auto playbackRate = std::pow(2.0, static_cast<double>(pitch) / 12.0);
        phaseNoise = wrapPhase(
            phaseNoise + static_cast<float>(playbackRate / static_cast<double>(noiseTextureSize)));
        return sample * std::clamp(level, 0.0f, 1.0f);
    }

    void reset()
    {
        note = 0;
        velocity = 0.0f;
        age = 0;
        baseFrequency = 0.0;
        phasesA.fill(0.0f);
        phasesB.fill(0.0f);
        phaseSub = 0.0f;
        phaseNoise = 0.0f;
        envelope.reset();
    }

    Envelope envelope;
    double sampleRate = 48000.0;
    std::uint8_t note = 0;
    float velocity = 0.0f;
    std::uint64_t age = 0;
    double baseFrequency = 0.0;
    std::array<float, maximumUnisonVoiceCount> phasesA {};
    std::array<float, maximumUnisonVoiceCount> phasesB {};
    float phaseSub = 0.0f;
    float phaseNoise = 0.0f;
};

class SirenEngine
{
public:
    void prepare(double newSampleRate, std::uint32_t newMaximumBlockSize, std::uint32_t channelCount)
    {
        sampleRate = std::max(1.0, newSampleRate);
        maximumBlockSize = newMaximumBlockSize;
        outputChannelCount = std::clamp(channelCount, 1u, 2u);
        wavetableBank.initialise();
        noiseTexture = &sharedNoiseTexture();
        for (auto& voice : voices)
            voice.prepare(sampleRate);
        filter.prepare(sampleRate);
        noteAge = 0;
    }

    void setParameters(const SynthParameters& newParameters) { parameters = newParameters; }

    void process(float* left, float* right, std::uint32_t sampleCount, std::span<const NoteEvent> events)
    {
        if (left == nullptr || sampleCount > maximumBlockSize)
            return;

        std::size_t eventIndex = 0;
        const auto gain = std::pow(10.0f, parameters.outputGainDecibels / 20.0f);
        const auto oscillatorAUnison = unisonVoiceCount(parameters.oscillatorAUnison);
        const auto oscillatorBUnison = unisonVoiceCount(parameters.oscillatorBUnison);
        const auto oscillatorAPitchRatios = makePitchRatios(
            parameters.oscillatorAOctave * 12.0f + parameters.oscillatorASemitone,
            parameters.oscillatorADetune,
            oscillatorAUnison);
        const auto oscillatorBPitchRatios = makePitchRatios(
            parameters.oscillatorBOctave * 12.0f + parameters.oscillatorBSemitone,
            parameters.oscillatorBDetune,
            oscillatorBUnison);
        const auto filterEnabled = parameters.filterEnabled >= 0.5f;
        if (!filterEnabled)
            filter.reset();
        for (std::uint32_t sampleIndex = 0; sampleIndex < sampleCount; ++sampleIndex)
        {
            while (eventIndex < events.size() && events[eventIndex].sampleOffset == sampleIndex)
            {
                applyEvent(events[eventIndex]);
                ++eventIndex;
            }

            auto directLeft = 0.0f;
            auto directRight = 0.0f;
            auto filterInput = 0.0f;
            for (auto& voice : voices)
            {
                const auto source = voice.render(
                    wavetableBank,
                    *noiseTexture,
                    parameters,
                    oscillatorAPitchRatios,
                    oscillatorBPitchRatios,
                    oscillatorAUnison,
                    oscillatorBUnison);
                if (filterEnabled && parameters.filterRouteA >= 0.5f)
                    filterInput += source.oscillatorA;
                else
                {
                    directLeft += source.oscillatorA;
                    directRight += source.oscillatorA;
                }
                if (filterEnabled && parameters.filterRouteB >= 0.5f)
                    filterInput += source.oscillatorB;
                else
                {
                    directLeft += source.oscillatorB;
                    directRight += source.oscillatorB;
                }
                if (filterEnabled && parameters.filterRouteSub >= 0.5f)
                    filterInput += source.sub;
                else
                    addPanned(source.sub, parameters.subPan, directLeft, directRight);
                if (filterEnabled && parameters.filterRouteNoise >= 0.5f)
                    filterInput += source.noise;
                else
                    addPanned(source.noise, parameters.noisePan, directLeft, directRight);
            }
            auto leftSample = directLeft + filterInput;
            auto rightSample = directRight + filterInput;
            if (filterEnabled)
            {
                const auto mix = std::clamp(parameters.filterMix, 0.0f, 1.0f);
                const auto filtered = filter.process(filterInput, parameters);
                const auto dryFilter = filterInput * (1.0f - mix);
                if (outputChannelCount > 1)
                {
                    constexpr auto halfPi = 1.57079632679489661923f;
                    constexpr auto squareRootTwo = 1.4142135623730950488f;
                    const auto pan = std::clamp(parameters.filterPan, -1.0f, 1.0f);
                    const auto angle = (pan + 1.0f) * 0.5f * halfPi;
                    leftSample = directLeft + dryFilter + filtered * mix * std::cos(angle) * squareRootTwo;
                    rightSample = directRight + dryFilter + filtered * mix * std::sin(angle) * squareRootTwo;
                }
                else
                {
                    leftSample = directLeft + dryFilter + filtered * mix;
                    rightSample = leftSample;
                }
            }
            leftSample *= gain;
            rightSample *= gain;

            left[sampleIndex] = leftSample;
            if (outputChannelCount > 1 && right != nullptr)
                right[sampleIndex] = rightSample;
        }
    }

    [[nodiscard]] std::size_t activeVoiceCount() const
    {
        return static_cast<std::size_t>(std::count_if(
            voices.begin(), voices.end(), [](const auto& voice) { return voice.isActive(); }));
    }

private:
    [[nodiscard]] static const NoiseTexture& sharedNoiseTexture()
    {
        static const NoiseTexture texture;
        return texture;
    }

    void addPanned(float sample, float pan, float& left, float& right) const
    {
        if (outputChannelCount <= 1)
        {
            left += sample;
            right += sample;
            return;
        }
        constexpr auto halfPi = 1.57079632679489661923f;
        constexpr auto squareRootTwo = 1.4142135623730950488f;
        const auto angle = (std::clamp(pan, -1.0f, 1.0f) + 1.0f) * 0.5f * halfPi;
        left += sample * std::cos(angle) * squareRootTwo;
        right += sample * std::sin(angle) * squareRootTwo;
    }

    [[nodiscard]] static std::size_t unisonVoiceCount(float value)
    {
        return static_cast<std::size_t>(std::clamp(
            std::lround(value), 1l, static_cast<long>(maximumUnisonVoiceCount)));
    }

    [[nodiscard]] static std::array<double, maximumUnisonVoiceCount> makePitchRatios(
        float semitoneOffset,
        float detune,
        std::size_t unisonVoiceCount)
    {
        std::array<double, maximumUnisonVoiceCount> ratios {};
        const auto baseRatio = std::pow(2.0, static_cast<double>(semitoneOffset) / 12.0);
        const auto detuneCents = static_cast<double>(std::clamp(detune, 0.0f, 1.0f)) * 100.0;
        for (std::size_t index = 0; index < unisonVoiceCount; ++index)
        {
            const auto spread = unisonVoiceCount == 1
                ? 0.0
                : (static_cast<double>(index) / static_cast<double>(unisonVoiceCount - 1) * 2.0) - 1.0;
            ratios[index] = baseRatio * std::pow(2.0, (spread * detuneCents) / 1200.0);
        }
        return ratios;
    }

    void applyEvent(const NoteEvent& event)
    {
        if (event.type == NoteEventType::noteOff || event.velocity <= 0.0f)
        {
            for (auto& voice : voices)
                if (voice.isActive() && voice.currentNote() == event.note)
                    voice.release(parameters.releaseSeconds);
            return;
        }

        auto* selectedVoice = &voices.front();
        for (auto& voice : voices)
        {
            if (!voice.isActive())
            {
                selectedVoice = &voice;
                break;
            }
            if (voice.startAge() < selectedVoice->startAge())
                selectedVoice = &voice;
        }
        selectedVoice->start(event.note, event.velocity, ++noteAge, parameters);
    }

    WavetableBank wavetableBank;
    const NoiseTexture* noiseTexture = nullptr;
    FourPoleLowPass filter;
    std::array<Voice, maximumVoiceCount> voices;
    SynthParameters parameters;
    double sampleRate = 48000.0;
    std::uint32_t maximumBlockSize = 0;
    std::uint32_t outputChannelCount = 2;
    std::uint64_t noteAge = 0;
};
} // namespace siren
