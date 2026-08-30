#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <string_view>

namespace gridline::fracture {

class FractureEngine {
public:
    void prepare(double sampleRate, int /*maximumBlockSize*/, int channels) noexcept {
        sampleRate_ = std::max(1.0, sampleRate);
        channels_ = std::clamp(channels, 1, 2);
        reset();
    }

    void reset() noexcept {
        crossoverOne_.fill(0);
        crossoverTwo_.fill(0);
        phase_.fill(0);
        memory_.fill(0);
        slew_.fill(0);
        noiseFilter_.fill(0);
        hold_.fill(0);
        counter_.fill(0);
        filter_.fill(0);
        compressorEnvelope_.fill(0);
        compressorGain_.fill(1);
        feedbackEnvelope_.fill(0);
        feedbackSample_.fill(0);
        dcInput_.fill(0);
        dcOutput_.fill(0);
        lastInput_.fill(0);
        for (std::size_t index = 0; index < noise_.size(); ++index) noise_[index] = 0x9e3779b9u ^ static_cast<std::uint32_t>((index + 1) * 2654435761u);
    }

    void setParameter(std::string_view id, float value) noexcept {
        if (id == "mode") mode_ = value >= 0.5f;
        else if (id == "band_count") bandCount_ = std::clamp(static_cast<int>(std::lround(value)), 1, 8);
        else if (id == "input_gain") inputGain_ = std::clamp(value, -40.0f, 12.0f);
        else if (id == "oversampling") oversampling_ = std::clamp(static_cast<int>(std::lround(value)), 0, 2);
        else if (id == "engine_mix") engineMix_ = std::clamp(value, 0.0f, 100.0f);
        else if (id == "filter_type") filterType_ = std::clamp(static_cast<int>(std::lround(value)), 0, 11);
        else if (id == "filter_cutoff") filterCutoff_ = std::clamp(value, 20.0f, 20000.0f);
        else if (id == "filter_resonance") filterResonance_ = std::clamp(value, 0.1f, 12.0f);
        else if (id == "compressor_enabled") compressorEnabled_ = value >= 0.5f;
        else if (id == "compressor_threshold") compressorThreshold_ = std::clamp(value, -60.0f, 0.0f);
        else if (id == "compressor_ratio") compressorRatio_ = std::clamp(value, 1.0f, 20.0f);
        else if (id == "compressor_attack") compressorAttack_ = std::clamp(value, 0.1f, 100.0f);
        else if (id == "compressor_release") compressorRelease_ = std::clamp(value, 10.0f, 1000.0f);
        else if (id == "compressor_makeup") compressorMakeup_ = std::clamp(value, 0.0f, 30.0f);
        else if (id == "sidechain_hpf") sidechainHpf_ = std::clamp(value, 20.0f, 1000.0f);
        else if (id == "feedback_amount") feedbackAmount_ = std::clamp(value, 0.0f, 95.0f);
        else if (id == "feedback_attack") feedbackAttack_ = std::clamp(value, 0.1f, 1000.0f);
        else if (id == "feedback_decay") feedbackDecay_ = std::clamp(value, 10.0f, 2000.0f);
        else if (id == "agc_enabled") agcEnabled_ = value >= 0.5f;
        else if (id == "dc_block") dcBlock_ = value >= 0.5f;
        else if (id == "bypass") bypass_ = value >= 0.5f;
        else if (id == "output_gain") outputGain_ = std::clamp(value, -60.0f, 12.0f);
        else if (id.starts_with("crossover_")) {
            const auto index = static_cast<int>(id.back() - '1');
            if (index >= 0 && index < 7) crossovers_[static_cast<std::size_t>(index)] = std::clamp(value, 60.0f, 20000.0f);
        } else if (id.starts_with("band_") && id.size() > 8) {
            const auto band = static_cast<int>(id[5] - '1');
            if (band < 0 || band >= 8) return;
            const auto suffix = id.substr(7);
            auto& settings = bands_[static_cast<std::size_t>(band)];
            if (suffix == "algorithm") settings.algorithm = std::clamp(static_cast<int>(std::lround(value)), 0, 37);
            else if (suffix == "control_a") settings.a = std::clamp(value / 100.0f, 0.0f, 1.0f);
            else if (suffix == "control_b") settings.b = std::clamp(value / 100.0f, 0.0f, 1.0f);
            else if (suffix == "control_c") settings.c = std::clamp(value / 100.0f, 0.0f, 1.0f);
            else if (suffix == "gain") settings.gain = std::clamp(value, -80.0f, 12.0f);
            else if (suffix == "mute") settings.mute = value >= 0.5f;
            else if (suffix == "solo") settings.solo = value >= 0.5f;
        }
    }

    void process(float* const* channels, int channelCount, int sampleCount) noexcept {
        const auto activeChannels = std::min({ channelCount, channels_, 2 });
        for (int sample = 0; sample < sampleCount; ++sample) {
            for (int channel = 0; channel < activeChannels; ++channel) {
                if (channels[channel] == nullptr) continue;
                const auto dry = channels[channel][sample];
                if (bypass_) {
                    channels[channel][sample] = dry;
                    continue;
                }
                const auto factor = oversampling_ == 0 ? 1 : oversampling_ == 1 ? 2 : 4;
                const auto effectiveRate = sampleRate_ * factor;
                const auto envelopeTarget = std::min(1.0f, std::abs(dry) * 4.0f);
                const auto envelopeTime = envelopeTarget > feedbackEnvelope_[channel] ? feedbackAttack_ : feedbackDecay_;
                const auto envelopeCoefficient = 1.0 - std::exp(-1.0 / (std::max(0.1f, envelopeTime) * 0.001 * sampleRate_));
                feedbackEnvelope_[channel] += envelopeCoefficient * (envelopeTarget - feedbackEnvelope_[channel]);
                const auto feedback = feedbackSample_[channel] * feedbackAmount_ * 0.01f * feedbackEnvelope_[channel];
                double accumulated = 0;
                for (int step = 0; step < factor; ++step) {
                    const auto fraction = static_cast<float>(step + 1) / factor;
                    const auto interpolated = lastInput_[channel] + (dry - lastInput_[channel]) * fraction;
                    auto wet = processEngines(interpolated * dbToGain(inputGain_) + feedback, channel, effectiveRate);
                    wet = outputFilter(wet, channel, effectiveRate);
                    wet = compress(wet, channel, effectiveRate);
                    accumulated += wet;
                }
                lastInput_[channel] = dry;
                auto wet = static_cast<float>(accumulated / factor) * dbToGain(outputGain_);
                if (agcEnabled_) wet *= std::clamp(std::abs(dry) / std::max(0.01f, std::abs(wet)), 0.125f, 8.0f);
                if (dcBlock_) {
                    const auto blocked = wet - dcInput_[channel] + 0.995f * dcOutput_[channel];
                    dcInput_[channel] = wet;
                    dcOutput_[channel] = blocked;
                    wet = blocked;
                }
                if (!std::isfinite(wet)) wet = 0;
                wet = std::clamp(wet, -32.0f, 32.0f);
                feedbackSample_[channel] = wet;
                channels[channel][sample] = wet;
            }
        }
    }

private:
    struct BandSettings {
        int algorithm = 0;
        float a = 0.42f;
        float b = 0.5f;
        float c = 0.5f;
        float gain = 0;
        bool mute = false;
        bool solo = false;
    };

    static float dbToGain(float value) noexcept { return std::pow(10.0f, value / 20.0f); }

    float random(int index) noexcept {
        auto value = noise_[static_cast<std::size_t>(index)];
        value ^= value << 13;
        value ^= value >> 17;
        value ^= value << 5;
        noise_[static_cast<std::size_t>(index)] = value;
        return static_cast<float>(value) / static_cast<float>(UINT32_MAX) * 2.0f - 1.0f;
    }

    float shape(int algorithm, float input, const BandSettings& settings, int band, int channel, double rate) noexcept {
        constexpr auto pi = 3.14159265358979323846f;
        const auto index = band * 2 + channel;
        const auto x = std::clamp(input, -8.0f, 8.0f);
        const auto drive = 1.0f + settings.a * settings.a * 99.0f;
        const auto offset = settings.b * 2.0f - 1.0f;
        auto output = x;
        switch (algorithm) {
            case 0: return x;
            case 1: output = std::copysign(1.0f - std::exp(-std::abs(x) * (1.0f + settings.a * 18.0f)), x); break;
            case 2: output = std::tanh(x * (1.0f + settings.a * 12.0f)); break;
            case 3: output = std::clamp(x * drive - x * x * x * settings.a, -1.2f, 1.2f); break;
            case 4: output = std::clamp(x * (1.0f + settings.a * 9.0f), -(0.01f + settings.b * 1.49f), 0.01f + settings.c * 1.49f); break;
            case 5: output = std::sin(x * (1.0f + settings.a * 38.0f)); break;
            case 6: {
                const auto interval = 1 + static_cast<int>(settings.a * settings.a * 96);
                if (counter_[index]-- <= 0) { hold_[index] = x; counter_[index] = interval; }
                const auto steps = 1 << std::max(1, static_cast<int>(16 - settings.b * 15));
                output = std::round(hold_[index] * steps) / steps;
                if (random(index) > 1.0f - settings.c * 0.2f) output *= -1;
                break;
            }
            case 7: phase_[index] = std::fmod(phase_[index] + 2 * pi * (40 + settings.b * 800) / rate, 2 * pi); output = x * ((1 - settings.a) + settings.a * std::sin(phase_[index])); break;
            case 8: output = x * (1 - settings.a) + x * random(index) * settings.a; break;
            case 9: output = x * settings.a + std::max(0.0f, x) * settings.b + std::abs(x) * (settings.c * 2 - 1); break;
            case 10: output = x + std::sin(x * (1 + settings.b * 34)) * settings.a; break;
            case 11: output = std::tanh((x * (1 - std::abs(offset)) + std::copysign(std::abs(x), offset) * std::abs(offset)) * (1 + settings.a * 8)); break;
            case 12: output = x * (1 - settings.c) + (std::tanh(x * (1 + settings.a * 9) + settings.b * .22f) - std::tanh(settings.b * .22f)) * settings.c; break;
            case 13: output = std::abs(x) < settings.a ? -hold_[index] * (0.25f + settings.c * 1.75f) : (hold_[index] = x); break;
            case 14: output = std::tanh(x * drive); break;
            case 15: output = std::tanh(x * drive + offset * .8f) - std::tanh(offset * .8f); break;
            case 16: output = std::atan(x * drive) / std::atan(drive); break;
            case 17: output = x * drive / (1 + settings.b * x * x * drive * drive * 3); break;
            case 18: output = x * drive / (std::abs(x * drive) + .05f + settings.b * 1.95f); break;
            case 19: output = std::sin(x * drive); break;
            case 20: output = std::copysign(std::pow(std::atan(std::pow(std::abs(x * drive), 1 + settings.b * 19)), 1.0f / (1 + settings.b * 19)), x); break;
            case 21: { const auto driven = x * (1 + settings.a * 47); output = driven * (std::abs(driven) + 1) / (driven * driven + 1.15f * std::abs(driven) + 1); break; }
            case 22: output = std::clamp(std::atan(x * (1 + settings.a * 36)) * .86f, -.82f, .82f); break;
            case 23: { const auto driven = std::clamp(x * (1 + settings.a * 10), -1.0f, 1.0f); output = driven - driven * driven * driven / 3; break; }
            case 24: { const auto driven = std::clamp(x * drive + offset, -1.5f, 1.5f); output = driven - driven * driven * driven / 3 - (offset - offset * offset * offset / 3); break; }
            case 25: { auto folded = std::fmod(x * (1 + settings.a * 20) + offset + 5, 4.0f) - 1; output = folded > 1 ? 2 - folded : folded; break; }
            case 26: { const auto order = 2 + static_cast<int>(settings.a * 5); const auto driven = std::clamp(x * (1 + settings.b * 8), -1.0f, 1.0f); float t0 = 1, t1 = driven; for (int n = 2; n <= order; ++n) { const auto next = 2 * driven * t1 - t0; t0 = t1; t1 = next; } output = t1; break; }
            case 27: { const auto maximum = 32767; const auto integer = static_cast<int>(std::clamp(x, -1.0f, 1.0f) * maximum); const auto mask = static_cast<int>(settings.b * maximum); const auto operation = std::min(2, static_cast<int>(settings.a * 3)); output = static_cast<float>(operation == 0 ? integer ^ mask : operation == 1 ? integer & mask : integer | mask) / maximum; break; }
            case 28: { const auto limit = .000001f + (x >= slew_[index] ? settings.a * settings.a : settings.b * settings.b) * .08f; slew_[index] += std::clamp(x - slew_[index], -limit, limit); output = slew_[index]; break; }
            case 29: phase_[index] = std::fmod(phase_[index] + (20 + settings.a * settings.a * 4000) / rate, 1.0); output = phase_[index] > settings.b + x * .25f ? x : -x; break;
            case 30: output = x >= 0 ? std::tanh(x * drive / (.25f + (1 - settings.b) * .75f)) : std::tanh(x * drive / (.25f + settings.b * .75f)); break;
            case 31: output = std::sin(x * (1 + settings.a * 30) + memory_[index] * settings.b * 4); memory_[index] = output; break;
            case 32: { auto value = x; const auto iterations = 1 + static_cast<int>(settings.a * 9); for (int n = 0; n < iterations; ++n) { value = value * value + x; if (value * value > 4 + settings.b * 28) break; } output = std::tanh(value); break; }
            case 33: output = std::abs(x) < settings.a && random(index) > 1 - settings.b * settings.b ? 0 : x; break;
            case 34: output = std::copysign(std::pow(std::abs(x), .2f + (x >= 0 ? settings.a : settings.b) * 4.8f), x); break;
            case 35: { const auto p = std::asin(std::clamp(x, -1.0f, 1.0f)); output = std::sin(p + settings.a * 3 * std::sin(p * 2 + memory_[index] * settings.b)); memory_[index] = output; break; }
            case 36: { const auto interval = 1 + static_cast<int>((1 - settings.b) * 4000); if (counter_[index]-- <= 0) { hold_[index] = x; counter_[index] = interval; } output = hold_[index] * (1 - settings.c * .8f); break; }
            case 37: { const auto alpha = 1 - std::exp(-2 * pi * (200 * std::pow(75.0f, settings.a)) / rate); const auto noise = random(index); noiseFilter_[index] += alpha * (noise - noiseFilter_[index]); output = x + (noise - noiseFilter_[index]) * settings.b * std::min(1.0f, std::abs(x) * 3); break; }
        }
        return std::isfinite(output) ? std::clamp(output, -16.0f, 16.0f) : 0.0f;
    }

    float processEngines(float input, int channel, double rate) noexcept {
        const auto mix = engineMix_ * .01f;
        const auto hasSolo = std::any_of(bands_.begin(), bands_.begin() + bandCount_, [](const auto& band) { return band.solo; });
        if (mode_) {
            auto processed = input;
            for (int band = 0; band < bandCount_; ++band) {
                const auto& settings = bands_[band];
                if (settings.mute || (hasSolo && !settings.solo)) continue;
                processed = shape(settings.algorithm, processed, settings, band, channel, rate) * dbToGain(settings.gain);
            }
            return input + (processed - input) * mix;
        }
        auto remainder = input;
        auto sum = 0.0f;
        auto previous = 40.0f;
        for (int band = 0; band < bandCount_; ++band) {
            auto clean = remainder;
            if (band < bandCount_ - 1) {
                const auto cutoff = std::min(static_cast<float>(rate * .45), std::max(previous * 1.06f, crossovers_[band]));
                previous = cutoff;
                const auto alpha = 1 - std::exp(-6.28318530718f * cutoff / rate);
                const auto state = band * 2 + channel;
                crossoverOne_[state] += alpha * (remainder - crossoverOne_[state]);
                crossoverTwo_[state] += alpha * (crossoverOne_[state] - crossoverTwo_[state]);
                clean = crossoverTwo_[state];
                remainder -= clean;
            }
            const auto& settings = bands_[band];
            if (settings.mute || (hasSolo && !settings.solo)) continue;
            const auto shaped = shape(settings.algorithm, clean, settings, band, channel, rate);
            sum += (clean + (shaped - clean) * mix) * dbToGain(settings.gain);
        }
        return sum;
    }

    float outputFilter(float input, int channel, double rate) noexcept {
        if (filterType_ == 0) return input;
        const auto cutoff = std::clamp(filterCutoff_, 20.0f, static_cast<float>(rate * .45));
        const auto alpha = 1 - std::exp(-6.28318530718f * cutoff / rate);
        const auto base = channel * 6;
        filter_[base] += alpha * (input - filter_[base]);
        filter_[base + 1] += alpha * (filter_[base] - filter_[base + 1]);
        filter_[base + 2] += alpha * (filter_[base + 1] - filter_[base + 2]);
        filter_[base + 3] += alpha * (filter_[base + 2] - filter_[base + 3]);
        const auto low2 = filter_[base + 1], low4 = filter_[base + 3];
        const auto high2 = input - low2, high4 = input - low4;
        const auto band2 = filter_[base] - low2, band4 = filter_[base + 1] - low4;
        const auto resonance = std::clamp((filterResonance_ - .1f) / 12.7f, 0.0f, .94f);
        switch (filterType_) {
            case 1: return low2; case 2: return low4; case 3: return high2; case 4: return high4;
            case 5: return band2 * 2; case 6: return band4 * 2.6f; case 7: return input - band2 * 2;
            case 8: return std::tanh(low4 * (1 + resonance * 2)); case 9: return std::tanh(high4 * (1 + resonance * 2));
            case 10: return std::tanh(band4 * 3.2f) + band2 * .35f; case 11: return low4 + band2 * (1.2f + resonance * 2.4f);
            default: return input;
        }
    }

    float compress(float input, int channel, double rate) noexcept {
        if (!compressorEnabled_) return input;
        const auto detector = std::abs(input);
        const auto attack = std::max(.0001f, compressorAttack_ * .001f);
        const auto release = std::max(.001f, compressorRelease_ * .001f);
        const auto coefficient = 1 - std::exp(-1 / ((detector > compressorEnvelope_[channel] ? attack : release) * rate));
        compressorEnvelope_[channel] += coefficient * (detector - compressorEnvelope_[channel]);
        const auto level = 20 * std::log10(std::max(1e-9f, compressorEnvelope_[channel]));
        const auto reduction = level > compressorThreshold_ ? compressorThreshold_ + (level - compressorThreshold_) / compressorRatio_ - level : 0;
        const auto target = dbToGain(reduction + compressorMakeup_);
        compressorGain_[channel] += coefficient * (target - compressorGain_[channel]);
        return input * compressorGain_[channel];
    }

    double sampleRate_ = 48000;
    int channels_ = 2;
    bool mode_ = false;
    int bandCount_ = 4;
    float inputGain_ = 0;
    int oversampling_ = 1;
    float engineMix_ = 100;
    int filterType_ = 0;
    float filterCutoff_ = 12000, filterResonance_ = .71f;
    bool compressorEnabled_ = true;
    float compressorThreshold_ = -18, compressorRatio_ = 4, compressorAttack_ = 8, compressorRelease_ = 120, compressorMakeup_ = 3, sidechainHpf_ = 90;
    float feedbackAmount_ = 0, feedbackAttack_ = 20, feedbackDecay_ = 350;
    bool agcEnabled_ = false, dcBlock_ = true, bypass_ = false;
    float outputGain_ = -3;
    std::array<float, 7> crossovers_ { 120, 350, 900, 2200, 5200, 10000, 16000 };
    std::array<BandSettings, 8> bands_ {{ {2}, {16}, {25}, {6}, {14}, {30}, {37}, {19} }};
    std::array<float, 14> crossoverOne_ {}, crossoverTwo_ {};
    std::array<double, 16> phase_ {};
    std::array<float, 16> memory_ {}, slew_ {}, noiseFilter_ {}, hold_ {};
    std::array<int, 16> counter_ {};
    std::array<std::uint32_t, 16> noise_ {};
    std::array<float, 12> filter_ {};
    std::array<float, 2> compressorEnvelope_ {}, compressorGain_ {}, feedbackEnvelope_ {}, feedbackSample_ {}, dcInput_ {}, dcOutput_ {}, lastInput_ {};
};

} // namespace gridline::fracture
