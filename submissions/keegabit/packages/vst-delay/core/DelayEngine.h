#pragma once

#include "ParameterSchema.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <vector>

namespace gridline::delay {

class DelayEngine {
public:
    static constexpr double maximumDelaySeconds = 8.5;
    static constexpr double recentFloatDelaySeconds = 4.25;

    void prepare(double sampleRate, int /*maxBlockSize*/, int channels) {
        sampleRate_ = std::max(1.0, sampleRate);
        channels_ = std::clamp(channels, 1, 2);
        const auto archiveCapacity = static_cast<std::size_t>(std::ceil(maximumDelaySeconds * sampleRate_)) + 2;
        const auto recentCapacity = static_cast<std::size_t>(std::ceil(recentFloatDelaySeconds * sampleRate_)) + 2;
        for (auto& line : archiveDelayLines_) line.assign(archiveCapacity, std::int16_t { 0 });
        for (auto& line : recentDelayLines_) line.assign(recentCapacity, 0.0f);
        writeIndex_ = 0;
        recentWriteIndex_ = 0;
        filterState_.fill(0.0f);
        updateFilterCoefficient();
    }

    void reset() noexcept {
        for (auto& line : archiveDelayLines_)
            std::fill(line.begin(), line.end(), std::int16_t { 0 });
        for (auto& line : recentDelayLines_) std::fill(line.begin(), line.end(), 0.0f);
        writeIndex_ = 0;
        recentWriteIndex_ = 0;
        filterState_.fill(0.0f);
    }

    [[nodiscard]] std::size_t allocatedDelayBytes() const noexcept {
        return archiveDelayLines_[0].size() * archiveDelayLines_.size() * sizeof(std::int16_t)
            + recentDelayLines_[0].size() * recentDelayLines_.size() * sizeof(float);
    }

    void setTempo(double bpm) noexcept { bpm_ = std::clamp(bpm, 30.0, 300.0); }
    void setInputPan(float value) noexcept { inputPan_ = std::clamp(value, -1.0f, 1.0f); }
    void setInputVolume(float value) noexcept { inputVolume_ = std::clamp(value, 0.0f, 1.0f); }
    void setFeedbackMode(FeedbackMode value) noexcept { feedbackMode_ = value; }
    void setFeedbackVolume(float value) noexcept { feedbackVolume_ = std::clamp(value, 0.0f, 1.0f); }
    void setFeedbackCutoff(float value) noexcept {
        feedbackCutoff_ = std::clamp(value, 20.0f, 20000.0f);
        updateFilterCoefficient();
    }
    void setTimeSteps(float value) noexcept { timeSteps_ = std::clamp(value, 1.0f / 48.0f, 16.0f); }
    void setOffsetMs(float value) noexcept { offsetMs_ = std::clamp(value, -500.0f, 500.0f); }
    void setDryVolume(float value) noexcept { dryVolume_ = std::clamp(value, 0.0f, 1.0f); }

    void process(float* const* audio, int channelCount, int sampleCount) noexcept {
        if (archiveDelayLines_[0].empty() || audio == nullptr || channelCount < 1) return;
        const auto baseDelay = timeSteps_ * 15.0 / bpm_;
        const auto offsetSeconds = static_cast<double>(offsetMs_) * 0.001;
        const std::array delaySamples {
            secondsToSamples(baseDelay + std::max(0.0, -offsetSeconds)),
            secondsToSamples(baseDelay + std::max(0.0, offsetSeconds)),
        };
        const auto leftPan = inputPan_ > 0.0f ? 1.0f - inputPan_ : 1.0f;
        const auto rightPan = inputPan_ < 0.0f ? 1.0f + inputPan_ : 1.0f;
        const auto feedbackGain = feedbackVolume_;

        for (int sample = 0; sample < sampleCount; ++sample) {
            const auto leftInput = audio[0][sample] * inputVolume_ * leftPan;
            const auto rightSource = channelCount > 1 && audio[1] != nullptr ? audio[1][sample] : audio[0][sample];
            const auto rightInput = rightSource * inputVolume_ * rightPan;
            const auto leftDelayed = lowPass(0, read(0, delaySamples[0]));
            const auto rightDelayed = lowPass(1, read(1, delaySamples[1]));

            auto leftFeedback = leftDelayed * feedbackGain;
            auto rightFeedback = rightDelayed * feedbackGain;
            if (feedbackMode_ == FeedbackMode::pingPong) std::swap(leftFeedback, rightFeedback);

            const auto invertStereo = feedbackMode_ != FeedbackMode::normal;
            const auto leftDelayInput = invertStereo ? rightInput : leftInput;
            const auto rightDelayInput = invertStereo ? leftInput : rightInput;

            write(0, leftDelayInput + leftFeedback);
            write(1, rightDelayInput + rightFeedback);
            audio[0][sample] = leftInput * dryVolume_ + leftDelayed * feedbackVolume_;
            if (channelCount > 1 && audio[1] != nullptr) audio[1][sample] = rightInput * dryVolume_ + rightDelayed * feedbackVolume_;
            if (++writeIndex_ == archiveDelayLines_[0].size()) writeIndex_ = 0;
            if (++recentWriteIndex_ == recentDelayLines_[0].size()) recentWriteIndex_ = 0;
        }
    }

private:
    [[nodiscard]] double secondsToSamples(double seconds) const noexcept {
        const auto maximum = static_cast<double>(archiveDelayLines_[0].size() - 2);
        return std::clamp(seconds * sampleRate_, 1.0, maximum);
    }

    [[nodiscard]] float read(std::size_t channel, double delaySamples) const noexcept {
        if (delaySamples <= static_cast<double>(recentDelayLines_[channel].size() - 2))
            return readRecent(channel, delaySamples);
        const auto& line = archiveDelayLines_[channel];
        const auto capacity = line.size();
        auto position = static_cast<double>(writeIndex_) - delaySamples;
        while (position < 0.0) position += static_cast<double>(capacity);
        if (position >= static_cast<double>(capacity)) position -= static_cast<double>(capacity);
        const auto first = static_cast<std::size_t>(position);
        const auto second = first + 1 == capacity ? 0 : first + 1;
        const auto fraction = static_cast<float>(position - std::floor(position));
        const auto firstValue = static_cast<float>(line[first]) * archiveInverseScale;
        const auto secondValue = static_cast<float>(line[second]) * archiveInverseScale;
        return firstValue + (secondValue - firstValue) * fraction;
    }

    [[nodiscard]] float readRecent(std::size_t channel, double delaySamples) const noexcept {
        const auto& line = recentDelayLines_[channel];
        const auto capacity = line.size();
        auto position = static_cast<double>(recentWriteIndex_) - delaySamples;
        while (position < 0.0) position += static_cast<double>(capacity);
        if (position >= static_cast<double>(capacity)) position -= static_cast<double>(capacity);
        const auto first = static_cast<std::size_t>(position);
        const auto second = first + 1 == capacity ? 0 : first + 1;
        const auto fraction = static_cast<float>(position - std::floor(position));
        return line[first] + (line[second] - line[first]) * fraction;
    }

    void write(std::size_t channel, float value) noexcept {
        recentDelayLines_[channel][recentWriteIndex_] = value;
        const auto scaled = std::clamp(value, -archiveMaximum, archiveMaximum) * archiveScale;
        const auto rounded = static_cast<int>(scaled + (scaled >= 0.0f ? 0.5f : -0.5f));
        archiveDelayLines_[channel][writeIndex_] = static_cast<std::int16_t>(rounded);
    }

    float lowPass(std::size_t channel, float input) noexcept {
        filterState_[channel] += filterCoefficient_ * (input - filterState_[channel]);
        return filterState_[channel];
    }

    void updateFilterCoefficient() noexcept {
        constexpr auto twoPi = 6.28318530717958647692;
        if (feedbackCutoff_ >= 20000.0f) {
            filterCoefficient_ = 1.0f;
            return;
        }
        const auto cutoff = std::min(feedbackCutoff_, static_cast<float>(sampleRate_ * 0.49));
        filterCoefficient_ = 1.0f - std::exp(static_cast<float>(-twoPi * cutoff / sampleRate_));
    }

    double sampleRate_ = 48000.0;
    double bpm_ = 120.0;
    int channels_ = 2;
    float inputPan_ = 0.0f;
    float inputVolume_ = 1.0f;
    FeedbackMode feedbackMode_ = FeedbackMode::normal;
    float feedbackVolume_ = 0.35f;
    float feedbackCutoff_ = 6500.0f;
    float timeSteps_ = 4.0f;
    float offsetMs_ = 0.0f;
    float dryVolume_ = 1.0f;
    float filterCoefficient_ = 1.0f;
    static constexpr float archiveScale = 16384.0f;
    static constexpr float archiveInverseScale = 1.0f / archiveScale;
    static constexpr float archiveMaximum = 32767.0f / archiveScale;
    std::array<std::vector<std::int16_t>, 2> archiveDelayLines_;
    std::array<std::vector<float>, 2> recentDelayLines_;
    std::array<float, 2> filterState_ {};
    std::size_t writeIndex_ = 0;
    std::size_t recentWriteIndex_ = 0;
};

} // namespace gridline::delay
