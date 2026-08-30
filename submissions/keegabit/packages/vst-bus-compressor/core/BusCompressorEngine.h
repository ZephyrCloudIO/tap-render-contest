#pragma once

#include <algorithm>
#include <cmath>

namespace gridline::compressor {

class BusCompressorEngine {
public:
    void prepare(double sampleRate, int /*maxBlockSize*/, int channels) noexcept {
        sampleRate_ = std::max(1.0, sampleRate);
        channels_ = std::clamp(channels, 1, 2);
        reset();
    }

    void reset() noexcept { gainDb_ = 0.0f; }

    void setThreshold(float value) noexcept { threshold_ = std::clamp(value, -60.0f, 0.0f); }
    void setRatio(float value) noexcept { ratio_ = std::clamp(value, 0.4f, 30.0f); }
    void setMakeup(float value) noexcept { makeup_ = std::clamp(value, -30.0f, 30.0f); }
    void setSidechain(float value) noexcept { useExternalSidechain_ = value >= 0.5f; }
    void setAttack(float valueMs) noexcept { attackMs_ = std::clamp(valueMs, 0.0f, 400.0f); }
    void setRelease(float valueMs) noexcept { releaseMs_ = std::clamp(valueMs, 1.0f, 4000.0f); }
    void setType(float value) noexcept { type_ = std::clamp(static_cast<int>(std::lround(value)), 0, 7); }
    void setReportLatency(float value) noexcept { reportLatency_ = value >= 0.5f; }

    [[nodiscard]] float gainReductionDb() const noexcept { return std::max(0.0f, -gainDb_); }
    [[nodiscard]] int latencySamples() const noexcept { return 0; }
    [[nodiscard]] bool reportsLatency() const noexcept { return reportLatency_; }

    void process(float* const* channels, int channelCount, int sampleCount) noexcept {
        process(channels, channelCount, nullptr, 0, sampleCount);
    }

    void process(
        float* const* channels,
        int channelCount,
        float* const* sidechainChannels,
        int sidechainChannelCount,
        int sampleCount) noexcept {
        if (channels == nullptr || sampleCount <= 0) return;
        const auto activeChannels = std::min(channelCount, channels_);
        for (int sample = 0; sample < sampleCount; ++sample) {
            auto detector = 0.0f;
            if (useExternalSidechain_) {
                for (int channel = 0; channel < sidechainChannelCount; ++channel) {
                    const auto* data = sidechainChannels == nullptr ? nullptr : sidechainChannels[channel];
                    if (data != nullptr) detector = std::max(detector, std::abs(data[sample]));
                }
            } else {
                for (int channel = 0; channel < activeChannels; ++channel) {
                    const auto* data = channels[channel];
                    if (data != nullptr) detector = std::max(detector, std::abs(data[sample]));
                }
            }

            const auto inputDb = 20.0f * std::log10(std::max(1.0e-12f, detector));
            const auto targetGainDb = staticGainDb(inputDb);
            const auto engaging = std::abs(targetGainDb) > std::abs(gainDb_);
            auto timeMs = engaging ? attackMs_ : releaseMs_;
            if (!engaging && type_ >= 4) {
                timeMs *= 1.0f + std::min(36.0f, std::abs(gainDb_)) / 12.0f;
                if (type_ % 4 == 2) timeMs *= 1.35f;
            }
            const auto coefficient = timeMs <= 0.0f
                ? 0.0f
                : std::exp(-1.0f / (static_cast<float>(sampleRate_) * timeMs * 0.001f));
            gainDb_ = targetGainDb + coefficient * (gainDb_ - targetGainDb);
            if (!std::isfinite(gainDb_)) gainDb_ = 0.0f;

            const auto totalGain = std::pow(10.0f, (gainDb_ + makeup_) / 20.0f);
            auto peak = 0.0f;
            for (int channel = 0; channel < activeChannels; ++channel) {
                auto* data = channels[channel];
                if (data == nullptr) continue;
                auto value = data[sample] * totalGain;
                if (!std::isfinite(value)) value = 0.0f;
                data[sample] = value;
                peak = std::max(peak, std::abs(value));
            }
            if (peak > 1.0f) {
                const auto limiterGain = 1.0f / peak;
                for (int channel = 0; channel < activeChannels; ++channel) {
                    auto* data = channels[channel];
                    if (data != nullptr) data[sample] *= limiterGain;
                }
            }
        }
    }

private:
    [[nodiscard]] float staticGainDb(float inputDb) const noexcept {
        const auto kneeKind = type_ % 4;
        const auto kneeWidth = kneeKind == 0 ? 0.0f : kneeKind == 1 ? 6.0f : kneeKind == 2 ? 7.0f : 15.0f;
        const auto slope = 1.0f / ratio_ - 1.0f;
        const auto excess = inputDb - threshold_;
        if (kneeWidth == 0.0f) return excess > 0.0f ? slope * excess : 0.0f;
        const auto boundary = kneeWidth * 0.5f;
        if (excess <= -boundary) return 0.0f;
        if (excess < boundary) return slope * (excess + boundary) * (excess + boundary) / (2.0f * kneeWidth);
        if (kneeKind != 2) return slope * excess;
        const auto boundaryGain = slope * boundary;
        return boundaryGain + slope * 24.0f * (1.0f - std::exp(-(excess - boundary) / 24.0f));
    }

    double sampleRate_ = 48000.0;
    int channels_ = 2;
    float threshold_ = -18.0f;
    float ratio_ = 4.0f;
    float makeup_ = 0.0f;
    float attackMs_ = 10.0f;
    float releaseMs_ = 250.0f;
    float gainDb_ = 0.0f;
    int type_ = 1;
    bool useExternalSidechain_ = false;
    bool reportLatency_ = true;
};

} // namespace gridline::compressor
