#pragma once

#include "WeblerParameters.generated.h"

#include <array>
#include <cstdint>
#include <span>

namespace webler {

enum class NoteEventType : std::uint8_t { noteOn, noteOff, allNotesOff };

struct NoteEvent {
    NoteEventType type = NoteEventType::noteOn;
    std::uint64_t noteId = 0;
    int midiNote = 60;
    float velocity = 1.0f;
    int sampleOffset = 0;
};

struct ParameterEvent {
    std::uint16_t parameter = 0;
    float value = 0.0f;
    int sampleOffset = 0;
};

struct TransportState {
    double bpm = 120.0;
    double beatPosition = 0.0;
    bool playing = false;
};

struct SynthState {
    std::uint32_t schemaVersion = 1;
    std::array<float, kParameterCount> parameters {};
};

class SynthEngine final {
public:
    static constexpr int maximumVoices = 32;

    SynthEngine();

    void prepare(double sampleRate, int maximumBlockSize, int outputChannels);
    void reset();
    void setState(const SynthState& state);
    [[nodiscard]] SynthState getState() const;
    void setParameter(std::size_t parameter, float value);
    void setPortamento(float startMidiNote, float seconds);
    [[nodiscard]] float getParameter(std::size_t parameter) const;
    [[nodiscard]] int activeVoiceCount() const;

    void process(
        float* const* outputs,
        int outputChannels,
        int sampleCount,
        std::span<const NoteEvent> notes,
        std::span<const ParameterEvent> parameters,
        const TransportState& transport);

    [[nodiscard]] static float midiNoteToFrequency(int midiNote) noexcept;

private:
    enum class EnvelopeStage : std::uint8_t { idle, attack, decay, sustain, release };

    struct Voice {
        bool active = false;
        bool keyDown = false;
        bool deferredRelease = false;
        std::uint64_t noteId = 0;
        std::uint64_t age = 0;
        int midiNote = 60;
        float currentMidiNote = 60.0f;
        float targetMidiNote = 60.0f;
        float portamentoStep = 0.0f;
        float velocity = 0.0f;
        std::array<double, 3> octaveFrequencies {};
        float keyOctaves = 0.0f;
        double sawPhase = 0.0;
        double pulsePhase = 0.0;
        double subPhase = 0.0;
        float envelope = 0.0f;
        float releaseStart = 0.0f;
        EnvelopeStage envelopeStage = EnvelopeStage::idle;
        float highpassLow = 0.0f;
        std::array<float, 4> lowpass {};
        std::array<float, 4> lowpassSaturated {};
    };

    struct HeldNote {
        bool active = false;
        std::uint64_t noteId = 0;
        int midiNote = 60;
        float velocity = 1.0f;
        std::uint64_t order = 0;
    };

    struct SmoothValue {
        float current = 0.0f;
        float target = 0.0f;
        float coefficient = 1.0f;
        float next() noexcept;
        void reset(float value) noexcept;
    };

    struct VoiceRenderState {
        int octaveIndex = 1;
        int pwmSource = 0;
        double pitchRatio = 1.0;
        float lfo = 0.0f;
        float pulseWidth = 0.5f;
        float pwmAmount = 0.0f;
        float subLevel = 0.0f;
        float noiseAmount = 0.0f;
        float noiseGain = 0.0f;
        float envelopePolarity = 1.0f;
        float envelopeAmount = 0.0f;
        float lfoFilterModulation = 0.0f;
        float keyTrack = 0.0f;
        float filterCutoff = 20000.0f;
        float attack = 0.001f;
        float decay = 0.005f;
        float sustain = 1.0f;
        float release = 0.005f;
        float highpassAlpha = 0.0f;
        float filterFeedback = 0.0f;
        bool sawEnabled = false;
        bool pulseEnabled = false;
        bool subEnabled = false;
        bool vcaOpen = false;
        bool velocityEnabled = false;
    };

    Voice& allocateVoice();
    void startVoice(std::uint64_t noteId, int midiNote, float velocity);
    void stopVoice(std::uint64_t noteId, bool immediate);
    void allNotesOff(bool immediate);
    void applyNoteEvent(const NoteEvent& event);
    void applyParameterEvent(const ParameterEvent& event);
    void updateArpeggiator(const TransportState& transport);
    void renderSample(float& left, float& right, const TransportState& transport);
    float renderVoice(Voice& voice, const VoiceRenderState& renderState);
    float advanceEnvelope(Voice& voice, const VoiceRenderState& renderState);
    float processFilter(
        Voice& voice,
        float input,
        float cutoff,
        float highpassAlpha,
        float filterFeedback);
    void processChorus(float input, float& left, float& right);
    float lfoValue(const TransportState& transport);
    float noise() noexcept;
    void refreshSmoothing();
    [[nodiscard]] int voiceLimit() const noexcept;

    std::array<Voice, maximumVoices> voices_ {};
    std::array<HeldNote, maximumVoices> heldNotes_ {};
    std::array<SmoothValue, kParameterCount> smooth_ {};
    SynthState state_ {};
    double sampleRate_ = 48000.0;
    int maximumBlockSize_ = 128;
    int preparedOutputChannels_ = 2;
    std::uint64_t ageCounter_ = 0;
    int activeVoiceCount_ = 0;
    std::uint64_t heldOrder_ = 0;
    std::uint32_t noiseState_ = 0x6d2b79f5u;
    double lfoPhase_ = 0.0;
    float lfoFade_ = 1.0f;
    bool previousHold_ = false;
    bool previousArpEnabled_ = false;
    int arpStep_ = 0;
    int arpDirection_ = 1;
    double arpSamplesUntilStep_ = 0.0;
    std::uint64_t arpVoiceId_ = 0xf000000000000000ULL;
    double previousBeatPosition_ = 0.0;
    bool transportInitialized_ = false;
    float pendingPortamentoStart_ = -1.0f;
    float pendingPortamentoSeconds_ = 0.0f;
    std::array<float, 8192> chorusLeft_ {};
    std::array<float, 8192> chorusRight_ {};
    std::size_t chorusWrite_ = 0;
    double chorusPhaseOne_ = 0.0;
    double chorusPhaseTwo_ = 0.37;
    float dcInputLeft_ = 0.0f;
    float dcOutputLeft_ = 0.0f;
    float dcInputRight_ = 0.0f;
    float dcOutputRight_ = 0.0f;
};

} // namespace webler
