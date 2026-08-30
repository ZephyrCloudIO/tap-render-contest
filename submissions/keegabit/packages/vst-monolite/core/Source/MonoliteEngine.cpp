#include "MonoliteEngine.h"

#include <algorithm>
#include <cmath>

namespace monolite {
namespace {
constexpr float pi = 3.14159265358979323846f;

float finiteClamp(float value, float minimum, float maximum, float fallback) noexcept {
    return std::isfinite(value) ? std::clamp(value, minimum, maximum) : fallback;
}

double wrapPhase(double phase) noexcept {
    return phase - std::floor(phase);
}

float polyBlep(double phase, double increment) noexcept {
    if (increment <= 0.0) return 0.0f;
    if (phase < increment) {
        const auto x = static_cast<float>(phase / increment);
        return x + x - x * x - 1.0f;
    }
    if (phase > 1.0 - increment) {
        const auto x = static_cast<float>((phase - 1.0) / increment);
        return x * x + x + x + 1.0f;
    }
    return 0.0f;
}
} // namespace

void MonoliteEngine::prepare(double sampleRate, int maximumBlockSize, int outputChannels) noexcept {
    sampleRate_ = std::clamp(sampleRate, 8000.0, 384000.0);
    maximumBlockSize_ = std::max(1, maximumBlockSize);
    preparedOutputChannels_ = std::clamp(outputChannels, 1, 2);
    reset();
}

void MonoliteEngine::reset() noexcept {
    voices_.fill({});
    ageCounter_ = 0;
}

void MonoliteEngine::setState(const State& state) noexcept {
    setParameters(state.parameters);
}

State MonoliteEngine::getState() const noexcept {
    return state_;
}

void MonoliteEngine::setParameters(const Parameters& parameters) noexcept {
    state_.schemaVersion = State::currentSchemaVersion;
    state_.parameters.waveform = parameters.waveform <= Waveform::triangle ? parameters.waveform : Waveform::sawtooth;
    state_.parameters.attackSeconds = finiteClamp(parameters.attackSeconds, 0.0f, 30.0f, 0.02f);
    state_.parameters.decaySeconds = finiteClamp(parameters.decaySeconds, 0.0f, 30.0f, 0.12f);
    state_.parameters.sustain = finiteClamp(parameters.sustain, 0.0f, 1.0f, 0.65f);
    state_.parameters.releaseSeconds = finiteClamp(parameters.releaseSeconds, 0.0f, 60.0f, 0.28f);
    state_.parameters.cutoffHz = finiteClamp(parameters.cutoffHz, 20.0f, 40000.0f, 3400.0f);
    state_.parameters.resonanceQ = finiteClamp(parameters.resonanceQ, 0.1f, 24.0f, 1.2f);
    state_.parameters.outputGain = finiteClamp(parameters.outputGain, 0.0f, 1.0f, 0.3f);
}

const Parameters& MonoliteEngine::parameters() const noexcept {
    return state_.parameters;
}

int MonoliteEngine::activeVoiceCount() const noexcept {
    return static_cast<int>(std::count_if(voices_.begin(), voices_.end(), [](const auto& voice) { return voice.active; }));
}

bool MonoliteEngine::isNoteActive(std::uint64_t noteId) const noexcept {
    return std::any_of(voices_.begin(), voices_.end(), [noteId](const auto& voice) {
        return voice.active && voice.noteId == noteId;
    });
}

float MonoliteEngine::midiNoteToFrequency(int midiNote) noexcept {
    const auto clamped = std::clamp(midiNote, 0, 127);
    return 440.0f * std::pow(2.0f, (static_cast<float>(clamped) - 69.0f) / 12.0f);
}

MonoliteEngine::Voice& MonoliteEngine::allocateVoice() noexcept {
    for (auto& voice : voices_)
        if (!voice.active) return voice;

    Voice* candidate = &voices_.front();
    for (auto& voice : voices_) {
        const auto releasing = voice.envelopeStage == EnvelopeStage::release;
        const auto candidateReleasing = candidate->envelopeStage == EnvelopeStage::release;
        if ((releasing && !candidateReleasing) ||
            (releasing == candidateReleasing && voice.age < candidate->age))
            candidate = &voice;
    }
    return *candidate;
}

void MonoliteEngine::startVoice(const NoteEvent& event) noexcept {
    for (auto& existing : voices_)
        if (existing.active && existing.noteId == event.noteId) existing = {};

    auto& voice = allocateVoice();
    voice = {};
    voice.active = true;
    voice.noteId = event.noteId;
    voice.age = ++ageCounter_;
    voice.midiNote = std::clamp(event.midiNote, 0, 127);
    voice.velocity = finiteClamp(event.velocity, 0.0f, 1.0f, 1.0f);
    voice.phaseIncrement = static_cast<double>(midiNoteToFrequency(voice.midiNote)) / sampleRate_;
    voice.envelopeStage = EnvelopeStage::attack;
}

void MonoliteEngine::stopVoice(std::uint64_t noteId) noexcept {
    for (auto& voice : voices_) {
        if (!voice.active || voice.noteId != noteId || voice.envelopeStage == EnvelopeStage::release) continue;
        voice.releaseStart = voice.envelope;
        voice.envelopeStage = EnvelopeStage::release;
    }
}

void MonoliteEngine::allNotesOff() noexcept {
    for (auto& voice : voices_) {
        if (!voice.active || voice.envelopeStage == EnvelopeStage::release) continue;
        voice.releaseStart = voice.envelope;
        voice.envelopeStage = EnvelopeStage::release;
    }
}

void MonoliteEngine::applyEvent(const NoteEvent& event) noexcept {
    switch (event.type) {
    case NoteEventType::noteOn: startVoice(event); break;
    case NoteEventType::noteOff: stopVoice(event.noteId); break;
    case NoteEventType::allNotesOff: allNotesOff(); break;
    }
}

float MonoliteEngine::advanceEnvelope(
    Voice& voice,
    const EnvelopeCoefficients& coefficients) noexcept {
    const auto& parameters = state_.parameters;
    switch (voice.envelopeStage) {
    case EnvelopeStage::attack:
        voice.envelope += coefficients.attackDelta;
        if (voice.envelope >= 1.0f) {
            voice.envelope = 1.0f;
            voice.envelopeStage = EnvelopeStage::decay;
        }
        break;
    case EnvelopeStage::decay:
        voice.envelope += (parameters.sustain - voice.envelope) * coefficients.decayCoefficient;
        if (std::abs(voice.envelope - parameters.sustain) < 0.0001f) {
            voice.envelope = parameters.sustain;
            voice.envelopeStage = EnvelopeStage::sustain;
        }
        break;
    case EnvelopeStage::sustain:
        voice.envelope = parameters.sustain;
        break;
    case EnvelopeStage::release:
        voice.envelope -= std::max(voice.releaseStart, 0.0001f) * coefficients.releaseCoefficient;
        if (voice.envelope <= 0.00001f) {
            voice = {};
            return 0.0f;
        }
        break;
    case EnvelopeStage::idle:
        return 0.0f;
    }
    return std::clamp(voice.envelope, 0.0f, 1.0f);
}

float MonoliteEngine::oscillatorSample(Voice& voice) const noexcept {
    const auto increment = voice.phaseIncrement;
    const auto phase = voice.phase;
    float sample = 0.0f;
    switch (state_.parameters.waveform) {
    case Waveform::sine:
        sample = std::sin(2.0f * pi * static_cast<float>(phase));
        break;
    case Waveform::square:
        sample = phase < 0.5 ? 1.0f : -1.0f;
        sample += polyBlep(phase, increment);
        sample -= polyBlep(wrapPhase(phase + 0.5), increment);
        break;
    case Waveform::sawtooth:
        sample = 2.0f * static_cast<float>(phase) - 1.0f;
        sample -= polyBlep(phase, increment);
        break;
    case Waveform::triangle:
        sample = 1.0f - 4.0f * std::abs(static_cast<float>(phase) - 0.5f);
        break;
    }
    voice.phase = wrapPhase(phase + increment);
    return sample;
}

float MonoliteEngine::processFilter(
    Voice& voice,
    float input,
    const FilterCoefficients& filter) noexcept {
    auto& state = voice.filter;
    const auto output = filter.b0 * input + filter.b1 * state.x1 + filter.b2 * state.x2
        - filter.a1 * state.y1 - filter.a2 * state.y2;
    state.x2 = state.x1;
    state.x1 = input;
    state.y2 = state.y1;
    state.y1 = std::isfinite(output) ? output : 0.0f;
    return state.y1;
}

MonoliteEngine::FilterCoefficients MonoliteEngine::filterCoefficients() const noexcept {
    const auto cutoff = std::clamp(
        state_.parameters.cutoffHz,
        20.0f,
        static_cast<float>(sampleRate_ * 0.45));
    const auto q = std::clamp(state_.parameters.resonanceQ, 0.1f, 24.0f);
    const auto omega = 2.0f * pi * cutoff / static_cast<float>(sampleRate_);
    const auto cosine = std::cos(omega);
    const auto alpha = std::sin(omega) / (2.0f * q);
    const auto inverseA0 = 1.0f / (1.0f + alpha);
    return {
        (1.0f - cosine) * 0.5f * inverseA0,
        (1.0f - cosine) * inverseA0,
        (1.0f - cosine) * 0.5f * inverseA0,
        -2.0f * cosine * inverseA0,
        (1.0f - alpha) * inverseA0,
    };
}

MonoliteEngine::EnvelopeCoefficients MonoliteEngine::envelopeCoefficients() const noexcept {
    const auto samplesPerSecond = static_cast<float>(sampleRate_);
    return {
        1.0f / (std::max(0.002f, state_.parameters.attackSeconds) * samplesPerSecond),
        1.0f / std::max(1.0f, std::max(0.01f, state_.parameters.decaySeconds) * samplesPerSecond),
        1.0f / (std::max(0.001f, state_.parameters.releaseSeconds) * samplesPerSecond),
    };
}

float MonoliteEngine::renderVoice(
    Voice& voice,
    const FilterCoefficients& filter,
    const EnvelopeCoefficients& envelopeCoefficients) noexcept {
    const auto envelope = advanceEnvelope(voice, envelopeCoefficients);
    if (!voice.active) return 0.0f;
    const auto signal = oscillatorSample(voice);
    return processFilter(voice, signal, filter) * envelope * voice.velocity * state_.parameters.outputGain;
}

void MonoliteEngine::process(
    float* const* outputs,
    int outputChannels,
    int sampleCount,
    std::span<const NoteEvent> events) noexcept {
    if (!outputs || !outputs[0] || outputChannels <= 0 || sampleCount <= 0) return;
    const auto channels = std::clamp(outputChannels, 1, preparedOutputChannels_);
    const auto filter = filterCoefficients();
    const auto envelope = envelopeCoefficients();
    std::size_t eventIndex = 0;

    for (auto sampleIndex = 0; sampleIndex < sampleCount; ++sampleIndex) {
        while (eventIndex < events.size() && events[eventIndex].sampleOffset <= sampleIndex)
            applyEvent(events[eventIndex++]);

        float mixed = 0.0f;
        for (auto& voice : voices_)
            if (voice.active) mixed += renderVoice(voice, filter, envelope);
        if (!std::isfinite(mixed)) mixed = 0.0f;

        outputs[0][sampleIndex] = mixed;
        if (channels > 1 && outputs[1]) outputs[1][sampleIndex] = mixed;
    }
}

} // namespace monolite
