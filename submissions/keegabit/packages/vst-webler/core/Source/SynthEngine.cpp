#include "SynthEngine.h"

#include <algorithm>
#include <cmath>
#include <limits>

namespace webler {
namespace {
constexpr float pi = 3.14159265358979323846f;
constexpr auto pVolume = parameterIndex("master.volume");
constexpr auto pOctave = parameterIndex("master.octave");
constexpr auto pHold = parameterIndex("master.hold");
constexpr auto pVelocity = parameterIndex("master.velocityToVolume");
constexpr auto pPolyphony = parameterIndex("master.polyphony");
constexpr auto pPanic = parameterIndex("master.panic");
constexpr auto pArpEnabled = parameterIndex("arp.enabled");
constexpr auto pArpMode = parameterIndex("arp.mode");
constexpr auto pArpRange = parameterIndex("arp.range");
constexpr auto pArpSync = parameterIndex("arp.sync");
constexpr auto pArpRate = parameterIndex("arp.rate");
constexpr auto pArpDivision = parameterIndex("arp.division");
constexpr auto pLfoRate = parameterIndex("lfo.rate");
constexpr auto pLfoSync = parameterIndex("lfo.sync");
constexpr auto pLfoDivision = parameterIndex("lfo.division");
constexpr auto pLfoDelay = parameterIndex("lfo.delay");
constexpr auto pLfoTrigger = parameterIndex("lfo.triggerMode");
constexpr auto pLfoPhase = parameterIndex("lfo.phaseOffset");
constexpr auto pLfoManual = parameterIndex("lfo.manualTrigger");
constexpr auto pSaw = parameterIndex("dco.sawEnabled");
constexpr auto pPulse = parameterIndex("dco.pulseEnabled");
constexpr auto pSub = parameterIndex("dco.subEnabled");
constexpr auto pSubLevel = parameterIndex("dco.subLevel");
constexpr auto pNoise = parameterIndex("dco.noiseLevel");
constexpr auto pPitchMod = parameterIndex("dco.pitchMod");
constexpr auto pPwmSource = parameterIndex("dco.pwmSource");
constexpr auto pPulseWidth = parameterIndex("dco.pulseWidth");
constexpr auto pPwmAmount = parameterIndex("dco.pwmAmount");
constexpr auto pSubPhase = parameterIndex("dco.subPhase");
constexpr auto pHpf = parameterIndex("hpf.cutoff");
constexpr auto pCutoff = parameterIndex("vcf.cutoff");
constexpr auto pResonance = parameterIndex("vcf.resonance");
constexpr auto pEnvPolarity = parameterIndex("vcf.envelopePolarity");
constexpr auto pEnvAmount = parameterIndex("vcf.envelopeAmount");
constexpr auto pLfoAmount = parameterIndex("vcf.lfoAmount");
constexpr auto pKeyTrack = parameterIndex("vcf.keyboardTracking");
constexpr auto pVcaMode = parameterIndex("vca.mode");
constexpr auto pAttack = parameterIndex("env.attack");
constexpr auto pDecay = parameterIndex("env.decay");
constexpr auto pSustain = parameterIndex("env.sustain");
constexpr auto pRelease = parameterIndex("env.release");
constexpr auto pChorusMode = parameterIndex("chorus.mode");
constexpr auto pChorusNoise = parameterIndex("chorus.noise");
constexpr auto pChorusGate = parameterIndex("chorus.noiseGate");
constexpr std::array renderSmoothedParameters {
    pVolume,
    pLfoRate,
    pLfoPhase,
    pSubLevel,
    pNoise,
    pPitchMod,
    pPulseWidth,
    pPwmAmount,
    pHpf,
    pCutoff,
    pResonance,
    pEnvAmount,
    pLfoAmount,
    pKeyTrack,
    pAttack,
    pDecay,
    pSustain,
    pRelease,
    pChorusNoise,
};

float clampFinite(float value, float minimum, float maximum, float fallback) noexcept {
    if (!std::isfinite(value)) return fallback;
    return std::clamp(value, minimum, maximum);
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

double wrapPhase(double phase) noexcept {
    if (phase >= 1.0) phase -= 1.0;
    else if (phase < 0.0) phase += 1.0;
    return phase;
}

float triangle(double phase) noexcept {
    return 1.0f - 4.0f * std::abs(static_cast<float>(phase) - 0.5f);
}

double syncedRate(double bpm, int division, bool arp) noexcept {
    static constexpr std::array<double, 6> lfoBeats { 4.0, 2.0, 1.0, 0.5, 0.25, 1.0 / 3.0 };
    static constexpr std::array<double, 6> arpBeats { 1.0, 0.5, 0.25, 0.125, 1.0 / 3.0, 1.0 / 6.0 };
    const auto& table = arp ? arpBeats : lfoBeats;
    const auto beats = table[static_cast<std::size_t>(std::clamp(division, 0, 5))];
    return (std::max(20.0, bpm) / 60.0) / beats;
}
} // namespace

float SynthEngine::SmoothValue::next() noexcept {
    current += (target - current) * coefficient;
    return current;
}

void SynthEngine::SmoothValue::reset(float value) noexcept {
    current = target = value;
}

SynthEngine::SynthEngine() {
    for (std::size_t index = 0; index < kParameterCount; ++index)
        state_.parameters[index] = kParameterDefinitions[index].defaultValue;
    refreshSmoothing();
}

void SynthEngine::prepare(double sampleRate, int maximumBlockSize, int outputChannels) {
    sampleRate_ = std::clamp(sampleRate, 8000.0, 384000.0);
    maximumBlockSize_ = std::max(1, maximumBlockSize);
    preparedOutputChannels_ = std::clamp(outputChannels, 1, 2);
    refreshSmoothing();
    reset();
}

void SynthEngine::reset() {
    voices_.fill({});
    heldNotes_.fill({});
    chorusLeft_.fill(0.0f);
    chorusRight_.fill(0.0f);
    ageCounter_ = 0;
    activeVoiceCount_ = 0;
    heldOrder_ = 0;
    noiseState_ = 0x6d2b79f5u;
    lfoPhase_ = 0.0;
    lfoFade_ = state_.parameters[pLfoDelay] <= 0.0f ? 1.0f : 0.0f;
    arpStep_ = 0;
    arpDirection_ = 1;
    arpSamplesUntilStep_ = 0.0;
    transportInitialized_ = false;
    pendingPortamentoStart_ = -1.0f;
    pendingPortamentoSeconds_ = 0.0f;
    chorusWrite_ = 0;
    chorusPhaseOne_ = 0.0;
    chorusPhaseTwo_ = 0.37;
    dcInputLeft_ = dcOutputLeft_ = dcInputRight_ = dcOutputRight_ = 0.0f;
    previousHold_ = state_.parameters[pHold] >= 0.5f;
    previousArpEnabled_ = state_.parameters[pArpEnabled] >= 0.5f;
    for (std::size_t index = 0; index < kParameterCount; ++index)
        smooth_[index].reset(state_.parameters[index]);
}

void SynthEngine::setState(const SynthState& state) {
    for (std::size_t index = 0; index < kParameterCount; ++index)
        setParameter(index, state.parameters[index]);
}

SynthState SynthEngine::getState() const { return state_; }

void SynthEngine::setParameter(std::size_t parameter, float value) {
    if (parameter >= kParameterCount) return;
    const auto& definition = kParameterDefinitions[parameter];
    const auto clamped = clampFinite(value, definition.minimum, definition.maximum, definition.defaultValue);
    state_.parameters[parameter] = clamped;
    smooth_[parameter].target = clamped;
    if (definition.smoothingMs <= 0.0f) smooth_[parameter].current = clamped;
    if (parameter == pPanic && clamped >= 0.5f) allNotesOff(true);
    if (parameter == pLfoManual && clamped >= 0.5f) {
        lfoPhase_ = 0.0;
        lfoFade_ = state_.parameters[pLfoDelay] <= 0.0f ? 1.0f : 0.0f;
    }
}

void SynthEngine::setPortamento(float startMidiNote, float seconds) {
    pendingPortamentoStart_ = std::clamp(startMidiNote, 0.0f, 127.0f);
    pendingPortamentoSeconds_ = std::max(0.0f, seconds);
}

float SynthEngine::getParameter(std::size_t parameter) const {
    return parameter < kParameterCount ? state_.parameters[parameter] : 0.0f;
}

int SynthEngine::activeVoiceCount() const {
    return activeVoiceCount_;
}

float SynthEngine::midiNoteToFrequency(int midiNote) noexcept {
    return 440.0f * std::pow(2.0f, (static_cast<float>(std::clamp(midiNote, 0, 127)) - 69.0f) / 12.0f);
}

int SynthEngine::voiceLimit() const noexcept {
    const auto setting = std::clamp(static_cast<int>(std::lround(state_.parameters[pPolyphony])), 0, 2);
    return std::array<int, 3> { 8, 16, 32 }[static_cast<std::size_t>(setting)];
}

SynthEngine::Voice& SynthEngine::allocateVoice() {
    const auto limit = voiceLimit();
    for (auto index = 0; index < limit; ++index)
        if (!voices_[static_cast<std::size_t>(index)].active) return voices_[static_cast<std::size_t>(index)];

    Voice* candidate = nullptr;
    for (auto index = 0; index < limit; ++index) {
        auto& voice = voices_[static_cast<std::size_t>(index)];
        const auto releasing = voice.envelopeStage == EnvelopeStage::release;
        const auto candidateReleasing = candidate && candidate->envelopeStage == EnvelopeStage::release;
        if (!candidate || (releasing && !candidateReleasing) || (releasing == candidateReleasing && voice.age < candidate->age))
            candidate = &voice;
    }
    return *candidate;
}

void SynthEngine::startVoice(std::uint64_t noteId, int midiNote, float velocity) {
    auto& voice = allocateVoice();
    if (!voice.active) ++activeVoiceCount_;
    voice = {};
    voice.active = true;
    voice.keyDown = true;
    voice.noteId = noteId;
    voice.midiNote = std::clamp(midiNote, 0, 127);
    voice.targetMidiNote = static_cast<float>(voice.midiNote);
    voice.currentMidiNote = pendingPortamentoStart_ >= 0.0f
        ? pendingPortamentoStart_
        : voice.targetMidiNote;
    voice.portamentoStep = pendingPortamentoSeconds_ > 0.0f
        ? (voice.targetMidiNote - voice.currentMidiNote)
            / static_cast<float>(std::max(1.0, pendingPortamentoSeconds_ * sampleRate_))
        : 0.0f;
    pendingPortamentoStart_ = -1.0f;
    pendingPortamentoSeconds_ = 0.0f;
    voice.velocity = std::clamp(velocity, 0.0f, 1.0f);
    for (int octave = -1; octave <= 1; ++octave) {
        const auto pitch = static_cast<double>(voice.midiNote + octave * 12);
        voice.octaveFrequencies[static_cast<std::size_t>(octave + 1)] =
            440.0 * std::pow(2.0, (pitch - 69.0) / 12.0);
    }
    voice.keyOctaves = (static_cast<float>(voice.midiNote) - 60.0f) / 12.0f;
    voice.age = ++ageCounter_;
    voice.envelopeStage = EnvelopeStage::attack;
    voice.subPhase = state_.parameters[pSubPhase] >= 0.5f ? 0.25 : 0.0;

    if (static_cast<int>(std::lround(state_.parameters[pLfoTrigger])) == 1) {
        lfoPhase_ = 0.0;
        lfoFade_ = state_.parameters[pLfoDelay] <= 0.0f ? 1.0f : 0.0f;
    } else if (activeVoiceCount() == 1) {
        lfoFade_ = state_.parameters[pLfoDelay] <= 0.0f ? 1.0f : 0.0f;
    }
}

void SynthEngine::stopVoice(std::uint64_t noteId, bool immediate) {
    for (auto& voice : voices_) {
        if (!voice.active || voice.noteId != noteId) continue;
        voice.keyDown = false;
        if (!immediate && state_.parameters[pHold] >= 0.5f) {
            voice.deferredRelease = true;
        } else if (immediate) {
            voice = {};
            --activeVoiceCount_;
        } else {
            voice.releaseStart = voice.envelope;
            voice.envelopeStage = EnvelopeStage::release;
        }
    }
}

void SynthEngine::allNotesOff(bool immediate) {
    heldNotes_.fill({});
    for (auto& voice : voices_) {
        if (!voice.active) continue;
        if (immediate) {
            voice = {};
            --activeVoiceCount_;
        }
        else {
            voice.keyDown = false;
            voice.releaseStart = voice.envelope;
            voice.envelopeStage = EnvelopeStage::release;
        }
    }
}

void SynthEngine::applyNoteEvent(const NoteEvent& event) {
    if (event.type == NoteEventType::allNotesOff) {
        allNotesOff(false);
        return;
    }

    const auto arpEnabled = state_.parameters[pArpEnabled] >= 0.5f;
    if (arpEnabled) {
        if (event.type == NoteEventType::noteOn) {
            auto slot = std::find_if(heldNotes_.begin(), heldNotes_.end(), [](const auto& note) { return !note.active; });
            if (slot != heldNotes_.end()) *slot = { true, event.noteId, std::clamp(event.midiNote, 0, 127), std::clamp(event.velocity, 0.0f, 1.0f), ++heldOrder_ };
        } else {
            for (auto& note : heldNotes_) if (note.active && note.noteId == event.noteId) note.active = false;
        }
        return;
    }

    if (event.type == NoteEventType::noteOn) startVoice(event.noteId, event.midiNote, event.velocity);
    else stopVoice(event.noteId, false);
}

void SynthEngine::applyParameterEvent(const ParameterEvent& event) {
    setParameter(event.parameter, event.value);
}

void SynthEngine::updateArpeggiator(const TransportState& transport) {
    const auto enabled = state_.parameters[pArpEnabled] >= 0.5f;
    if (!enabled) return;
    const auto activeHeld = static_cast<int>(std::count_if(heldNotes_.begin(), heldNotes_.end(), [](const auto& note) { return note.active; }));
    if (activeHeld == 0) {
        if (arpVoiceId_ != 0) stopVoice(arpVoiceId_, false);
        arpVoiceId_ = 0;
        return;
    }

    const auto transportJump = transportInitialized_ && transport.playing &&
        std::abs(transport.beatPosition - previousBeatPosition_) > 0.5;
    previousBeatPosition_ = transport.beatPosition;
    transportInitialized_ = true;
    if (transportJump) {
        if (arpVoiceId_ != 0) stopVoice(arpVoiceId_, true);
        arpSamplesUntilStep_ = 0.0;
        arpStep_ = 0;
    }

    arpSamplesUntilStep_ -= 1.0;
    if (arpSamplesUntilStep_ > 0.0) return;
    if (arpVoiceId_ != 0) stopVoice(arpVoiceId_, false);

    std::array<const HeldNote*, maximumVoices> ordered {};
    int count = 0;
    for (const auto& note : heldNotes_) if (note.active) ordered[static_cast<std::size_t>(count++)] = &note;
    std::sort(ordered.begin(), ordered.begin() + count, [](const auto* left, const auto* right) {
        return left->midiNote == right->midiNote ? left->order < right->order : left->midiNote < right->midiNote;
    });
    const auto octaves = std::clamp(static_cast<int>(std::lround(state_.parameters[pArpRange])), 1, 3);
    const auto total = count * octaves;
    const auto mode = std::clamp(static_cast<int>(std::lround(state_.parameters[pArpMode])), 0, 2);
    int sequenceIndex = 0;
    if (mode == 0) sequenceIndex = arpStep_ % total;
    else if (mode == 1) sequenceIndex = total - 1 - (arpStep_ % total);
    else {
        const auto span = std::max(1, total * 2 - 2);
        const auto position = arpStep_ % span;
        sequenceIndex = position < total ? position : span - position;
    }
    const auto octave = sequenceIndex / count;
    const auto* held = ordered[static_cast<std::size_t>(sequenceIndex % count)];
    arpVoiceId_ = 0xf000000000000000ULL | (++ageCounter_ & 0x0fffffffffffffffULL);
    startVoice(arpVoiceId_, std::min(127, held->midiNote + octave * 12), held->velocity);
    ++arpStep_;
    const auto rate = state_.parameters[pArpSync] >= 0.5f
        ? syncedRate(transport.bpm, static_cast<int>(std::lround(state_.parameters[pArpDivision])), true)
        : std::max(0.1, static_cast<double>(state_.parameters[pArpRate]));
    arpSamplesUntilStep_ += sampleRate_ / rate;
}

float SynthEngine::advanceEnvelope(Voice& voice, const VoiceRenderState& renderState) {
    switch (voice.envelopeStage) {
    case EnvelopeStage::attack:
        voice.envelope += 1.0f / (renderState.attack * static_cast<float>(sampleRate_));
        if (voice.envelope >= 1.0f) { voice.envelope = 1.0f; voice.envelopeStage = EnvelopeStage::decay; }
        break;
    case EnvelopeStage::decay:
        voice.envelope += (renderState.sustain - voice.envelope)
            / std::max(1.0f, renderState.decay * static_cast<float>(sampleRate_));
        if (std::abs(voice.envelope - renderState.sustain) < 0.0001f) {
            voice.envelope = renderState.sustain;
            voice.envelopeStage = EnvelopeStage::sustain;
        }
        break;
    case EnvelopeStage::sustain: voice.envelope = renderState.sustain; break;
    case EnvelopeStage::release:
        voice.envelope -= std::max(voice.releaseStart, 0.0001f)
            / (renderState.release * static_cast<float>(sampleRate_));
        if (voice.envelope <= 0.00001f) {
            voice = {};
            --activeVoiceCount_;
            return 0.0f;
        }
        break;
    case EnvelopeStage::idle: return 0.0f;
    }
    return std::clamp(voice.envelope, 0.0f, 1.0f);
}

float SynthEngine::processFilter(
    Voice& voice,
    float input,
    float cutoff,
    float highpassAlpha,
    float filterFeedback) {
    voice.highpassLow += highpassAlpha * (input - voice.highpassLow);
    auto value = input - voice.highpassLow;

    cutoff = std::clamp(cutoff, 20.0f, static_cast<float>(sampleRate_ * 0.45));
    const auto g = std::clamp(std::tan(pi * cutoff / static_cast<float>(sampleRate_)), 0.0f, 8.0f);
    const auto coefficient = g / (1.0f + g);
    value = std::tanh(value - filterFeedback * voice.lowpass[3]);
    auto saturatedValue = std::tanh(value);
    for (std::size_t stageIndex = 0; stageIndex < voice.lowpass.size(); ++stageIndex) {
        auto& stage = voice.lowpass[stageIndex];
        stage += coefficient * (saturatedValue - voice.lowpassSaturated[stageIndex]);
        value = stage;
        saturatedValue = std::tanh(stage);
        voice.lowpassSaturated[stageIndex] = saturatedValue;
    }
    return value;
}

float SynthEngine::renderVoice(
    Voice& voice,
    const VoiceRenderState& renderState) {
    const auto envelope = advanceEnvelope(voice, renderState);
    if (!voice.active) return 0.0f;
    auto frequency = voice.octaveFrequencies[static_cast<std::size_t>(renderState.octaveIndex)]
        * renderState.pitchRatio;
    if (voice.portamentoStep != 0.0f) {
        const auto next = voice.currentMidiNote + voice.portamentoStep;
        if ((voice.portamentoStep > 0.0f && next >= voice.targetMidiNote)
            || (voice.portamentoStep < 0.0f && next <= voice.targetMidiNote)) {
            voice.currentMidiNote = voice.targetMidiNote;
            voice.portamentoStep = 0.0f;
        } else {
            voice.currentMidiNote = next;
        }
        const auto octave = renderState.octaveIndex - 1;
        const auto pitch = voice.currentMidiNote + static_cast<float>(octave * 12);
        frequency = 440.0 * std::pow(2.0, (static_cast<double>(pitch) - 69.0) / 12.0)
            * renderState.pitchRatio;
    }
    const auto increment = std::clamp(frequency / sampleRate_, 0.0, 0.45);
    const auto subIncrement = increment * 0.5;

    float pwm = renderState.pulseWidth;
    if (renderState.pwmSource == 1) pwm += renderState.lfo * renderState.pwmAmount;
    else if (renderState.pwmSource == 2)
        pwm += (envelope * 2.0f - 1.0f) * renderState.pwmAmount;
    pwm = std::clamp(pwm, 0.02f, 0.98f);

    float mixed = 0.0f;
    float contributors = 0.0f;
    if (renderState.sawEnabled) {
        mixed += static_cast<float>(2.0 * voice.sawPhase - 1.0) - polyBlep(voice.sawPhase, increment);
        contributors += 1.0f;
    }
    if (renderState.pulseEnabled) {
        auto pulse = voice.pulsePhase < pwm ? 1.0f : -1.0f;
        pulse += polyBlep(voice.pulsePhase, increment);
        pulse -= polyBlep(wrapPhase(voice.pulsePhase - pwm), increment);
        mixed += pulse;
        contributors += 1.0f;
    }
    if (renderState.subEnabled) {
        auto sub = voice.subPhase < 0.5 ? 1.0f : -1.0f;
        sub += polyBlep(voice.subPhase, subIncrement);
        sub -= polyBlep(wrapPhase(voice.subPhase - 0.5), subIncrement);
        mixed += sub * renderState.subLevel;
        contributors += renderState.subLevel;
    }
    if (renderState.noiseAmount > 0.0001f) {
        mixed += noise() * renderState.noiseGain;
        contributors += renderState.noiseAmount * 0.25f;
    }
    voice.sawPhase = wrapPhase(voice.sawPhase + increment);
    voice.pulsePhase = wrapPhase(voice.pulsePhase + increment);
    voice.subPhase = wrapPhase(voice.subPhase + subIncrement);
    mixed /= std::max(1.0f, contributors);

    const auto modulationOctaves =
        renderState.envelopePolarity * envelope * renderState.envelopeAmount * 6.0f
        + renderState.lfoFilterModulation
        + voice.keyOctaves * renderState.keyTrack;
    const auto cutoff = renderState.filterCutoff * std::exp2(modulationOctaves);
    const auto filtered = processFilter(
        voice,
        mixed,
        cutoff,
        renderState.highpassAlpha,
        renderState.filterFeedback);
    const auto vca = renderState.vcaOpen ? (voice.active ? 1.0f : 0.0f) : envelope;
    const auto velocity = renderState.velocityEnabled ? voice.velocity : 1.0f;
    return filtered * vca * velocity * 0.24f;
}

float SynthEngine::lfoValue(const TransportState& transport) {
    const auto triggerMode = static_cast<int>(std::lround(state_.parameters[pLfoTrigger]));
    if (triggerMode == 2 && lfoFade_ <= 0.0f) return 0.0f;
    const auto rate = state_.parameters[pLfoSync] >= 0.5f
        ? syncedRate(transport.bpm, static_cast<int>(std::lround(state_.parameters[pLfoDivision])), false)
        : std::max(0.001, static_cast<double>(smooth_[pLfoRate].current));
    lfoPhase_ = wrapPhase(lfoPhase_ + rate / sampleRate_);
    const auto delay = std::max(0.0f, state_.parameters[pLfoDelay]);
    if (delay <= 0.0f) lfoFade_ = 1.0f;
    else lfoFade_ = std::min(1.0f, lfoFade_ + 1.0f / (delay * static_cast<float>(sampleRate_)));
    return triangle(wrapPhase(lfoPhase_ + smooth_[pLfoPhase].current)) * lfoFade_;
}

float SynthEngine::noise() noexcept {
    noiseState_ ^= noiseState_ << 13;
    noiseState_ ^= noiseState_ >> 17;
    noiseState_ ^= noiseState_ << 5;
    return static_cast<float>(static_cast<std::int32_t>(noiseState_)) / static_cast<float>(std::numeric_limits<std::int32_t>::max());
}

void SynthEngine::processChorus(float input, float& left, float& right) {
    const auto mode = std::clamp(static_cast<int>(std::lround(state_.parameters[pChorusMode])), 0, 3);
    if (mode == 0) { left = right = input; return; }
    const auto voicesActive = activeVoiceCount() > 0;
    const auto chorusNoise = smooth_[pChorusNoise].current * 0.02f *
        ((state_.parameters[pChorusGate] < 0.5f || voicesActive) ? noise() : 0.0f);
    chorusLeft_[chorusWrite_] = input + chorusNoise;
    chorusRight_[chorusWrite_] = input - chorusNoise;

    const auto rateOne = mode == 2 ? 0.92 : 0.37;
    const auto rateTwo = mode == 1 ? 0.51 : 1.13;
    chorusPhaseOne_ = wrapPhase(chorusPhaseOne_ + rateOne / sampleRate_);
    chorusPhaseTwo_ = wrapPhase(chorusPhaseTwo_ + rateTwo / sampleRate_);
    const auto depth = mode == 3 ? 0.0045 : mode == 2 ? 0.0034 : 0.0022;
    const auto base = mode == 3 ? 0.014 : 0.018;
    struct DelayReadPosition {
        std::size_t index;
        std::size_t next;
        float fraction;
    };
    const auto delayReadPosition = [&](double seconds) {
        const auto delaySamples = std::clamp(
            seconds * sampleRate_,
            1.0,
            static_cast<double>(chorusLeft_.size() - 2));
        auto position = static_cast<double>(chorusWrite_) - delaySamples;
        if (position < 0.0) position += static_cast<double>(chorusLeft_.size());
        const auto index = static_cast<std::size_t>(position);
        return DelayReadPosition {
            index,
            (index + 1) % chorusLeft_.size(),
            static_cast<float>(position - static_cast<double>(index)),
        };
    };
    const auto readDelay = [](const auto& buffer, const DelayReadPosition& position) {
        return buffer[position.index]
            + (buffer[position.next] - buffer[position.index]) * position.fraction;
    };
    const auto modOne = base + depth * std::sin(2.0 * pi * chorusPhaseOne_);
    const auto modTwo = base + depth * std::sin(2.0 * pi * chorusPhaseTwo_);
    const auto readOne = delayReadPosition(modOne);
    const auto readTwo = delayReadPosition(modTwo);
    left = input * 0.72f
        + readDelay(chorusLeft_, readOne) * 0.42f
        + readDelay(chorusLeft_, readTwo) * 0.18f;
    right = input * 0.72f
        + readDelay(chorusRight_, readTwo) * 0.42f
        + readDelay(chorusRight_, readOne) * 0.18f;
    chorusWrite_ = (chorusWrite_ + 1) % chorusLeft_.size();
}

void SynthEngine::renderSample(float& left, float& right, const TransportState& transport) {
    for (const auto parameter : renderSmoothedParameters) smooth_[parameter].next();
    const auto hold = state_.parameters[pHold] >= 0.5f;
    if (previousHold_ && !hold) {
        for (auto& voice : voices_) if (voice.active && voice.deferredRelease) {
            voice.deferredRelease = false;
            voice.releaseStart = voice.envelope;
            voice.envelopeStage = EnvelopeStage::release;
        }
    }
    previousHold_ = hold;

    const auto arpEnabled = state_.parameters[pArpEnabled] >= 0.5f;
    if (previousArpEnabled_ && !arpEnabled) {
        if (arpVoiceId_ != 0) stopVoice(arpVoiceId_, false);
        arpVoiceId_ = 0;
        heldNotes_.fill({});
    }
    previousArpEnabled_ = arpEnabled;
    updateArpeggiator(transport);
    const auto lfo = lfoValue(transport);
    const auto highpassCutoff =
        std::clamp(smooth_[pHpf].current, 20.0f, static_cast<float>(sampleRate_ * 0.45));
    const auto highpassAlpha =
        1.0f - std::exp(-2.0f * pi * highpassCutoff / static_cast<float>(sampleRate_));
    const auto filterFeedback = std::clamp(smooth_[pResonance].current, 0.0f, 1.0f) * 3.85f;
    const auto pitchModulation = lfo * smooth_[pPitchMod].current;
    const VoiceRenderState voiceRenderState {
        .octaveIndex = static_cast<int>(std::lround(state_.parameters[pOctave])) + 1,
        .pwmSource = static_cast<int>(std::lround(state_.parameters[pPwmSource])),
        .pitchRatio = pitchModulation == 0.0f
            ? 1.0
            : std::pow(2.0, static_cast<double>(pitchModulation) / 12.0),
        .lfo = lfo,
        .pulseWidth = smooth_[pPulseWidth].current,
        .pwmAmount = smooth_[pPwmAmount].current,
        .subLevel = smooth_[pSubLevel].current,
        .noiseAmount = smooth_[pNoise].current,
        .noiseGain = std::sqrt(smooth_[pNoise].current),
        .envelopePolarity = state_.parameters[pEnvPolarity] < 0.0f ? -1.0f : 1.0f,
        .envelopeAmount = smooth_[pEnvAmount].current,
        .lfoFilterModulation = lfo * smooth_[pLfoAmount].current * 3.0f,
        .keyTrack = smooth_[pKeyTrack].current,
        .filterCutoff = smooth_[pCutoff].current,
        .attack = std::max(0.001f, smooth_[pAttack].current),
        .decay = std::max(0.005f, smooth_[pDecay].current),
        .sustain = std::clamp(smooth_[pSustain].current, 0.0f, 1.0f),
        .release = std::max(0.005f, smooth_[pRelease].current),
        .highpassAlpha = highpassAlpha,
        .filterFeedback = filterFeedback,
        .sawEnabled = state_.parameters[pSaw] >= 0.5f,
        .pulseEnabled = state_.parameters[pPulse] >= 0.5f,
        .subEnabled = state_.parameters[pSub] >= 0.5f,
        .vcaOpen = state_.parameters[pVcaMode] >= 0.5f,
        .velocityEnabled = state_.parameters[pVelocity] >= 0.5f,
    };
    float mono = 0.0f;
    for (auto& voice : voices_)
        if (voice.active) mono += renderVoice(voice, voiceRenderState);
    processChorus(mono, left, right);

    const auto dcCoefficient = 0.995f;
    const auto dcLeft = left - dcInputLeft_ + dcCoefficient * dcOutputLeft_;
    dcInputLeft_ = left; dcOutputLeft_ = dcLeft;
    const auto dcRight = right - dcInputRight_ + dcCoefficient * dcOutputRight_;
    dcInputRight_ = right; dcOutputRight_ = dcRight;
    const auto gain = std::pow(10.0f, smooth_[pVolume].current / 20.0f);
    left = std::tanh(dcLeft * gain);
    right = std::tanh(dcRight * gain);
    if (!std::isfinite(left)) left = 0.0f;
    if (!std::isfinite(right)) right = 0.0f;
}

void SynthEngine::refreshSmoothing() {
    for (std::size_t index = 0; index < kParameterCount; ++index) {
        const auto milliseconds = kParameterDefinitions[index].smoothingMs;
        smooth_[index].coefficient = milliseconds <= 0.0f ? 1.0f
            : 1.0f - std::exp(-1.0f / (static_cast<float>(sampleRate_) * milliseconds * 0.001f));
        smooth_[index].reset(state_.parameters[index]);
    }
}

void SynthEngine::process(float* const* outputs, int outputChannels, int sampleCount,
    std::span<const NoteEvent> notes, std::span<const ParameterEvent> parameters,
    const TransportState& transport) {
    if (!outputs || sampleCount <= 0 || outputChannels <= 0) return;
    const auto channels = std::clamp(outputChannels, 1, preparedOutputChannels_);
    std::size_t noteIndex = 0;
    std::size_t parameterEventIndex = 0;
    for (auto sample = 0; sample < sampleCount; ++sample) {
        while (noteIndex < notes.size() && notes[noteIndex].sampleOffset <= sample)
            applyNoteEvent(notes[noteIndex++]);
        while (parameterEventIndex < parameters.size() && parameters[parameterEventIndex].sampleOffset <= sample)
            applyParameterEvent(parameters[parameterEventIndex++]);
        float left = 0.0f;
        float right = 0.0f;
        renderSample(left, right, transport);
        outputs[0][sample] = channels == 1 ? (left + right) * 0.5f : left;
        if (channels > 1) outputs[1][sample] = right;
    }
}

} // namespace webler
