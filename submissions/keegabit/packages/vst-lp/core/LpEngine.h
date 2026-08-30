#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>

namespace gridline::lp {

class LpEngine {
public:
    void prepare(double sampleRate, int /*maxBlockSize*/, int channels) noexcept {
        sampleRate_ = std::max(1.0, sampleRate);
        channels_ = std::clamp(channels, 1, static_cast<int>(states_.size()));
        reset();
        updateCoefficients();
    }

    void reset() noexcept {
        for (auto& state : states_) state = {};
    }

    void setCutoff(float cutoffHz) noexcept {
        cutoffHz_ = std::clamp(cutoffHz, 20.0f, 20000.0f);
        updateCoefficients();
    }

    void setResonance(float q) noexcept {
        resonance_ = std::clamp(q, 0.1f, 20.0f);
        updateCoefficients();
    }

    [[nodiscard]] float cutoff() const noexcept { return cutoffHz_; }
    [[nodiscard]] float resonance() const noexcept { return resonance_; }

    void process(float* const* channels, int channelCount, int sampleCount) noexcept {
        const auto activeChannels = std::min({ channelCount, channels_, static_cast<int>(states_.size()) });
        for (int channel = 0; channel < activeChannels; ++channel) {
            auto* samples = channels[channel];
            if (samples == nullptr) continue;
            auto& state = states_[static_cast<std::size_t>(channel)];
            for (int sample = 0; sample < sampleCount; ++sample) {
                const auto input = samples[sample];
                const auto high = (input - (k_ + g_) * state.ic1eq - state.ic2eq) * a1_;
                const auto band = g_ * high + state.ic1eq;
                const auto low = g_ * band + state.ic2eq;
                state.ic1eq = g_ * high + band;
                state.ic2eq = g_ * band + low;
                samples[sample] = low;
            }
        }
    }

private:
    struct State {
        float ic1eq = 0.0f;
        float ic2eq = 0.0f;
    };

    void updateCoefficients() noexcept {
        constexpr auto pi = 3.14159265358979323846;
        const auto maximumCutoff = static_cast<float>(sampleRate_ * 0.49);
        const auto cutoff = std::min(cutoffHz_, maximumCutoff);
        g_ = std::tan(static_cast<float>(pi) * cutoff / static_cast<float>(sampleRate_));
        k_ = 1.0f / resonance_;
        a1_ = 1.0f / (1.0f + g_ * (g_ + k_));
    }

    double sampleRate_ = 48000.0;
    int channels_ = 2;
    float cutoffHz_ = 8000.0f;
    float resonance_ = 0.70710678f;
    float g_ = 0.0f;
    float k_ = 0.0f;
    float a1_ = 1.0f;
    std::array<State, 2> states_ {};
};

} // namespace gridline::lp
